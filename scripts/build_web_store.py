import argparse
import csv
import json
import os
import random
import shutil
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_web_data import export, run_rows

ROOT = Path(__file__).resolve().parent.parent
FULL_STORE = ROOT / "linkmap.rl"
WEB_CSV_DIR = ROOT / "data" / "work" / "web_csv"
WEB_PUBLIC = ROOT / "web" / "public"
DATABASE = WEB_PUBLIC / "linkmap-web.rl"
DATA_FILE = WEB_PUBLIC / "linkmap-web.json.gz"
FROZEN_SET = ROOT / "evals" / "frozen_set.csv"
EXAMPLES = ROOT / "web" / "src" / "data" / "examples.json"
INDEX_FILE = ROOT / "scripts" / "create_indexes.cypher"
COUNTS_FILE = ROOT / "results" / "web_store_counts.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
SEED = 887
LISTED_DOWN_HOPS = 6

OWN_COLUMNS = "r.shares_lo, r.shares_hi, r.voting_lo, r.voting_hi, r.appoints, r.influence, r.notified_on"
LISTED_COLUMNS = "r.method, r.normalised_name, r.confidence, r.candidates, r.alias_only, r.exact_id"
OWN_HEADER = [":START_ID(Entity)", ":END_ID(Entity)", "shares_lo:int", "shares_hi:int", "voting_lo:int", "voting_hi:int",
              "appoints:int", "influence:int", "notified_on"]
LISTED_HEADER = [":START_ID(Entity)", ":END_ID(Entity)", "method", "normalised_name", "confidence", "candidates:int",
                 "alias_only:boolean", "exact_id:boolean"]


def full(statement):
    return run_rows(FULL_STORE, statement)


def closure(start, neighbours, hops):
    seen = set(start)
    frontier = set(start)
    step = 0
    while frontier and (hops is None or step < hops):
        following = set()
        for node in frontier:
            for other in neighbours.get(node, ()):
                if other not in seen:
                    following.add(other)
        seen |= following
        frontier = following
        step += 1
    return seen


def cell(value):
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    return value


def write_csv(name, header, rows):
    with open(WEB_CSV_DIR / name, "w", newline="") as sink:
        writer = csv.writer(sink)
        writer.writerow(header)
        for row in rows:
            writer.writerow([cell(value) for value in row])


def example_ids():
    return {"C" + entry["number"] for entry in json.loads(EXAMPLES.read_text())}


def frozen_ids():
    with open(FROZEN_SET, newline="") as handle:
        return {"C" + row["company_number"] for row in csv.DictReader(handle)}


def select(fill_edges):
    owns = full(f"MATCH (a)-[r:OWNS]->(b:Company) RETURN a.id, b.id, {OWN_COLUMNS}")
    controls = full(f"MATCH (a)-[r:CONTROLS]->(b:Company) RETURN a.id, b.id, {OWN_COLUMNS}")
    listed = full(f"MATCH (a)-[r:LISTED_AS]->(s:Sanctioned) RETURN a.id, s.id, {LISTED_COLUMNS}")
    uk_listed = full(f"MATCH (a)-[r:UK_LISTED_AS]->(u:UKDesignated) RETURN a.id, u.id, {LISTED_COLUMNS}")
    has_flag = full("MATCH (c:Company)-[h:HAS_FLAG]->(f:Flag) RETURN c.id, f.id, h.since, h.until")
    down = defaultdict(list)
    up = defaultdict(list)
    for row in owns:
        down[row[0]].append(row[1])
        up[row[1]].append(row[0])
    listed_ids = {row[0] for row in listed} | {row[0] for row in uk_listed}
    flagged_ids = {row[0] for row in has_flag}
    frozen = frozen_ids()
    examples = example_ids()
    controlled_by_listed = {row[1] for row in controls if row[0] in listed_ids}
    seeds = closure(listed_ids, down, LISTED_DOWN_HOPS) | controlled_by_listed | frozen | examples | flagged_ids
    selected = closure(seeds, up, None)
    stages = {"seeds_with_all_owners": len(selected)}
    candidates = sorted(node for node in up if node.startswith("C") and node not in selected)
    random.Random(SEED).shuffle(candidates)
    added_edges = 0
    for node in candidates:
        if added_edges >= fill_edges:
            break
        if node in selected:
            continue
        grown = closure({node}, up, None) - selected
        selected |= grown
        added_edges += sum(len(up[member]) for member in grown)
    stages["after_fill"] = len(selected)
    facts = {"frozen_requested": len(frozen), "listed_parties": len(listed_ids), "flagged_companies": len(flagged_ids),
             "examples": len(examples)}
    return owns, controls, listed, uk_listed, has_flag, selected, stages, facts


def write_filtered(owns, controls, listed, uk_listed, has_flag, selected):
    WEB_CSV_DIR.mkdir(parents=True, exist_ok=True)
    for stale in WEB_CSV_DIR.glob("*.csv"):
        stale.unlink()
    keep_owns = [row for row in owns if row[0] in selected and row[1] in selected]
    keep_controls = [row for row in controls if row[1] in selected]
    nodes = selected | {row[0] for row in keep_controls}
    keep_listed = [row for row in listed if row[0] in nodes]
    keep_uk = [row for row in uk_listed if row[0] in nodes]
    keep_flags = [row for row in has_flag if row[0] in nodes]
    write_csv("owns.csv", OWN_HEADER, keep_owns)
    write_csv("controls.csv", OWN_HEADER, keep_controls)
    write_csv("listed_as.csv", LISTED_HEADER, keep_listed)
    write_csv("uk_listed_as.csv", LISTED_HEADER, keep_uk)
    write_csv("has_flag.csv", [":START_ID(Entity)", ":END_ID(Entity)", "since", "until"], keep_flags)
    write_csv("companies.csv", ["id:ID(Entity)", "number:string", "name", "external:boolean", "status"],
              [row for row in full("MATCH (c:Company) RETURN c.id, c.number, c.name, c.external, c.status") if row[0] in nodes])
    write_csv("persons.csv", ["id:ID(Entity)", "key", "name", "birth_year:int", "birth_month:int"],
              [row for row in full("MATCH (p:Person) RETURN p.id, p.key, p.name, p.birth_year, p.birth_month") if row[0] in nodes])
    sanctioned_ids = {row[1] for row in keep_listed}
    write_csv("sanctioned.csv", ["id:ID(Entity)", "sdn_id:string", "name", "type", "programs"],
              [row for row in full("MATCH (s:Sanctioned) RETURN s.id, s.sdn_id, s.name, s.type, s.programs") if row[0] in sanctioned_ids])
    uk_ids = {row[1] for row in keep_uk}
    write_csv("ukdesignated.csv", ["id:ID(Entity)", "uk_id", "name", "type", "regime", "designation_source", "sanctions_imposed"],
              [row for row in full("MATCH (u:UKDesignated) RETURN u.id, u.uk_id, u.name, u.type, u.regime, u.designation_source, u.sanctions_imposed")
               if row[0] in uk_ids])
    write_csv("flags.csv", ["id:ID(Entity)", "type", "category", "description"],
              full("MATCH (f:Flag) RETURN f.id, f.type, f.category, f.description"))


def rows_in(name):
    with open(WEB_CSV_DIR / name) as handle:
        return sum(1 for _ in handle) - 1


def relate_import():
    if DATABASE.exists():
        shutil.rmtree(DATABASE) if DATABASE.is_dir() else DATABASE.unlink()
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    command = [RELATE, "import", "--database", str(DATABASE)]
    for label, name in (("Company", "companies"), ("Person", "persons"), ("Sanctioned", "sanctioned"),
                        ("UKDesignated", "ukdesignated"), ("Flag", "flags")):
        command += ["--nodes", f"{label}={WEB_CSV_DIR / (name + '.csv')}"]
    for kind, name in (("OWNS", "owns"), ("CONTROLS", "controls"), ("LISTED_AS", "listed_as"),
                       ("UK_LISTED_AS", "uk_listed_as"), ("HAS_FLAG", "has_flag")):
        if rows_in(name + ".csv") > 0:
            command += ["--relationships", f"{kind}={WEB_CSV_DIR / (name + '.csv')}"]
    subprocess.run(command, check=True)
    statements = ["CREATE INDEX FOR (c:Company) ON (c.number)",
                  "CREATE INDEX FOR (p:Person) ON (p.key)",
                  "CREATE INDEX FOR (s:Sanctioned) ON (s.sdn_id)",
                  INDEX_FILE.read_text().strip()]
    for statement in statements:
        subprocess.run([RELATE, "--database", str(DATABASE), statement], check=True)


def query(statement):
    return run_rows(DATABASE, statement)


def report(stages, facts, fill_edges):
    lines = [
        f"seed: {SEED}",
        f"fill_edges_target: {fill_edges}",
        f"frozen_set_companies_requested: {facts['frozen_requested']}",
        f"listed_parties_in_full_store (OFAC and UK, Company and Person): {facts['listed_parties']}",
        f"flagged_companies_in_full_store: {facts['flagged_companies']}",
        f"example_companies_forced_in: {facts['examples']}",
        f"listed_descendant_hops: {LISTED_DOWN_HOPS}",
        "owner_closure: every owner of every selected company, at any depth",
    ]
    lines += [f"selected_nodes {key}: {value}" for key, value in stages.items()]
    for label, count in query("MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label"):
        lines.append(f"nodes {label}: {count}")
    for kind, count in query("MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS n ORDER BY type"):
        lines.append(f"relationships {kind}: {count}")
    lines.append(f"companies_with_a_flag: {query('MATCH (c:Company)-[:HAS_FLAG]->() RETURN count(DISTINCT c)')[0][0]}")
    lines.append(f"companies_exact_id_listed (OFAC): {query('MATCH (c:Company)-[l:LISTED_AS]->() WHERE l.exact_id RETURN count(DISTINCT c)')[0][0]}")
    lines.append(f"companies_uk_designated_match: {query('MATCH (c:Company)-[:UK_LISTED_AS]->() RETURN count(DISTINCT c)')[0][0]}")
    lines.append(f"frozen_set_companies_present: {len(frozen_present())}")
    lines.append(f"linkmap-web.rl bytes: {DATABASE.stat().st_size}")
    lines.append(f"linkmap-web.json.gz bytes: {DATA_FILE.stat().st_size}")
    text = "\n".join(lines) + "\n"
    COUNTS_FILE.parent.mkdir(exist_ok=True)
    COUNTS_FILE.write_text(text)
    print(text, end="")


def frozen_present():
    with open(FROZEN_SET, newline="") as handle:
        wanted = {row["company_number"] for row in csv.DictReader(handle)}
    return wanted & {row[0] for row in query("MATCH (c:Company) RETURN c.number")}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fill-edges", type=int, default=0)
    args = parser.parse_args()
    owns, controls, listed, uk_listed, has_flag, selected, stages, facts = select(args.fill_edges)
    write_filtered(owns, controls, listed, uk_listed, has_flag, selected)
    relate_import()
    export(DATABASE, DATA_FILE)
    report(stages, facts, args.fill_edges)


if __name__ == "__main__":
    main()
