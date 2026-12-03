import json
import os
import random
import subprocess
import sys
import tempfile
from multiprocessing import Pool
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import web_api_parity as parity
import sanctions_verdicts as sv

ROOT = parity.ROOT
DRIVER = ROOT / "scripts/crossborder_web_run.mjs"
SAMPLE = 50
SEED = 20261204


def use_store(store):
    parity.FULL = store


def cli(number):
    if parity.FULL.name == "linkmap.rl":
        raise RuntimeError("refusing to run country parity against the UK store")
    return parity.cli_signature(number)


def main(code, iso2, label, query, memo_number):
    store = ROOT / f"data/work/linkmap-{code}.rl"
    data = ROOT / f"data/work/web_{code}"
    dist = ROOT / f"data/work/dist_{code}_parity"
    verdicts = ROOT / f"results/{code}_four_regime_verdicts.tsv"
    out = ROOT / f"results/{code}_web_parity.txt"
    parity.FULL = store
    subprocess.run(["rsync", "-a", "--delete", "--exclude", "shards", "--exclude", "names", "--exclude", "global", "--exclude", "lv", "--exclude", "ee", "--exclude", "sk",
                    "--exclude", "linkmap-web.*", f"{ROOT / 'web/dist'}/", f"{dist}/"], check=True)
    numbers = [row["number"] for row in sv.run(store, "MATCH (c:Company {jurisdiction: $j}) RETURN c.number AS number ORDER BY number", {"j": iso2})]
    owned = {row["number"] for row in sv.run(store, "MATCH ()-[:OWNS]->(c:Company {jurisdiction: $j}) RETURN DISTINCT c.number AS number", {"j": iso2})}
    chosen = random.Random(SEED).sample(numbers, SAMPLE)
    screened = [line.split("\t")[0] for line in verdicts.read_text().splitlines()[1:] if line.strip()] if verdicts.exists() else []
    wanted = chosen + [number for number in screened if number not in chosen]
    with tempfile.TemporaryDirectory() as scratch:
        source, target = Path(scratch) / "numbers.txt", Path(scratch) / "out.json"
        source.write_text("\n".join(wanted) + "\n")
        subprocess.run(["node", str(DRIVER), str(dist), str(data), str(source), str(target), query, memo_number, code], check=True, cwd=ROOT)
        run = json.loads(target.read_text())
    with Pool(4, initializer=use_store, initargs=(store,)) as pool:
        expected = dict(zip(wanted, pool.map(cli, wanted)))
    mismatches = [number for number, got in zip(wanted, run["results"])
                  if not (got.get("found") and "error" not in expected[number]
                          and parity.order_free(parity.page_signature(got)) == parity.order_free(expected[number]))]
    random_equal = sum(1 for number in chosen if number not in mismatches)
    screened_equal = sum(1 for number in screened if number not in mismatches)
    with_owners = sum(1 for number in chosen if number in owned)
    with_ruling = sum(1 for number in wanted if any(expected[number].get(key) for key in ("ofac", "uk", "eu")))
    lines = [
        f"command: python3 scripts/{code}_web_parity.py",
        f"{label} browser vs CLI parity: the closure shard is served from data/work/web_{code} at the /{code}/shards and /{code}/names paths of the built site (web/dist copied to data/work/dist_{code}_parity),",
        f"imported into the WASM store by the /{code} page (web/src/country/CountryPage.tsx, window.__linkmap.{code}MemoFor), the memo statements run in Chromium, and the result compared with the same statements through the relate CLI on the full store",
        "comparison code: scripts/web_api_parity.py (owners with lo, hi, 25% verdict, chain count and witness k; OFAC, UK and EU rows; declared parents; flags; control paths; loops; blocker and path order ignored)",
        f"store: data/work/linkmap-{code}.rl; companies with jurisdiction {iso2}: {len(numbers)}; with a shareholder: {len(owned)}",
        f"memos identical, random sample (seed {SEED}, from all {label} companies): {random_equal}/{len(chosen)}, of which {with_owners} have shareholders",
        f"memos identical, companies with a verdict under some regime (results/{code}_four_regime_verdicts.tsv): {screened_equal}/{len(screened)}",
        f"companies in the checked set whose CLI memo has an OFAC, UK or EU row: {with_ruling}",
        f"page errors: {len(run['errors'])} {run['errors'][:3]}",
        f"name search {query!r} in the page: {len(run['hits'])} hits, first: {run['hits'][0] if run['hits'] else None}",
        f"memo page /{code}/{memo_number} renders: {bool(run['memoText'])}",
    ]
    if mismatches:
        lines.append(f"mismatches: {mismatches}")
    out.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
