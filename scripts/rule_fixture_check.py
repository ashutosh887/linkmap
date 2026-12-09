import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import ownership_rules
import sanctions_verdicts as sv
import write_regime_queries

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
FIXTURE = ROOT / "tests" / "ofac_faq401_fixture" / "cases.json"
STORE = ROOT / "data" / "work" / "rule_fixture.rl"
OUTPUT = ROOT / "results" / "ofac_faq401_check.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
LISTINGS = {"ofac": ("LISTED_AS", "Sanctioned"), "uk": ("UK_LISTED_AS", "UKDesignated"), "eu": ("EU_LISTED_AS", "EUDesignated")}
SINGLE = {"ofac": "ofac_50", "uk": "uk_owned_or_controlled", "eu": "eu_owned_or_controlled"}
STORE_WIDE = {"ofac": "ofac_50_blockers_all", "uk": "uk_owned_or_controlled_all", "eu": "eu_owned_or_controlled_all"}
PRODUCT_RULE_REVISION = "c2f1f9f"
CONTROL_FIELDS = {"appoints": {"appoints": 1}, "influence": {"influence": 1}, "voting": {"voting_lo": 75, "voting_hi": 100}}


def relate(database, statement, parameters=None, write=False):
    command = [RELATE, "--database", str(database), "--mode", "jsonl", "--timeout", "600000"]
    if not write:
        command.append("--read-only")
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"relate exit {result.returncode}: {result.stderr.strip()[:400]}")
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def node_id(case, name):
    return f"{case['id']}:{name}"


def graph_rows(case):
    persons = [{"fid": node_id(case, name), "name": name, "key": node_id(case, name)} for name in case["persons"]]
    companies = [{"fid": node_id(case, name), "name": name, "number": node_id(case, name)} for name in case["companies"]]
    owns = [{"owner": node_id(case, a), "owned": node_id(case, b), "shares_lo": lo, "shares_hi": hi} for a, b, lo, hi in case["owns"]]
    controls = [dict({"owner": node_id(case, a), "owned": node_id(case, b)}, **CONTROL_FIELDS[kind]) for a, b, kind in case["controls"]]
    listed = [{"fid": node_id(case, name), "name": f"listed {name} {case['id']}"} for name in case["listed"]]
    return persons, companies, owns, controls, listed


def build_store(cases, store):
    store.parent.mkdir(parents=True, exist_ok=True)
    if store.exists():
        shutil.rmtree(store) if store.is_dir() else store.unlink()
    persons, companies, owns, controls, listed = [], [], [], [], []
    for case in cases:
        rows = graph_rows(case)
        for bucket, part in zip((persons, companies, owns, controls, listed), rows):
            bucket.extend(part)
    relate(store, "UNWIND $rows AS row CREATE (:Person {fid: row.fid, name: row.name, key: row.key})", {"rows": persons}, write=True)
    relate(store, "UNWIND $rows AS row CREATE (:Company {fid: row.fid, name: row.name, number: row.number})", {"rows": companies}, write=True)
    relate(store, "UNWIND $rows AS row MATCH (a {fid: row.owner}), (b {fid: row.owned}) "
                  "CREATE (a)-[:OWNS {shares_lo: row.shares_lo, shares_hi: row.shares_hi}]->(b)", {"rows": owns}, write=True)
    relate(store, "UNWIND $rows AS row MATCH (a {fid: row.owner}), (b {fid: row.owned}) "
                  "CREATE (a)-[:CONTROLS {appoints: row.appoints, influence: row.influence, voting_lo: row.voting_lo, voting_hi: row.voting_hi}]->(b)",
           {"rows": controls}, write=True)
    for relationship, label in LISTINGS.values():
        relate(store, f"UNWIND $rows AS row MATCH (a {{fid: row.fid}}) CREATE (a)-[:{relationship} {{exact_id: true, candidates: 1, "
                      f"alias_only: false, normalised_name: row.name}}]->(:{label} {{name: row.name}})", {"rows": listed}, write=True)


def python_edges(case):
    _, _, owns, controls, _ = graph_rows(case)
    edges = [dict(edge, kind="OWNS") for edge in owns]
    edges += [dict(edge, kind="CONTROLS", shares_lo=None, shares_hi=None) for edge in controls]
    return edges


def python_verdicts(case):
    edges = python_edges(case)
    seeds = {node_id(case, name) for name in case["listed"]}
    rules = {"ofac": ownership_rules.ofac(edges, seeds), "uk": ownership_rules.uk(edges, seeds), "eu": ownership_rules.eu(edges, seeds)}
    return {regime: {name: result.get(node_id(case, name), {}).get("verdict", "none") for name in case["companies"]}
            for regime, result in rules.items()}


def view_verdict(regime, row):
    if regime == "ofac":
        view = sv.ofac_view(row)
        return "none" if view is None else "blocked" if view["verdict"] == "blocked" else "possible"
    view = sv.uk_view(row) if regime == "uk" else sv.regime_view(row)
    return "none" if view is None else "owned or controlled" if view["verdict"] == "owned or controlled" else "possible"


def cypher_single(store, case, statements):
    verdicts = {}
    for regime, name in SINGLE.items():
        verdicts[regime] = {}
        for company in case["companies"]:
            rows = relate(store, statements[name], {"number": node_id(case, company)})
            verdicts[regime][company] = view_verdict(regime, rows[0] if rows else None)
    return verdicts


def cypher_store_wide(store, statements):
    return {regime: {row["number"]: row for row in relate(store, statements[name])} for regime, name in STORE_WIDE.items()}


def store_wide_verdicts(case, wide):
    return {regime: {company: view_verdict(regime, rows.get(node_id(case, company))) for company in case["companies"]}
            for regime, rows in wide.items()}


def previous_statements(revision):
    statements = {}
    for name in SINGLE.values():
        result = subprocess.run(["git", "show", f"{revision}:queries/{name}.cypher"], cwd=ROOT, capture_output=True, text=True)
        if result.returncode == 0:
            statements[name] = result.stdout
    return statements


def compare(expected, got):
    return [(regime, company, want, got[regime][company]) for regime, wants in expected.items()
            for company, want in wants.items() if got[regime][company] != want]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--previous", default=PRODUCT_RULE_REVISION)
    parser.add_argument("--fixture", type=Path, default=FIXTURE)
    parser.add_argument("--store", type=Path, default=STORE)
    args = parser.parse_args()
    fixture = json.loads(args.fixture.read_text())
    cases = fixture["cases"]
    build_store(cases, args.store)
    statements = write_regime_queries.statements()
    on_disk = {name: (ROOT / "queries" / f"{name}.cypher").read_text() for name in statements}
    stale = sorted(name for name in statements if on_disk[name] != statements[name])
    wide = cypher_store_wide(args.store, statements)
    old = previous_statements(args.previous) if args.previous else {}
    lines = [f"rule fixture: {args.fixture.resolve().relative_to(ROOT)}, hand-made ownership trees with the outcome each source gives",
             *([f"written by: {fixture['written_by']}, {fixture.get('written_on', '')}"] if "written_by" in fixture else []),
             *[f"source {key}: {url}" for key, url in fixture["sources"].items()],
             "paths checked: scripts/ownership_rules.py (plain Python fixpoint, no Cypher); queries/ofac_50.cypher, "
             "queries/uk_owned_or_controlled.cypher, queries/eu_owned_or_controlled.cypher per company; their store-wide forms "
             "(ofac_50_blockers_all, uk_owned_or_controlled_all, eu_owned_or_controlled_all); each Cypher row read through scripts/sanctions_verdicts.py views",
             f"queries on disk match scripts/write_regime_queries.py: {'yes' if not stale else 'no, stale: ' + ', '.join(stale)}",
             f"previous cypher: the same three statements at commit {args.previous}, the chain-product convention",
             f"cases: {len(cases)}; expected verdicts: {sum(len(v) for case in cases for v in case['expected'].values())}"]
    totals = {"python": 0, "cypher": 0, "cypher store-wide": 0, "previous cypher": 0}
    for case in cases:
        results = {"python": python_verdicts(case), "cypher": cypher_single(args.store, case, statements),
                   "cypher store-wide": store_wide_verdicts(case, wide)}
        if old:
            previous = cypher_single(args.store, case, {**statements, **old})
            results["previous cypher"] = previous
        lines.append(f"\ncase {case['id']}: {case['source']}")
        for regime, wants in case["expected"].items():
            lines.append(f"  expected {regime}: " + ", ".join(f"{company} {verdict}" for company, verdict in wants.items()))
        for path, got in results.items():
            misses = compare(case["expected"], got)
            totals[path] += len(misses)
            lines.append(f"  {path}: " + ("all match" if not misses else "; ".join(
                f"{regime} {company} expected {want}, got {seen}" for regime, company, want, seen in misses)))
    lines.append("")
    for path, misses in totals.items():
        if path == "previous cypher" and not old:
            continue
        lines.append(f"{path} disagreements with the sources: {misses}")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    if stale or totals["python"] or totals["cypher"] or totals["cypher store-wide"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
