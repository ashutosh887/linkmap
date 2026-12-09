import argparse
import csv
import hashlib
import random
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import person_matching as pm

ROOT = Path(__file__).resolve().parent.parent
BEFORE = ROOT / "linkmap.rl"
AFTER = ROOT / "data" / "work" / "f3_test.rl"
REPORT = ROOT / "results" / "person_matching.txt"
SET_FILE = ROOT / "evals" / "person_match_set.csv"
SET_HASH = ROOT / "evals" / "person_match_set.sha256"
SEED = 887
SAMPLE_SIZE = 20
LISTS = (("OFAC SDN", "LISTED_AS", "Sanctioned", "sdn_id"), ("UK list", "UK_LISTED_AS", "UKDesignated", "uk_id"))
SET_FIELDS = ["list", "list_id", "list_name", "list_dob_text", "person_name", "person_birth_year", "person_birth_month",
              "method", "similarity", "companies", "check_name", "check_dob", "check_verdict"]


def query(database, statement):
    return pm.cypher(database, statement, read_only=True)


def person_edges(database, relationship, label, id_property):
    return {(r["person"], r["entry"]): r for r in query(database, (
        f"MATCH (p:Person)-[l:{relationship}]->(s:{label}) "
        f"RETURN p.key AS person, s.{id_property} AS entry, coalesce(l.match_strength, 'unlabelled') AS strength, "
        f"l.method AS method, l.similarity AS similarity, l.candidates AS candidates, l.alias_only AS alias_only, "
        f"size(split(l.normalised_name, ' ')) AS tokens"))}


def strong(edge):
    return edge["candidates"] == 1 and (not edge["alias_only"] or edge["strength"] == "dob_match") and edge["tokens"] >= 2


def raw_sdn_dob_text():
    texts = {}
    with open(pm.SDN_PATH, newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 11 and row[2].strip().lower() == "individual":
                texts[row[0].strip()] = "; ".join(item.strip() for item in row[11].split(";")
                                                   if re.match(r"^\s*(?:alt\.\s+)?DOB\s", item, re.I))
    return texts


def raw_uk_dob_text():
    texts = {}
    for designation in ET.parse(pm.UK_XML_PATH).getroot().findall("Designation"):
        if (designation.findtext("IndividualEntityShip") or "").strip() == "Individual":
            texts[designation.findtext("UniqueID").strip()] = "; ".join(
                (node.text or "").strip() for node in designation.iter("DOB"))
    return texts


def tokens(text):
    return {t for t in re.sub(r"[^A-Z ]", " ", text.upper()).split() if t not in {"MR", "MRS", "MS", "MISS", "DR", "SIR"}}


def list_dob_agrees(text, year, month):
    month_names = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")
    for item in re.split(r";\s*", text):
        item = item.strip()
        uk = re.match(r"^(\d{2}|dd)/(\d{2})/(\d{4})$", item)
        if uk and int(uk.group(3)) == year and int(uk.group(2)) == month:
            return True
        sdn = re.search(r"(?:(\d{1,2})\s+)?([A-Za-z]{3})[a-z]*\s+(\d{4})$", item.rstrip("."))
        if sdn and " to " not in item and "circa" not in item.lower() and int(sdn.group(3)) == year \
                and sdn.group(2).upper() in month_names and month_names.index(sdn.group(2).upper()) + 1 == month:
            return True
    return False


def hand_check_rows(database):
    rows = []
    for list_name, relationship, label, id_property in LISTS:
        rows += [dict(r, list=list_name) for r in query(database, (
            f"MATCH (p:Person)-[l:{relationship}]->(s:{label}) WHERE l.match_strength = 'dob_match' "
            f"OPTIONAL MATCH (p)-[:OWNS|CONTROLS]->(c:Company) "
            f"RETURN s.{id_property} AS list_id, s.name AS list_name, p.name AS person_name, p.birth_year AS year, "
            f"p.birth_month AS month, l.method AS method, l.similarity AS similarity, "
            f"collect(DISTINCT c.number) AS companies ORDER BY list_id, person_name"))]
    random.Random(SEED).shuffle(rows)
    sample = sorted(rows[:SAMPLE_SIZE], key=lambda r: (r["list"], r["list_id"], r["person_name"]))
    sdn_text, uk_text = raw_sdn_dob_text(), raw_uk_dob_text()
    out = []
    for r in sample:
        dob_text = (sdn_text if r["list"] == "OFAC SDN" else uk_text).get(r["list_id"], "")
        shared = tokens(r["person_name"]) & tokens(r["list_name"])
        name_ok = len(shared) >= 2 or tokens(r["list_name"]) <= tokens(r["person_name"])
        dob_ok = list_dob_agrees(dob_text, r["year"], r["month"])
        out.append({"list": r["list"], "list_id": r["list_id"], "list_name": r["list_name"], "list_dob_text": dob_text,
                    "person_name": r["person_name"], "person_birth_year": r["year"], "person_birth_month": r["month"],
                    "method": r["method"] or "name-only (original)",
                    "similarity": "" if r["similarity"] is None else f"{r['similarity']:.4f}",
                    "companies": " ".join(sorted(r["companies"])),
                    "check_name": "same name" if name_ok else "partial name: " + " ".join(sorted(shared)),
                    "check_dob": "month and year agree" if dob_ok else "no",
                    "check_verdict": "match to review" if name_ok and dob_ok else "doubtful"})
    return len(rows), out


def write_set(rows):
    SET_FILE.parent.mkdir(exist_ok=True)
    with open(SET_FILE, "w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=SET_FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    digest = hashlib.sha256(SET_FILE.read_bytes()).hexdigest()
    SET_HASH.write_text(f"{digest}  evals/{SET_FILE.name}\n")
    return digest


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--before", type=lambda v: Path(v).resolve(), default=BEFORE)
    parser.add_argument("--after", type=lambda v: Path(v).resolve(), default=AFTER)
    args = parser.parse_args()
    lines = [f"before store: {args.before.relative_to(ROOT)}", f"after store: {args.after.relative_to(ROOT)}",
             f"after store bytes (compacted by relate clone): {args.after.stat().st_size}",
             "dob rule: a person edge is dob_match when the PSC birth month and year fall inside a list date of birth that "
             "fixes the month (full date, month and year, or a range of 12 months or less); dob_conflict when every list "
             "date of birth excludes it (conflict edges are dropped); name_only otherwise (no list date of birth, or only "
             "year-only, circa or wide-range dates that contain the person's year)",
             f"candidates: Relate SEARCH over vector index {pm.PERSON_INDEX} (hashed character-trigram vectors, "
             f"{pm.DIMENSIONS} dims, cosine), filtered to the list birth month, top {pm.TOP_K}, Relate score >= "
             f"{pm.MIN_SIMILARITY} (score = (1 + cosine) / 2, so cosine >= {2 * pm.MIN_SIMILARITY - 1:.1f}); Cypher then keeps a "
             f"candidate only if at least {pm.MIN_SHARED_TOKENS} name tokens are shared, the PSC surname (last token) is in the "
             f"list name, and the birth month and year agree"]
    for list_name, relationship, label, id_property in LISTS:
        before = person_edges(args.before, relationship, label, id_property)
        after = person_edges(args.after, relationship, label, id_property)
        kept = set(before) & set(after)
        dropped = set(before) - set(after)
        added = set(after) - set(before)
        confirmed = [k for k in kept if after[k]["strength"] == "dob_match"]
        name_only = [k for k in kept if after[k]["strength"] == "name_only"]
        lines += [
            f"[{list_name}] person leads before (edges / persons): {len(before)} / {len({p for p, _ in before})}",
            f"[{list_name}] person leads before, strong-name rule (usable as blockers): {sum(strong(e) for e in before.values())}",
            f"[{list_name}] person edges after (edges / persons): {len(after)} / {len({p for p, _ in after})}",
            f"[{list_name}] confirmed by DOB month/year (kept, now dob_match): {len(confirmed)}",
            f"[{list_name}] of which strong-name: {sum(strong(after[k]) for k in confirmed)}",
            f"[{list_name}] kept as name_only (no usable list DOB): {len(name_only)}",
            f"[{list_name}] dropped (list DOBs exclude the PSC birth month/year): {len(dropped)}",
            f"[{list_name}] of which strong-name: {sum(strong(before[k]) for k in dropped)}",
            f"[{list_name}] new dob_match edges found by vector SEARCH: {len(added)}",
            f"[{list_name}] dob_match edges after, total (edges / persons): "
            f"{sum(e['strength'] == 'dob_match' for e in after.values())} / "
            f"{len({p for p, e in after.items() if e['strength'] == 'dob_match'})}",
        ]
    population, sample = hand_check_rows(args.after)
    digest = write_set(sample)
    lines += [f"hand-check: seed {SEED}, {len(sample)} of {population} dob_match edges, set {SET_FILE.relative_to(ROOT)} sha256 {digest}",
              f"hand-check name agrees: {sum(r['check_name'] == 'same name' for r in sample)}",
              f"hand-check DOB month and year agree with the list text: {sum(r['check_dob'] == 'month and year agree' for r in sample)}",
              f"hand-check match to review: {sum(r['check_verdict'] == 'match to review' for r in sample)}"]
    lines += [f"  {r['list']} {r['list_id']} {r['list_name']} [{r['list_dob_text']}] <- {r['person_name']} "
              f"{r['person_birth_month']}/{r['person_birth_year']} ({r['method']}, {r['check_name']}, {r['check_dob']})"
              for r in sample]
    REPORT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
