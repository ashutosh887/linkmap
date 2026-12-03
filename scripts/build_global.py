import argparse
import csv
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
import time
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise
from global_countries import country_codes, to_code

csv.field_size_limit(100_000_000)
ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw"
WORK = ROOT / "data/work"
GLEIF = WORK / "gleif"
EXTRACT = GLEIF / "global"
CSV_DIR = WORK / "global_csv"
REPEX_ZIP = GLEIF / "20261202-1600-gleif-goldencopy-repex-golden-copy.csv.zip"
REPEX_URL = "https://goldencopy.gleif.org/storage/golden-copy-files/2026/12/02/1308440/20261202-1600-gleif-goldencopy-repex-golden-copy.csv.zip"
LEVEL1_URL = "https://goldencopy.gleif.org/storage/golden-copy-files/2026/12/02/1308350/20261202-1600-gleif-goldencopy-lei2-golden-copy.csv.zip"
LEVEL2_URL = "https://goldencopy.gleif.org/storage/golden-copy-files/2026/12/02/1308395/20261202-1600-gleif-goldencopy-rr-golden-copy.csv.zip"
GRAPH_STORE = ROOT / "linkmap-global.rl"
FULL_STORE = WORK / "linkmap-global-full.rl"
BUILD_RESULTS = ROOT / "results/global_build.txt"
MATCH_RESULTS = ROOT / "results/global_list_matches.txt"
RELATE = shutil.which("relate") or "relate"
KINDS = {"DIRECT_PARENT": "direct", "ULTIMATE_PARENT": "ultimate"}
EXCEPTION_KINDS = {"DIRECT_ACCOUNTING_CONSOLIDATION_PARENT": "direct", "ULTIMATE_ACCOUNTING_CONSOLIDATION_PARENT": "ultimate"}
LEI_PATTERN = re.compile(r"(?:Legal Entity (?:Number|Identifier)|\bLEI)\b[:\s#-]*([A-Z0-9]{18}[0-9]{2})\b")
IDENTIFICATION_NUMBER = re.compile(r'<identification\b[^>]*\bnumber="([A-Z0-9]{18}[0-9]{2})"')
REGIMES = ("ofac", "uk", "eu")
LIST_LABELS = {"ofac": "Sanctioned", "uk": "UKDesignated", "eu": "EUDesignated"}
LIST_EDGES = {"ofac": "LISTED_AS", "uk": "UK_LISTED_AS", "eu": "EU_LISTED_AS"}
ENTITY_HEADER = ["lei:ID(Entity)", "name", "country", "jurisdiction", "category", "legal_form", "entity_status", "registration_status",
                 "ra", "ra_entity_id", "city", "direct_parent_exception", "ultimate_parent_exception", "other_names:string[]"]
EDGE_HEADER = [":START_ID(Entity)", ":END_ID(List)", "method", "normalised_name", "name_field", "candidates:int", "lei_candidates:int",
               "alias_only:boolean", "exact_id:boolean", "match_strength", "country_conflict:boolean", "list_countries", "strong:boolean"]


def read_csv(path, **options):
    with path.open(newline="", encoding="utf-8", errors="replace") as handle:
        return list(csv.DictReader(handle, **options))


def read_tsv(path):
    with path.open(newline="", encoding="utf-8") as handle:
        yield from csv.DictReader(handle, delimiter="\t")


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def valid_lei(text):
    return int("".join(str(int(ch, 36)) for ch in text)) % 97 == 1


def quoted_leis(text, pattern=LEI_PATTERN):
    return [lei for lei in pattern.findall(text) if valid_lei(lei)]


def ofac_lists(codes):
    countries = defaultdict(set)
    with (RAW / "add.csv").open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 4 and (code := to_code(row[4], codes)):
                countries[row[0].strip()].add(code)
    leis = defaultdict(set)
    with (RAW / "sdn.csv").open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 11:
                for lei in quoted_leis(row[11]):
                    leis[lei].add(row[0].strip())
    nodes = {}
    names = []
    for row in read_csv(WORK / "sanctions.csv"):
        if row["source"] == "OFAC_SDN":
            nodes[row["sdn_id"]] = {"id": f"O{row['sdn_id']}", "list_id": row["sdn_id"], "name": row["name"], "type": row["type"], "programme": row["programs"], "listed_on": ""}
        names.append((row["sdn_id"], row["normalised_name"], row["type"], row["source"].endswith("ALIAS")))
    return nodes, names, countries, leis


def uk_lists(codes):
    countries = defaultdict(set)
    leis = defaultdict(set)
    with (RAW / "uk_sanctions/UK-Sanctions-List.csv").open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        next(handle)
        for row in csv.DictReader(handle):
            if (code := to_code(row["Address Country"], codes)):
                countries[row["Unique ID"]].add(code)
            for lei in quoted_leis(" ".join((row["Other Information"], row["Business registration number (s)"]))):
                leis[lei].add(row["Unique ID"])
    nodes = {row["uk_id"]: {"id": f"U{row['uk_id']}", "list_id": row["uk_id"], "name": row["name"], "type": row["type"], "programme": row["regime"], "listed_on": ""}
             for row in read_csv(WORK / "uk_designations.csv")}
    names = [(row["uk_id"], row["normalised_name"], row["type"], row["source"].endswith("ALIAS")) for row in read_csv(WORK / "uk_sanctions.csv")]
    return nodes, names, countries, leis


def eu_lists():
    countries = {}
    nodes = {}
    for row in read_csv(WORK / "eu_designations.csv"):
        nodes[row["list_id"]] = {"id": f"E{row['list_id']}", "list_id": row["list_id"], "name": row["name"], "type": row["type"], "programme": row["programme"], "listed_on": row["listed_on"]}
        countries[row["list_id"]] = {c for c in row["address_countries"].split("|") if c}
    leis = defaultdict(set)
    text = (RAW / "eu_sanctions/eu_fsf.xml").read_text(encoding="utf-8", errors="replace")
    for entry in re.findall(r"<sanctionEntity\b.*?</sanctionEntity>", text, flags=re.S):
        reference = re.search(r'euReferenceNumber="([^"]+)"', entry)
        if reference:
            for lei in quoted_leis(entry) + quoted_leis(entry, IDENTIFICATION_NUMBER):
                leis[lei].add(reference.group(1))
    names = [(row["list_id"], row["normalised_name"], row["type"], row["source"].endswith("ALIAS")) for row in read_csv(WORK / "eu_sanctions.csv")]
    return nodes, names, countries, leis


def name_index(names):
    index = defaultdict(dict)
    for list_id, normalised, kind, alias in names:
        if kind == "entity" and normalised:
            index[normalised][list_id] = index[normalised].get(list_id, True) and alias
    return index


def exceptions():
    found = defaultdict(dict)
    with zipfile.ZipFile(REPEX_ZIP) as archive, archive.open(archive.namelist()[0]) as raw:
        for row in csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8")):
            kind = EXCEPTION_KINDS.get(row["Exception.Category"])
            if kind:
                found[row["LEI"]][kind] = row["Exception.Reason.1"]
    return found


def entity_names(row):
    legal = normalise(row["name"], "entity")
    others = [normalise(name, "entity") for name in row["other_names"].split("|") if name]
    return legal, [name for name in dict.fromkeys(others) if name and name != legal]


def match(lists, entities_path):
    indexes = {regime: name_index(lists[regime][1]) for regime in REGIMES}
    wanted = set().union(*indexes.values())
    hits = []
    lei_counts = Counter()
    countries = {}
    for row in read_tsv(entities_path):
        legal, others = entity_names(row)
        seen = set()
        for field, name in [("legal", legal)] + [("other", name) for name in others]:
            if name in wanted and name not in seen:
                seen.add(name)
                lei_counts[name] += 1
                hits.append((row["lei"], name, field))
        if seen or any(row["lei"] in lists[regime][3] for regime in REGIMES):
            countries[row["lei"]] = row["country"]
    edges = {regime: [] for regime in REGIMES}
    for regime in REGIMES:
        nodes, _, list_countries, list_leis = lists[regime]
        index = indexes[regime]
        exact = defaultdict(set)
        for lei, ids in list_leis.items():
            if lei in countries:
                for list_id in ids:
                    if list_id in nodes:
                        exact[lei].add(list_id)
        for lei, ids in exact.items():
            for list_id in sorted(ids):
                edges[regime].append([lei, nodes[list_id]["id"], "lei-identifier", "", "", 1, 1, False, True, "lei", False,
                                      "|".join(sorted(list_countries.get(list_id, ()))), True])
        for lei, name, field in hits:
            candidates = index.get(name)
            if not candidates:
                continue
            for list_id, alias_only in candidates.items():
                if list_id not in nodes or list_id in exact.get(lei, ()):
                    continue
                listed = list_countries.get(list_id, set())
                conflict = bool(listed) and bool(countries[lei]) and countries[lei] not in listed
                strength = "name_country" if listed and countries[lei] in listed else "name_only"
                strong = (not conflict and len(candidates) == 1 and lei_counts[name] == 1 and not alias_only
                          and len(name.split()) >= 2)
                edges[regime].append([lei, nodes[list_id]["id"], "exact-normalised-name", name, field, len(candidates), lei_counts[name],
                                      alias_only, False, strength, conflict, "|".join(sorted(listed)), strong])
    return edges


def write(path, header, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)


def cell(value):
    if isinstance(value, bool):
        return "true" if value else "false"
    return value


def build_csvs(lists, edges, excepted):
    relationships = list(read_tsv(EXTRACT / "relationships.tsv"))
    related = {r["child"] for r in relationships} | {r["parent"] for r in relationships}
    listed = {edge[0] for regime in REGIMES for edge in edges[regime]}
    graph_leis = related | listed
    known = set()
    for scope in ("full", "graph"):
        (CSV_DIR / scope).mkdir(parents=True, exist_ok=True)
    full_handle = (CSV_DIR / "full/entities.csv").open("w", newline="", encoding="utf-8")
    graph_handle = (CSV_DIR / "graph/entities.csv").open("w", newline="", encoding="utf-8")
    full_writer, graph_writer = csv.writer(full_handle), csv.writer(graph_handle)
    full_writer.writerow(ENTITY_HEADER)
    graph_writer.writerow(ENTITY_HEADER)
    graph_count = 0
    for row in read_tsv(EXTRACT / "entities.tsv"):
        known.add(row["lei"])
        reasons = excepted.get(row["lei"], {})
        values = [row["lei"], row["name"], row["country"], row["jurisdiction"], row["category"], row["legal_form"], row["entity_status"],
                  row["registration_status"], row["ra"], row["ra_entity_id"], row["city"], reasons.get("direct", ""), reasons.get("ultimate", ""),
                  row["other_names"].replace(";", ",").replace("|", ";")]
        full_writer.writerow(values)
        if row["lei"] in graph_leis:
            graph_writer.writerow(values)
            graph_count += 1
    full_handle.close()
    graph_handle.close()
    consolidates = [[r["parent"], r["child"], KINDS[r["kind"]], r["relationship_status"], r["registration_status"], r["accounting_standard"], r["start_date"]]
                    for r in relationships if r["parent"] in known and r["child"] in known]
    dangling = len(relationships) - len(consolidates)
    for scope in ("full", "graph"):
        write(CSV_DIR / scope / "consolidates.csv", [":START_ID(Entity)", ":END_ID(Entity)", "kind", "relationship_status", "registration_status", "accounting_standard", "start_date"], consolidates)
        for regime in REGIMES:
            nodes = lists[regime][0]
            write(CSV_DIR / scope / f"{regime}_nodes.csv", ["id:ID(List)", "list_id", "name", "type", "programme", "listed_on"],
                  [[n["id"], n["list_id"], n["name"], n["type"], n["programme"], n["listed_on"]] for n in nodes.values()])
            write(CSV_DIR / scope / f"{regime}_edges.csv", EDGE_HEADER, [[cell(v) for v in edge] for edge in edges[regime]])
    return {"relationships": len(relationships), "consolidates": len(consolidates), "dangling": dangling, "graph_entities": graph_count,
            "related_entities": len(related), "listed_entities": len(listed), "all_entities": len(known)}


INDEXES = ("CREATE INDEX IF NOT EXISTS FOR (e:Entity) ON (e.country)",)


def import_store(scope, target):
    staging = target.with_name(target.stem + ".building.rl")
    if staging.exists():
        shutil.rmtree(staging) if staging.is_dir() else staging.unlink()
    folder = CSV_DIR / scope
    command = [RELATE, "import", "--database", str(staging), "--nodes", f"Entity={folder / 'entities.csv'}"]
    for regime in REGIMES:
        command += ["--nodes", f"{LIST_LABELS[regime]}={folder / f'{regime}_nodes.csv'}"]
    command += ["--relationships", f"CONSOLIDATES={folder / 'consolidates.csv'}"]
    for regime in REGIMES:
        command += ["--relationships", f"{LIST_EDGES[regime]}={folder / f'{regime}_edges.csv'}"]
    result = subprocess.run(command, check=True, capture_output=True, text=True)
    report = json.loads(result.stdout.strip().splitlines()[-1])
    for statement in INDEXES:
        subprocess.run([RELATE, "--database", str(staging), statement], check=True, capture_output=True)
    compact = target.with_name(target.stem + ".compact.rl")
    if compact.exists():
        compact.unlink()
    subprocess.run([RELATE, "clone", str(staging), str(compact)], check=True, capture_output=True)
    staging.unlink() if staging.is_file() else shutil.rmtree(staging)
    if target.exists():
        backup = WORK / f"{target.stem}.previous.rl"
        shutil.copyfile(target, backup)
    compact.replace(target)
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-full", action="store_true")
    args = parser.parse_args()
    started = time.time()
    codes = country_codes()
    lists = {"ofac": ofac_lists(codes), "uk": uk_lists(codes), "eu": eu_lists()}
    edges = match(lists, EXTRACT / "entities.tsv")
    excepted = exceptions()
    counts = build_csvs(lists, edges, excepted)
    reports = {"graph": import_store("graph", GRAPH_STORE)}
    if not args.skip_full:
        reports["full"] = import_store("full", FULL_STORE)
    lines = [
        "Global entity screening store: every GLEIF LEI, its accounting-consolidation parents, and OFAC, UK and EU list matches",
        f"Level 1: {LEVEL1_URL}",
        f"Level 2 relationships: {LEVEL2_URL}",
        f"Level 2 reporting exceptions: {REPEX_URL}",
        "GLEIF Golden Copy publish date 2026-12-02 16:00 UTC, licence CC0 1.0 (https://www.gleif.org/en/about/open-data)",
        "Lists: OFAC SDN (sdn.csv, alt.csv, add.csv), UK Sanctions List CSV (01-Dec-2026), EU financial sanctions file (eu_fsf.xml), the same files the UK store uses",
        f"LEI records read: {counts['all_entities']}",
        f"parent relationships (IS_DIRECTLY_CONSOLIDATED_BY, IS_ULTIMATELY_CONSOLIDATED_BY, LEI to LEI): {counts['relationships']}; loaded {counts['consolidates']}; endpoint not in level 1: {counts['dangling']}",
        f"LEIs in any parent relationship: {counts['related_entities']}; LEIs with a list edge: {counts['listed_entities']}",
        f"screening graph (committed store, LEIs with a parent, a child or a list edge): {counts['graph_entities']} entities",
        f"reporting exceptions read for {len(excepted)} LEIs",
    ]
    for scope, report in reports.items():
        target = GRAPH_STORE if scope == "graph" else FULL_STORE
        lines.append(f"{scope} store {target.relative_to(ROOT)}: {target.stat().st_size} bytes, sha256 {sha256(target)}, nodes {report.get('nodes_by_label')}, relationships {report.get('relationships_by_type')}")
    lines.append(f"seconds: {time.time() - started:.0f}")
    BUILD_RESULTS.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    match_lines = ["List edges written to the global store (Entity)-[:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->(list entry)",
                   "Guards, as in the UK pipeline: exact normalised name only (build_sanctions.normalise), entity list entries only; strong needs",
                   "  one list entry for the name, a primary name (not alias only), 2 or more tokens and no country conflict,",
                   "  plus one global guard: exactly one LEI carries that normalised name. An LEI quoted in the list entry is an identifier match.",
                   "  Country conflict: the list entry has address countries and the LEI legal address country is not among them."]
    for regime in REGIMES:
        rows = edges[regime]
        by = Counter((edge[9], edge[12], edge[10]) for edge in rows)
        match_lines.append(f"{regime}: {len(rows)} edges, {len({e[0] for e in rows})} LEIs, strong {sum(e[12] for e in rows)} edges on {len({e[0] for e in rows if e[12]})} LEIs")
        match_lines += [f"    match_strength={s} strong={st} country_conflict={c}: {n}" for (s, st, c), n in sorted(by.items(), key=str)]
        match_lines.append(f"    list entries quoting an LEI: {sum(len(v) for v in lists[regime][3].values())} on {len(lists[regime][3])} LEIs")
    MATCH_RESULTS.write_text("\n".join(match_lines) + "\n")
    print("\n".join(match_lines))


if __name__ == "__main__":
    main()
