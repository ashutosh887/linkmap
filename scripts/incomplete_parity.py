import argparse
import json
import random
import subprocess
import sys
import tempfile
from multiprocessing import Pool
from pathlib import Path

import relate
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from incomplete_counts import classify
from memo import build_memo

ROOT = Path(__file__).resolve().parent.parent
FULL = ROOT / "linkmap.rl"
DRIVER = ROOT / "web" / "scripts" / "closure_run.mjs"
OUT = ROOT / "results" / "incomplete_parity.txt"
SEED = 887
FIXED = ["09350588", "00000182", "01126618", "02873779", "07387595", "16268871", "01544410", "08539171"]
FROM_BRANCH = 60
FROM_BEYOND = 40
FROM_UNKNOWN = 40
FROM_CONTROL_ONLY = 30
FROM_NO_RECORD = 30
FROM_LISTED = 30
FROM_ALL = 100
WORKERS = 4
COMPARED = ("branches", "root_gap", "root_flag_types")
LISTED_COMPANIES = (
    "MATCH (n:Company)-[l:LISTED_AS]->(:Sanctioned) "
    "WHERE (coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)) "
    "RETURN DISTINCT n.number AS number"
)


def rounded(value):
    return round(value, 6)


def cli_view(number):
    memo = build_memo(FULL, number, 4)
    incomplete = memo["incomplete"]
    branches = [[row["owner_id"], row["owner_name"], row["external"], row["beyond_cap"], row["flag_types"], row["controlled"], row["chains"], row["hops"]]
                for row in incomplete["branches"]]
    away = [[row["party_id"], row["party_kind"], rounded(row["lo_pct"]), row["what_if_rank"]] for row in memo["one_designation_away"]]
    return {"branches": branches, "root_gap": incomplete["root_gap"], "root_flag_types": incomplete["root_flag_types"], "one_away": away}


def web_view(item):
    incomplete = item["incomplete"]
    branches = [[row["ownerId"], row["ownerName"], row["external"], row["beyondCap"], row["flagTypes"], row["controlled"], row["chains"], row["hops"]]
                for row in incomplete["branches"]]
    away = [[row["party_id"], row["party_kind"], rounded(row["lo_pct"]), row["what_if_rank"]] for row in item["oneAway"]]
    return {"branches": branches, "root_gap": incomplete["rootGap"], "root_flag_types": incomplete["rootFlagTypes"], "one_away": away}


def listed_company_numbers():
    connection = relate.connect(str(FULL), read_only=True)
    rows = sorted(row["number"] for row in connection.execute(LISTED_COMPANIES))
    connection.close()
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--remote", required=True)
    parser.add_argument("--reuse", action="store_true", help="reuse the CLI memos cached in the temp directory")
    args = parser.parse_args()
    found = classify()
    companies = found["companies"]
    by_number = {values[0]: node for node, values in companies.items()}
    number_of = lambda nodes: sorted(companies[node][0] for node in nodes)
    branch_numbers = number_of(node for node in companies if found["branch"][node] and node not in found["beyond"])
    beyond_numbers = number_of(found["beyond"])
    gap_numbers = {kind: number_of(node for node, value in found["gap"].items() if value == kind) for kind in ("owner_unknown_statement", "control_only", "no_record")}
    all_numbers = sorted(by_number)
    listed_numbers = listed_company_numbers()
    rng = random.Random(SEED)
    chosen = list(FIXED)
    for pool, size in ((branch_numbers, FROM_BRANCH), (beyond_numbers, FROM_BEYOND), (gap_numbers["owner_unknown_statement"], FROM_UNKNOWN),
                       (gap_numbers["control_only"], FROM_CONTROL_ONLY), (gap_numbers["no_record"], FROM_NO_RECORD),
                       (listed_numbers, FROM_LISTED), (all_numbers, FROM_ALL)):
        chosen += rng.sample(pool, min(size, len(pool)))
    chosen = list(dict.fromkeys(chosen))
    listed = set(listed_numbers) & set(chosen)
    cache = Path(tempfile.gettempdir()) / f"incomplete_parity_cli_v3_{SEED}.json"
    if args.reuse and cache.exists():
        expected = json.loads(cache.read_text())
    else:
        with Pool(WORKERS) as pool:
            expected = pool.map(cli_view, chosen)
        cache.write_text(json.dumps(expected))
    with tempfile.TemporaryDirectory() as scratch:
        source = Path(scratch) / "numbers.txt"
        target = Path(scratch) / "out.json"
        source.write_text("\n".join(chosen) + "\n")
        subprocess.run(["node", str(DRIVER), str(source), str(target), args.remote], check=True, cwd=ROOT)
        run = json.loads(target.read_text())
    same = 0
    away_same = 0
    counts_agree = 0
    mismatches = []
    for number, want, item in zip(chosen, expected, run["results"]):
        node = by_number[number]
        flagged = bool(want["branches"]) or bool(want["root_gap"])
        predicted = bool(found["branch"][node]) or node in found["gap"]
        counts_agree += flagged == predicted
        got = web_view(item) if item.get("found") else None
        if got and {key: got[key] for key in COMPARED} == {key: want[key] for key in COMPARED}:
            same += 1
        else:
            mismatches.append(number)
        away_same += bool(got) and got["one_away"] == want["one_away"]
    lines = [
        f"sample (seed {SEED}): {len(FIXED)} fixed examples, {FROM_BRANCH} with a branch within 6 hops, {FROM_BEYOND} with a chain past the 6-hop limit, {FROM_UNKNOWN} owner-unknown statements, {FROM_CONTROL_ONLY} control-only roots, {FROM_NO_RECORD} no-record roots, {FROM_LISTED} directly listed companies, {FROM_ALL} from all companies: {len(chosen)} companies",
        f"of the sample, INCOMPLETE in the CLI memo: {sum(1 for want in expected if want['branches'] or want['root_gap'])}",
        "compared: scripts/memo.py on linkmap.rl against the page engine (closure shard, WASM store, same statements), per branch: owner id, name, external, beyond the limit, register statements, control record, chains, nearest hops, plus the root gap kind and its statements",
        f"base: {run['base']}",
        f"page errors: {len(run['errors'])}",
        f"pages that did not return a memo: {sum(1 for item in run['results'] if not item.get('found'))}",
        f"INCOMPLETE label, CLI and web identical: {same}/{len(chosen)}",
        f"of the sample, with a One designation away section in the CLI memo: {sum(1 for want in expected if want['one_away'])}",
        f"of the sample, directly listed companies with no section in the CLI memo: {sum(1 for number in listed if not expected[chosen.index(number)]['one_away'])}/{len(listed)}",
        f"One designation away (party id, kind, lower bound, /what-if rank), CLI and web identical: {away_same}/{len(chosen)}",
        f"counting script (scripts/incomplete_counts.py) agrees with the CLI memo on whether the company is INCOMPLETE: {counts_agree}/{len(chosen)}",
    ]
    if mismatches:
        lines.append(f"mismatches: {mismatches}")
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
