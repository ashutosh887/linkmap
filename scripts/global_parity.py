import argparse
import json
import os
import random
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from global_memo import GRAPH_STORE, run, screening, sha256
from export_web_data import run_rows

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data/work/global_parity"
SEED = 20261203
EXAMPLES = ["5299007PQV6X4DPL9Y20", "2549002AK79F82L58C28", "254900F23AOTVJF93825", "52990002BY85ORK97W78", "25490048BWQX1WZUAN47"]
ENTITIES_TSV = ROOT / "data/work/gleif/global/entities.tsv"
FIELDS = ("entity", "chain", "listings", "screen")


def canonical(rows):
    return sorted(json.dumps(row, sort_keys=True, ensure_ascii=False) for row in rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=100)
    parser.add_argument("--out", type=Path, default=ROOT / "results/global_parity.txt")
    args = parser.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    leis = sorted(row[0] for row in run_rows(GRAPH_STORE, "MATCH (e:Entity) RETURN e.lei"))
    listed = sorted(row[0] for row in run_rows(GRAPH_STORE, "MATCH (e:Entity)-[l:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->() WHERE l.strong RETURN DISTINCT e.lei"))
    rng = random.Random(SEED)
    sample = rng.sample(leis, args.count)
    listed_sample = rng.sample(listed, 20)
    in_graph = set(leis)
    with ENTITIES_TSV.open(encoding="utf-8") as handle:
        next(handle)
        everyone = [line[:20] for line in handle]
    OUTSIDE_SAMPLE = [lei for lei in rng.sample(everyone, 40) if lei not in in_graph][:10]
    chosen = list(dict.fromkeys(EXAMPLES + sample + listed_sample + OUTSIDE_SAMPLE))
    started = time.time()
    cli = {lei: screening(lei) if lei in in_graph else {"lei": lei, "found": bool(run(GRAPH_STORE, ["global_entity"], lei)["global_entity"])} for lei in chosen}
    cli_seconds = time.time() - started
    (WORK / "leis.json").write_text(json.dumps(chosen))
    env = dict(os.environ)
    subprocess.run(["node", str(ROOT / "web/scripts/global_parity.mjs"), str(WORK / "leis.json"), str(WORK / "browser.json")], check=True, env=env)
    browser = json.loads((WORK / "browser.json").read_text())
    by_lei = {row["lei"]: row for row in browser["results"]}
    mismatches = []
    for lei in chosen:
        expected, got = cli[lei], by_lei.get(lei, {})
        if got.get("failed"):
            mismatches.append((lei, "browser failed: " + got["failed"]))
            continue
        if bool(expected["found"]) != bool(got.get("found")):
            mismatches.append((lei, f"found cli {expected['found']} browser {got.get('found')}"))
            continue
        if not expected["found"]:
            continue
        for field in FIELDS:
            left = [expected[field]] if field == "entity" else expected[field]
            right = [got[field]] if field == "entity" else got[field]
            if canonical(left) != canonical(right):
                mismatches.append((lei, f"{field} differs"))
    mismatched = {lei for lei, _ in mismatches}

    def tally(group):
        return sum(1 for lei in group if lei not in mismatched)

    walls = sorted(row["wallMs"] for row in browser["results"] if "wallMs" in row)
    verdicts = {}
    for lei in chosen:
        if cli[lei]["found"]:
            for row in cli[lei]["screen"]:
                verdicts[(row["regime"], row["verdict"])] = verdicts.get((row["regime"], row["verdict"]), 0) + 1
    lines = ["Global memo parity: CLI (scripts/global_memo.py on the store) against the browser (WASM Relate on web/public/global shards)",
             f"store: {GRAPH_STORE.name} sha256 {sha256(GRAPH_STORE)}", "script: scripts/global_parity.py with web/scripts/global_parity.mjs",
             f"browser base: {browser['base']}", f"seed {SEED}; fields compared: entity, parent chain, listings in the chain, ruling (every column of queries/global_*.cypher)",
             f"random LEIs from the store: {tally(sample)}/{len(sample)} equal",
             f"random LEIs with a MATCH-strength listing: {tally(listed_sample)}/{len(listed_sample)} equal",
             f"page examples: {tally(EXAMPLES)}/{len(EXAMPLES)} equal",
             f"LEIs outside the screening graph (both sides report not found): {tally(OUTSIDE_SAMPLE)}/{len(OUTSIDE_SAMPLE)} equal",
             f"all: {tally(chosen)}/{len(chosen)} equal; mismatches: {len(mismatches)}",
             f"browser memo wall time ms: median {walls[len(walls) // 2] if walls else 0}, max {walls[-1] if walls else 0}; CLI seconds total {cli_seconds:.0f}",
             f"page errors: {len(browser['errors'])}",
             "rendered ruling on the five example pages (data-verdict on /entity/:lei): " + "; ".join(f"{row['lei']} " + ",".join(f"{r}={v}" for r, v in row["verdicts"]) for row in browser["ui"]),
             "verdicts in the compared set: " + ", ".join(f"{regime} {verdict} {count}" for (regime, verdict), count in sorted(verdicts.items()))]
    lines += [f"    MISMATCH {lei}: {reason}" for lei, reason in mismatches]
    args.out.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
