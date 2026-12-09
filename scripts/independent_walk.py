import argparse
import csv
import json
import os
import random
import re
import subprocess
import time
import zipfile
from collections import defaultdict
from multiprocessing import Pool
from pathlib import Path

from build_graph import pad_number as pad
from placeholder_numbers import is_placeholder, owner_key

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "data" / "raw" / "psc_snapshot_2026-12-01"
DATABASE = ROOT / "linkmap.rl"
REGISTER = ROOT / "data" / "work" / "company_names.csv"
VERDICTS = ROOT / "results" / "sanctions_verdicts.tsv"
QUERIES = ROOT / "queries"
OUTPUT = ROOT / "results" / "independent_walk.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
ENTITY_KINDS = {"corporate-entity-person-with-significant-control", "legal-person-person-with-significant-control"}
PERSON_KINDS = ENTITY_KINDS | {"individual-person-with-significant-control"}
SPOT_CHECKS = 6
SEED = 20261201
SAMPLE_SIZE = 300
TOLERANCE = 1e-6
SHARE_BAND = re.compile(r"^ownership-of-shares-(\d+)-to-(\d+)-percent$")
HONORIFICS = re.compile(r"^(mr|mrs|ms|miss|dr|prof|sir|lord|lady|dame|mx|rev)\b\.?\s+")
STRONG_FILTER = ("coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 "
                 "AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)")


def relate(statement, parameters=None):
    command = [RELATE, "--database", str(DATABASE), "--read-only", "--mode", "jsonl", "--timeout", "600000"]
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def person_key(name, year, month):
    text = re.sub(r"[^a-z0-9 ]", " ", name.casefold())
    text = HONORIFICS.sub("", " ".join(text.split()))
    return f"{' '.join(text.split())}|{year}|{month}"


def share_band(natures):
    for nature in natures:
        match = SHARE_BAND.match(nature)
        if match:
            return int(match.group(1)), int(match.group(2))
    return None


def read_zip(args):
    path, strong_person_keys = args
    corporate = []
    personal = []
    filed = set()
    with zipfile.ZipFile(path) as archive:
        for member in archive.namelist():
            with archive.open(member) as handle:
                for line in handle:
                    if b'"ceased_on"' not in line:
                        filed.add(pad(line.split(b'"company_number":"', 1)[-1].split(b'"', 1)[0].decode()))
                    if b"ownership-of-shares" not in line or b'"ceased_on"' in line:
                        continue
                    record = json.loads(line)
                    data = record["data"]
                    if "ceased_on" in data:
                        continue
                    kind = data.get("kind")
                    if kind not in PERSON_KINDS:
                        continue
                    band = share_band(data.get("natures_of_control", []))
                    if band is None:
                        continue
                    owned = pad(record["company_number"])
                    if kind in ENTITY_KINDS:
                        registration = (data.get("identification") or {}).get("registration_number") or ""
                        if not registration.strip():
                            corporate.append((owned, None, owner_key("", data.get("name", "").replace("\t", " "), ""), band[0], band[1]))
                        else:
                            owner = pad(registration)
                            identification = data.get("identification") or {}
                            country = identification.get("country_registered") or identification.get("place_registered") or ""
                            placeholder = owner_key(owner, data.get("name", "").replace("\t", " "), country.strip()) if is_placeholder(owner) else None
                            if owner != owned:
                                corporate.append((owned, owner, placeholder, band[0], band[1]))
                    elif kind == "individual-person-with-significant-control":
                        name = data.get("name", "")
                        if not name.strip():
                            continue
                        birth = data.get("date_of_birth") or {}
                        key = person_key(name, birth.get("year", ""), birth.get("month", ""))
                        if key in strong_person_keys:
                            personal.append((owned, key, band[0], band[1]))
    return corporate, personal, filed


def strong_parties():
    rows = relate(f"MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE {STRONG_FILTER} "
                  "RETURN DISTINCT labels(n)[0] AS label, n.number AS number, n.key AS key")
    companies = {row["number"] for row in rows if row["label"] == "Company"}
    persons = {row["key"] for row in rows if row["label"] == "Person"}
    return companies, persons


def build_edges(strong_companies, strong_persons, workers):
    parts = sorted(SNAPSHOT.glob("*.zip"))
    owners_of = defaultdict(list)
    owned_by = defaultdict(list)
    corporate_nodes = set()
    personal_edges = []
    found = []
    filed = set()
    with Pool(workers) as pool:
        for corporate, personal, numbers in pool.imap_unordered(read_zip, [(part, strong_persons) for part in parts]):
            found += corporate
            filed |= numbers
            personal_edges += personal
    with REGISTER.open(newline="") as handle:
        known = filed | {row["number"] for row in csv.DictReader(handle)}
    for owned, number, placeholder, lo, hi in found:
        if number is None and placeholder not in strong_companies:
            continue
        owner = placeholder if placeholder and number not in known else number
        corporate_nodes.add(owned)
        corporate_nodes.add(owner)
        owners_of[owned].append((("C", owner), lo, hi))
        owned_by[("C", owner)].append((owned, lo, hi))
    companies = corporate_nodes | strong_companies | {owned for owned, *_ in personal_edges if owned in known}
    kept_personal = 0
    for owned, key, lo, hi in personal_edges:
        if owned in companies:
            owners_of[owned].append((("P", key), lo, hi))
            owned_by[("P", key)].append((owned, lo, hi))
            kept_personal += 1
    return owners_of, owned_by, companies, kept_personal, len(parts)


class Walker:
    def __init__(self, owners_of, strong_companies, strong_persons):
        self.owners_of = owners_of
        strong = {("C", number) for number in strong_companies} | {("P", key) for key in strong_persons}
        self.blocked_lo = self.fixpoint(strong, 1)
        self.blocked_hi = self.fixpoint(strong, 2) | self.blocked_lo

    def fixpoint(self, strong, column):
        blocked = set(strong)
        changed = True
        while changed:
            changed = False
            for number, owners in self.owners_of.items():
                if ("C", number) in blocked:
                    continue
                if sum(stake[column] for stake in owners if stake[0] in blocked) >= 50:
                    blocked.add(("C", number))
                    changed = True
        return blocked

    def aggregate(self, target):
        stakes = [stake for stake in self.owners_of.get(target, ()) if stake[0] in self.blocked_hi]
        if not stakes:
            return None
        lo = min(100.0, float(sum(stake[1] for stake in stakes if stake[0] in self.blocked_lo)))
        hi = min(100.0, float(sum(stake[2] for stake in stakes)))
        return lo, hi, len({stake[0] for stake in stakes})

    def reached(self):
        return {number: value for number in self.owners_of if (value := self.aggregate(number))}


def blocker_view(row):
    return row["lo_pct"], row["hi_pct"], len(row["blockers"])


def store_rows():
    return {row["number"]: blocker_view(row) for row in relate((QUERIES / "ofac_50_blockers_all.cypher").read_text())}


def store_row_single(number):
    rows = relate((QUERIES / "ofac_50.cypher").read_text(), {"number": number})
    return blocker_view(rows[0]) if rows else None


def verdict_numbers():
    with VERDICTS.open() as handle:
        return [row["number"] for row in csv.DictReader(handle, delimiter="\t")]


def compare(label, number, walked, stored):
    if walked is None and stored is None:
        return None
    if walked is None or stored is None:
        return f"{label} {number}: walk={fmt(walked)} store={fmt(stored)}"
    if abs(walked[0] - stored[0]) > TOLERANCE or abs(walked[1] - stored[1]) > TOLERANCE or walked[2] != stored[2]:
        return f"{label} {number}: walk={fmt(walked)} store={fmt(stored)}"
    return None


def fmt(value):
    return "none" if value is None else f"lo={value[0]:.4f} hi={value[1]:.4f} blocked_owners={value[2]}"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    started = time.time()
    strong_companies, strong_persons = strong_parties()
    owners_of, owned_by, companies, personal_kept, zips = build_edges(strong_companies, strong_persons, args.workers)
    read_seconds = time.time() - started
    walker = Walker(owners_of, strong_companies, strong_persons)
    store_total = relate("MATCH (c:Company) RETURN count(c) AS n")[0]["n"]

    sample = random.Random(SEED).sample(sorted(companies), SAMPLE_SIZE)
    verdict_set = verdict_numbers()
    targets = [("random", number) for number in sample] + [("verdict", number) for number in verdict_set]
    disagreements = []
    agreed = {"random": 0, "verdict": 0}
    nonzero = {"random": 0, "verdict": 0}
    stored_batch = store_rows()
    for label, number in targets:
        walked = walker.aggregate(number)
        stored = stored_batch.get(number)
        if walked is not None:
            nonzero[label] += 1
        problem = compare(label, number, walked, stored)
        if problem:
            disagreements.append(problem)
        else:
            agreed[label] += 1

    spot = [number for number in sorted(stored_batch)][:SPOT_CHECKS] + sample[:SPOT_CHECKS // 2]
    spot_mismatch = [number for number in spot if store_row_single(number) != stored_batch.get(number)]
    forward = walker.reached()
    reached_problems = [problem for number in sorted(set(forward) | set(stored_batch))
                        if (problem := compare("reached", number, forward.get(number), stored_batch.get(number)))]
    reached_count = len(forward)
    forward = {number: value for number, value in forward.items() if value[1] >= 50}
    stored_all = {row["number"]: (row["lo_pct"], row["hi_pct"], forward.get(row["number"], (0, 0, None))[2])
                  for row in relate((QUERIES / "ofac_50_all.cypher").read_text())}
    all_numbers = sorted(set(forward) | set(stored_all))
    all_disagreements = []
    for number in all_numbers:
        problem = compare("full-store", number, forward.get(number), stored_all.get(number))
        if problem:
            all_disagreements.append(problem)

    lines = [
        f"independent walk of the raw Companies House PSC snapshot ({zips} zips) against {DATABASE.name}",
        "reads only data/raw/psc_snapshot_2026-12-01; the store supplies the strongly listed parties once and the comparison values",
        "corporate owners with a placeholder registration number (N/A, 00000000, ...) that is not a Companies House number are keyed on number + name + country of registration, as scripts/build_graph.py does",
        "corporate and legal-person owners filed with no registration number are kept only when their name key (~name~) is a strongly listed party, as scripts/unnumbered_owner_match.py does",
        "convention (OFAC FAQ 401, as scripts/ofac50.py): a company owned 50% or more in aggregate by blocked parties is blocked and its stakes count in full; "
        "fixpoint over the raw edges with no hop limit (the store stops at 6 OWNS hops), lo over companies blocked at the lower bounds, hi at the upper bounds, each capped at 100; "
        "compared: lo, hi and the number of blocked direct owners",
        f"strongly listed parties from the store: {len(strong_companies)} companies, {len(strong_persons)} persons",
        f"companies in the independent edge set: {len(companies)}; store Company nodes: {store_total}",
        f"current share-band corporate edges: {sum(len(v) for v in owners_of.values()) - personal_kept}; person edges to strong persons: {personal_kept}",
        f"seed {SEED}; sample {SAMPLE_SIZE} random companies plus {len(verdict_set)} sanctions-verdict companies",
        f"random sample agree: {agreed['random']} of {SAMPLE_SIZE} (companies with a blocked direct owner: {nonzero['random']})",
        f"verdict companies agree: {agreed['verdict']} of {len(verdict_set)} (companies with a blocked direct owner: {nonzero['verdict']})",
        f"total agree: {sum(agreed.values())} of {len(targets)}",
        f"full store: companies with hi>=50, independent {len(forward)}, store {len(stored_all)}, "
        f"agree {len(all_numbers) - len(all_disagreements)} of {len(all_numbers)}",
        f"independent walk: hi>=50 {len(forward)}, lo>=50 {sum(v[0] >= 50 for v in forward.values())}; "
        f"store: hi>=50 {len(stored_all)}, lo>=50 {sum(v[0] >= 50 for v in stored_all.values())}",
        f"single-number ofac_50.cypher spot check on {len(spot)} companies: {len(spot) - len(spot_mismatch)} identical to the batched run",
        f"every company with a stake held by a blocked party (any share): independent {reached_count}, "
        f"store returned {len(stored_batch)}, disagreements {len(reached_problems)}",
        f"disagreements: {len(disagreements)} in the {len(targets)} targets, {len(all_disagreements)} in the full store",
    ]
    lines += disagreements + all_disagreements + reached_problems
    lines.append(f"seconds: reading {read_seconds:.0f}, total {time.time() - started:.0f}")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
