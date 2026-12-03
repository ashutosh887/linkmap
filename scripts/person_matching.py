import argparse
import csv
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
SDN_PATH = ROOT / "data" / "raw" / "sdn.csv"
UK_XML_PATH = ROOT / "data" / "raw" / "uk_sanctions" / "UK-Sanctions-List.xml"
DIMENSIONS = 128
TOP_K = 10
MIN_SIMILARITY = 0.9
MIN_SHARED_TOKENS = 2
SHARDS = 32
WORKERS = 8
RRF_CONSTANT = 60
MAX_PRECISE_RANGE_MONTHS = 12
CIRCA_YEARS = 2
CHUNK_ROWS = 15000
MONTHS = {name: number for number, name in enumerate(
    ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"), 1)}
MONTH_TEXT = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
SDN_DATE = re.compile(rf"^(?:(?P<day>\d{{1,2}})\s+)?(?:(?P<month>{MONTH_TEXT})\s+)?(?P<year>\d{{4}})$", re.I)
LISTED_INDEX = "listed_name_vec"
PERSON_INDEX = "person_name_vec"
STAGE_DIRECTORY = "person-matching"
BUILD_COUNTS_FILE = ROOT / "results" / "person_matching_build.txt"


def trigram_vector(normalised_name, dimensions=DIMENSIONS):
    vector = [0.0] * dimensions
    for token in normalised_name.split():
        padded = f"^{token}$"
        for start in range(max(1, len(padded) - 2)):
            digest = hashlib.blake2b(padded[start:start + 3].encode(), digest_size=8).digest()
            value = int.from_bytes(digest, "little")
            vector[value % dimensions] += 1.0 if (value >> 32) & 1 else -1.0
    norm = math.sqrt(sum(x * x for x in vector))
    if not norm:
        return None
    peak = max(abs(x) for x in vector)
    return [round(x / peak * 127) for x in vector]


def month_index(year, month):
    return year * 12 + month - 1


def interval(first, last, precise):
    return (first, last, 1 if precise else 0)


def parse_sdn_date(text):
    text = text.strip().rstrip(".").strip()
    circa = text.lower().startswith("circa")
    if circa:
        text = text[5:].strip()
    match = SDN_DATE.match(text)
    if not match:
        return None
    year = int(match.group("year"))
    month = MONTHS.get(match.group("month")[:3].lower()) if match.group("month") else None
    if circa:
        return interval(month_index(year - CIRCA_YEARS, 1), month_index(year + CIRCA_YEARS, 12), False)
    if month:
        return interval(month_index(year, month), month_index(year, month), True)
    return interval(month_index(year, 1), month_index(year, 12), False)


def parse_sdn_dob(item):
    item = re.sub(r"^(?:alt\.\s+)?DOB\s+", "", item.strip(), flags=re.I)
    if " to " in item:
        start, end = (parse_sdn_date(part) for part in item.split(" to ", 1))
        if not (start and end):
            return None
        span = end[1] - start[0] + 1
        return interval(start[0], end[1], start[2] == 1 and end[2] == 1 and span <= MAX_PRECISE_RANGE_MONTHS)
    spanned = re.match(r"^circa\s+(\d{4})-(\d{4})$", item, re.I)
    if spanned:
        return interval(month_index(int(spanned.group(1)), 1), month_index(int(spanned.group(2)), 12), False)
    return parse_sdn_date(item)


def sdn_dobs(remarks):
    found = []
    for item in remarks.split(";"):
        if re.match(r"^\s*(?:alt\.\s+)?DOB\s", item, re.I):
            parsed = parse_sdn_dob(item)
            if parsed:
                found.append(parsed)
    return found


def parse_uk_dob(text):
    match = re.match(r"^(\d{2}|dd)/(\d{2}|mm)/(\d{4})$", (text or "").strip())
    if not match:
        year_only = re.match(r"^(\d{4})$", (text or "").strip())
        if not year_only:
            return None
        year = int(year_only.group(1))
        return interval(month_index(year, 1), month_index(year, 12), False)
    month_text, year = match.group(2), int(match.group(3))
    if month_text == "mm" or not 1 <= int(month_text) <= 12:
        return interval(month_index(year, 1), month_index(year, 12), False)
    month = int(month_text)
    return interval(month_index(year, month), month_index(year, month), True)


def load_sdn_individual_dobs():
    dobs = {}
    with open(SDN_PATH, newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 11 and row[2].strip().lower() == "individual":
                dobs[row[0].strip()] = sdn_dobs(row[11])
    return dobs


def load_uk_individual_dobs():
    dobs = {}
    for designation in ET.parse(UK_XML_PATH).getroot().findall("Designation"):
        if (designation.findtext("IndividualEntityShip") or "").strip() != "Individual":
            continue
        found = [parse_uk_dob(node.text) for node in designation.iter("DOB")]
        dobs[designation.findtext("UniqueID").strip()] = sorted({d for d in found if d})
    return dobs


def format_dobs(intervals):
    return "|".join(f"{a}:{b}:{p}" for a, b, p in intervals)


def listed_name_rows(work, list_name, names_file, id_column, alias_source, dobs):
    seen = set()
    with open(work / names_file, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            list_id = row[id_column]
            if row["type"] != "individual" or list_id not in dobs:
                continue
            normalised = row["normalised_name"]
            if len(normalised.split()) < 2 or (list_id, normalised) in seen:
                continue
            seen.add((list_id, normalised))
            vector = trigram_vector(normalised)
            if vector is None:
                continue
            yield [f"{list_name}{list_id}#{len(seen)}", f"{list_name}{list_id}", row["name"], normalised,
                   "true" if row["source"] == alias_source else "false", format_dobs(dobs[list_id]),
                   " ".join(map(str, vector))]


def write_chunks(directory, stem, header, rows):
    directory.mkdir(parents=True, exist_ok=True)
    paths = []
    chunk = []
    for row in rows:
        chunk.append(row)
        if len(chunk) >= CHUNK_ROWS:
            paths.append(flush(directory, stem, len(paths), header, chunk))
            chunk = []
    if chunk or not paths:
        paths.append(flush(directory, stem, len(paths), header, chunk))
    return paths


def flush(directory, stem, number, header, rows):
    path = directory / f"{stem}_{number}.csv"
    with open(path, "w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)
    return path


def cypher(database, statement, load_dir=None, read_only=False, parameters=None):
    command = [RELATE, "--database", str(database), "--mode", "jsonl", "--timeout", "1800000"]
    if read_only:
        command.append("--read-only")
    if load_dir:
        command += ["--load-csv-dir", str(load_dir)]
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={value}"]
    result = subprocess.run(command + [statement], capture_output=True, text=True)
    if result.returncode:
        sys.exit(f"relate failed ({result.returncode}) on {statement[:80]!r}:\n{result.stdout}{result.stderr}")
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def use_sources(sdn_path, uk_xml_path):
    global SDN_PATH, UK_XML_PATH
    SDN_PATH, UK_XML_PATH = Path(sdn_path), Path(uk_xml_path)


def prepare_files(csv_dir, work, person_normalised):
    stage = csv_dir / STAGE_DIRECTORY
    persons = []
    with open(csv_dir / "persons.csv", newline="") as handle:
        for row in csv.DictReader(handle):
            year, month = row["birth_year:int"], row["birth_month:int"]
            normalised = person_normalised(row["name"])
            vector = trigram_vector(normalised) if len(normalised.split()) >= 2 and year and month else None
            if vector:
                persons.append((row["id:ID(Entity)"], month_index(int(year), int(month)), " ".join(map(str, vector))))
    sdn = load_sdn_individual_dobs()
    uk = load_uk_individual_dobs()
    dob_rows = [("S" + list_id, format_dobs(found)) for list_id, found in sdn.items()]
    dob_rows += [("U" + list_id, format_dobs(found)) for list_id, found in uk.items()]
    names = list(listed_name_rows(work, "S", "sanctions.csv", "sdn_id", "OFAC_SDN_ALIAS", sdn))
    names += list(listed_name_rows(work, "U", "uk_sanctions.csv", "uk_id", "UK_ALIAS", uk))
    for number, row in enumerate(names):
        row.append(number % SHARDS)
    name_header = ["id", "entry", "name", "normalised", "alias", "dobs", "vec", "shard"]
    return {
        "persons": write_chunks(stage, "person_vectors", ["id", "ym", "vec"], persons),
        "dobs": write_chunks(stage, "listed_dobs", ["id", "dobs"], dob_rows),
        "names": write_chunks(stage, "listed_names", name_header, names),
        "stage": stage,
        "counts": {"persons_with_vector": len(persons), "listed_names": len(names),
                   "listed_individuals_with_dob_list": sum(1 for _, d in dob_rows if d)},
    }


def vector_literal(column):
    return f"vector([x IN split({column}, ' ') | toInteger(x)], {DIMENSIONS}, INT8)"


def parsed_dobs(column):
    return (f"[x IN split({column}, '|') WHERE x <> '' | [toInteger(split(x, ':')[0]), toInteger(split(x, ':')[1]), "
            f"toInteger(split(x, ':')[2])]]")


def load_statements(files, load_dir):
    statements = []

    def source(path):
        return f"LOAD CSV WITH HEADERS FROM 'file:///{path.relative_to(load_dir).as_posix()}' AS r "

    for path in files["persons"]:
        statements.append(source(path) + f"MATCH (p:Person {{id: r.id}}) "
                          f"SET p.name_vec = {vector_literal('r.vec')}, p.birth_ym = toInteger(r.ym)")
    for path in files["names"]:
        statements.append(source(path) + f"CREATE (:ListedName {{id: r.id, entry: r.entry, name: r.name, "
                          f"normalised: r.normalised, alias_only: r.alias = 'true', dob_ranges: r.dobs, "
                          f"shard: toInteger(r.shard), vec: {vector_literal('r.vec')}}})")
    for path in files["dobs"]:
        statements.append(source(path) + "OPTIONAL MATCH (s:Sanctioned {id: r.id}) OPTIONAL MATCH (u:UKDesignated {id: r.id}) "
                          "WITH r, coalesce(s, u) AS entry WHERE entry IS NOT NULL SET entry.dob_ranges = r.dobs")
    return statements


STATUS = """CASE
  WHEN ym IS NULL THEN 'name_only'
  WHEN size(dobs) = 0 THEN 'name_only'
  WHEN size([d IN dobs WHERE d[2] = 1 AND d[0] <= ym AND ym <= d[1]]) > 0 THEN 'dob_match'
  WHEN size([d IN dobs WHERE ym < d[0] OR ym > d[1]]) = size(dobs) THEN 'dob_conflict'
  ELSE 'name_only' END"""


def status_clause(entry):
    return (f"WITH *, CASE WHEN p.birth_year IS NULL OR p.birth_month IS NULL THEN NULL "
            f"ELSE p.birth_year * 12 + p.birth_month - 1 END AS ym, {parsed_dobs(entry + '.dob_ranges')} AS dobs "
            f"WITH *, {STATUS} AS strength")


def existing_edge_statements():
    statements = []
    for relationship, label in (("LISTED_AS", "Sanctioned"), ("UK_LISTED_AS", "UKDesignated")):
        statements.append(
            f"MATCH (p:Person)-[l:{relationship}]->(s:{label}) {status_clause('s')} SET l.match_strength = strength")
        statements.append(
            f"MATCH (c:Company)-[l:{relationship}]->(:{label}) "
            f"SET l.match_strength = CASE WHEN l.exact_id THEN 'registration_number' ELSE 'name_only' END")
    return statements


def drop_statements():
    return [f"MATCH (:Person)-[l:{r}]->() WHERE l.match_strength = 'dob_conflict' DELETE l"
            for r in ("LISTED_AS", "UK_LISTED_AS")]


def index_statements():
    return [f"CREATE VECTOR INDEX {name} IF NOT EXISTS FOR (n:{label}) ON (n.{prop}) {with_clause}"
            f"OPTIONS {{indexConfig: {{`vector.dimensions`: {DIMENSIONS}, `vector.similarity_function`: 'cosine'}}}}"
            for name, label, prop, with_clause in (
                (LISTED_INDEX, "ListedName", "vec", ""),
                (PERSON_INDEX, "Person", "name_vec", "WITH [n.birth_ym] "))]


def search_statement(shard, sink=False):
    tail = ("CREATE (:Candidate {entry: ln.entry, name: ln.normalised, alias_only: ln.alias_only, "
            "person: person, key: key, similarity: similarity})" if sink else
            "RETURN ln.entry AS entry, ln.normalised AS name, ln.alias_only AS alias_only, person, key, similarity")
    return (
        f"MATCH (ln:ListedName {{shard: {shard}}}) "
        f"UNWIND {parsed_dobs('ln.dob_ranges')} AS d WITH ln, d WHERE d[2] = 1 "
        f"UNWIND range(d[0], d[1]) AS ym WITH DISTINCT ln, ym "
        f"CALL (ln, ym) {{ MATCH (p:Person) SEARCH p IN (VECTOR INDEX {PERSON_INDEX} FOR ln.vec "
        f"WHERE p.birth_ym = ym LIMIT {TOP_K}) SCORE AS similarity "
        f"WHERE similarity >= {MIN_SIMILARITY} RETURN p.id AS person, p.key AS key, similarity }} "
        f"{tail}")


CANDIDATE_READ = ("MATCH (c:Candidate) RETURN c.entry AS entry, c.name AS name, c.alias_only AS alias_only, "
                  "c.person AS person, c.key AS key, c.similarity AS similarity")
CANDIDATE_DELETE = "MATCH (c:Candidate) DELETE c"


def collect_candidates(fetch, stage, map_shards=map):
    shards = list(map_shards(fetch, range(SHARDS)))
    rows = [(r["entry"], r["name"], str(r["alias_only"]).lower(), r["person"], r["key"], r["similarity"])
            for shard in shards for r in shard]
    return write_chunks(stage, "candidates", ["entry", "name", "alias", "person", "key", "similarity"], rows), len(rows)


def create_statements(candidate_files, load_dir):
    statements = []
    for relationship, label, prefix in (("LISTED_AS", "Sanctioned", "S"), ("UK_LISTED_AS", "UKDesignated", "U")):
        for path in candidate_files:
            statements.append(
                f"LOAD CSV WITH HEADERS FROM 'file:///{path.relative_to(load_dir).as_posix()}' AS r "
                f"WITH r WHERE r.entry STARTS WITH '{prefix}' "
                f"MATCH (p:Person {{id: r.person}}) MATCH (s:{label} {{id: r.entry}}) "
                f"WHERE NOT EXISTS {{ MATCH (p)-[:{relationship}]->(s) }} "
                f"WITH p, s, r, split(toUpper(split(r.key, '|')[0]), ' ') AS person_tokens, split(r.name, ' ') AS list_tokens "
                f"WHERE size([t IN person_tokens WHERE t IN list_tokens]) >= {MIN_SHARED_TOKENS} "
                f"AND person_tokens[-1] IN list_tokens "
                f"{status_clause('s')} WHERE strength = 'dob_match' "
                f"WITH p, s, r ORDER BY toFloat(r.similarity) DESC "
                f"WITH p, s, head(collect(r)) AS best "
                f"CREATE (p)-[:{relationship} {{method: 'name-vector+dob', normalised_name: best.name, "
                f"confidence: 'medium', candidates: 1, alias_only: best.alias = 'true', exact_id: false, "
                f"match_strength: 'dob_match', similarity: toFloat(best.similarity)}}]->(s)")
    for relationship in ("LISTED_AS", "UK_LISTED_AS"):
        statements.append(f"MATCH (p:Person)-[l:{relationship} {{method: 'name-vector+dob'}}]->() "
                          f"WITH p, collect(l) AS found UNWIND found AS l SET l.candidates = size(found)")
    return statements


def cleanup_statements():
    return [
        f"DROP INDEX {PERSON_INDEX} IF EXISTS",
        "MATCH (p:Person) WHERE p.name_vec IS NOT NULL AND NOT EXISTS { MATCH (p)-[:LISTED_AS|UK_LISTED_AS]->() } "
        "REMOVE p.name_vec",
        "MATCH (p:Person) WHERE p.birth_ym IS NOT NULL REMOVE p.birth_ym",
    ]


def edge_census(database, label):
    lines = []
    for relationship in ("LISTED_AS", "UK_LISTED_AS"):
        rows = cypher(database, f"MATCH (p:Person)-[l:{relationship}]->() RETURN coalesce(l.match_strength, 'none') AS s, "
                      f"count(l) AS edges, count(DISTINCT p) AS persons ORDER BY s", read_only=True)
        lines += [f"{label} {relationship} person edges {r['s']}: edges {r['edges']}, persons {r['persons']}" for r in rows]
        total = cypher(database, f"MATCH (p:Person)-[l:{relationship}]->() RETURN count(l) AS e, count(DISTINCT p) AS p", read_only=True)[0]
        lines.append(f"{label} {relationship} person edges total: edges {total['e']}, persons {total['p']}")
    return lines


def compact(database):
    scratch = database.with_name(database.stem + ".compact.rl")
    if scratch.exists():
        scratch.unlink()
    subprocess.run([RELATE, "clone", str(database), str(scratch)], check=True)
    scratch.replace(database)


def run_steps(files, load_dir, write, fetch, schema, map_shards=map, on_labelled=None):
    for statement in load_statements(files, load_dir):
        write(statement)
    for statement in existing_edge_statements():
        write(statement)
    if on_labelled:
        on_labelled()
    for statement in drop_statements():
        write(statement)
    for statement in index_statements():
        schema(statement)
    candidate_files, candidate_rows = collect_candidates(fetch, files["stage"], map_shards)
    for statement in create_statements(candidate_files, load_dir):
        write(statement)
    drop_index, *removals = cleanup_statements()
    schema(drop_index)
    for statement in removals:
        write(statement)
    return candidate_rows


def apply(database, csv_dir, work, person_normalised, report_file=BUILD_COUNTS_FILE):
    from concurrent.futures import ThreadPoolExecutor
    database, csv_dir, work = Path(database), Path(csv_dir), Path(work)
    before = edge_census(database, "before")
    files = prepare_files(csv_dir, work, person_normalised)
    labelled = []
    with ThreadPoolExecutor(WORKERS) as pool:
        candidate_rows = run_steps(
            files, csv_dir,
            write=lambda statement: cypher(database, statement, load_dir=csv_dir),
            fetch=lambda shard: cypher(database, search_statement(shard), read_only=True),
            schema=lambda statement: cypher(database, statement),
            map_shards=pool.map,
            on_labelled=lambda: labelled.extend(edge_census(database, "labelled")))
    compact(database)
    lines = [f"{key}: {value}" for key, value in files["counts"].items()]
    lines.append(f"vector search rows returned (top {TOP_K}, birth month filter, score >= {MIN_SIMILARITY}, "
                 f"that is cosine >= {2 * MIN_SIMILARITY - 1:.1f}): {candidate_rows}")
    lines += before + labelled + edge_census(database, "after")
    lines.append(f"database bytes after compaction: {database.stat().st_size if database.is_file() else 'directory'}")
    if report_file:
        Path(report_file).write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    return lines


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--csv-dir", type=Path, required=True)
    parser.add_argument("--work", type=Path, default=ROOT / "data" / "work")
    parser.add_argument("--report", type=Path, default=BUILD_COUNTS_FILE)
    args = parser.parse_args()
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from build_graph import person_normalised
    apply(args.database, args.csv_dir, args.work, person_normalised, args.report)


if __name__ == "__main__":
    main()
