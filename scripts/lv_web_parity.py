import json
import random
import subprocess
import sys
import tempfile
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
import web_api_parity as parity
import sanctions_verdicts as sv

ROOT = parity.ROOT
STORE = ROOT / "data/work/linkmap-lv.rl"
VERDICTS = ROOT / "results/lv_four_regime_verdicts.tsv"
OUT = ROOT / "results/lv_web_parity.txt"
DRIVER = ROOT / "web/scripts/lv_run.mjs"
SAMPLE = 50
SEED = 20261204


def main():
    parity.FULL = STORE
    numbers = [row["number"] for row in sv.run(STORE, "MATCH (c:Company {jurisdiction: 'LV'}) RETURN c.number AS number ORDER BY number")]
    owned = [row["number"] for row in sv.run(STORE, "MATCH (:Person)-[:OWNS]->(c:Company {jurisdiction: 'LV'}) RETURN DISTINCT c.number AS number ORDER BY number")]
    chosen = random.Random(SEED).sample(numbers, SAMPLE)
    screened = []
    if VERDICTS.exists():
        screened = [line.split("\t")[0] for line in VERDICTS.read_text().splitlines()[1:] if line.strip()]
    wanted = chosen + [number for number in screened if number not in chosen]
    with tempfile.TemporaryDirectory() as scratch:
        source, target = Path(scratch) / "numbers.txt", Path(scratch) / "out.json"
        source.write_text("\n".join(wanted) + "\n")
        subprocess.run(["node", str(DRIVER), str(source), str(target)], check=True, cwd=ROOT)
        run = json.loads(target.read_text())
    mismatches = [number for number, got in zip(wanted, run["results"])
                  if not (got.get("found") and parity.order_free(parity.page_signature(got)) == parity.order_free(parity.cli_signature(number)))]
    random_equal = sum(1 for number in chosen if number not in mismatches)
    screened_equal = sum(1 for number in screened if number not in mismatches)
    with_owners = sum(1 for item, number in zip(run["results"], wanted) if number in chosen and item.get("found") and item["owners"])
    lines = [
        "Latvia browser vs CLI parity: closure shard fetched from web/public/lv, imported into the WASM store, the memo statements run in Chromium, compared with the same statements through the relate CLI on data/work/linkmap-lv.rl",
        "script: scripts/lv_web_parity.py with web/scripts/lv_run.mjs; comparison code reused from scripts/web_api_parity.py (blocker and path order ignored)",
        f"companies in linkmap-lv.rl with jurisdiction LV: {len(numbers)}; with a shareholder: {len(owned)}",
        f"memos identical, random sample (seed {SEED}, from all Latvian companies): {random_equal}/{len(chosen)}, of which {with_owners} have owners",
        f"memos identical, companies with a verdict under some regime (results/lv_four_regime_verdicts.tsv): {screened_equal}/{len(screened)}",
        f"page errors: {len(run['errors'])}",
        f"name search 'sahin' in the page: {len(run['hits'])} hits, first: {run['hits'][0] if run['hits'] else None}",
        f"memo page /lv/40103836713 renders the OFAC card: {'Reached' in run['ofacText']}",
    ]
    if mismatches:
        lines.append(f"mismatches: {mismatches}")
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
