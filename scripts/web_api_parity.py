import argparse
import csv
import json
import random
import statistics
import subprocess
import sys
import tempfile
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from memo import LOOPS_QUERY, QUERY_DIR, RELATE, edge_count, load_query, run_statements

ROOT = Path(__file__).resolve().parent.parent
FULL = ROOT / "linkmap.rl"
DRIVER = ROOT / "web" / "scripts" / "closure_run.mjs"
VERDICTS = ROOT / "results" / "four_regime_verdicts.tsv"
RINGS = ROOT / "results" / "ownership_rings.tsv"
SEED = 887
SAMPLE = 200
WORKERS = 4
ROUND = 6


def all_numbers():
    result = subprocess.run(
        [str(RELATE), "--database", str(FULL), "--read-only", "--mode", "jsonl",
         "MATCH (c:Company) RETURN c.number AS number"],
        check=True, capture_output=True, text=True)
    return sorted(json.loads(line)["number"] for line in result.stdout.splitlines() if line.strip())


def screened_numbers(present):
    with open(VERDICTS, newline="") as handle:
        wanted = [row["number"] for row in csv.DictReader(handle, delimiter="\t")]
    return [number for number in wanted if number in present]


def loop_numbers(present):
    with open(RINGS, newline="") as handle:
        members = {number for row in csv.DictReader(handle, delimiter="\t") for number in row["numbers"].split(";")}
    return sorted(members & present)


def normalise(value):
    if isinstance(value, float):
        return round(value, ROUND)
    if isinstance(value, dict):
        return {key: normalise(item) for key, item in sorted(value.items())}
    if isinstance(value, list):
        return [normalise(item) for item in value]
    return value


SCREENING_NAMES = ["psc_flags", "ofac_50", "uk_owned_or_controlled", "eu_owned_or_controlled", "declared_parents"]
OWNER_NAMES = ["effective_ownership", "threshold_25", "ownership_chains", "control_paths", "witness"]


def order_free(signature):
    result = dict(signature)
    for key in ("ofac", "uk", "eu"):
        row = result.get(key)
        if row:
            blockers = [dict(blocker, paths=sorted(blocker["paths"], key=json.dumps)) for blocker in row["blockers"]]
            result[key] = dict(row, blockers=sorted(blockers, key=lambda blocker: (blocker["name"] or "", json.dumps(blocker, sort_keys=True))))
    return result


def cli_signature(number):
    total, _ = edge_count(FULL)
    statements = [load_query(name, 4) for name in OWNER_NAMES] + [(QUERY_DIR / f"{name}.cypher").read_text().strip() for name in SCREENING_NAMES] + [LOOPS_QUERY.read_text().strip()]
    try:
        envelopes = run_statements(FULL, statements, number, total)
    except RuntimeError as error:
        return {"error": str(error)[:300]}
    rows = dict(zip(OWNER_NAMES + SCREENING_NAMES + ["ownership_loops"], (envelope["rows"] for envelope in envelopes)))
    verdicts = {row["owner_id"]: row["verdict"] for row in rows["threshold_25"]}
    witnesses = {row["owner_id"]: row["k"] for row in rows["witness"]}
    chains = {}
    for row in rows["ownership_chains"]:
        chains[row["owner_id"]] = chains.get(row["owner_id"], 0) + 1
    owners = sorted(
        [row["owner_id"], row["eff_lo"], row["eff_hi"], verdicts.get(row["owner_id"], "below 25%"), chains.get(row["owner_id"], 0), witnesses.get(row["owner_id"])]
        for row in rows["effective_ownership"])
    controls = [{key: value for key, value in row.items() if key != "rel_id"} for row in rows["control_paths"]]
    return normalise({
        "owners": owners,
        "ofac": rows["ofac_50"][0] if rows["ofac_50"] else None,
        "uk": rows["uk_owned_or_controlled"][0] if rows["uk_owned_or_controlled"] else None,
        "eu": rows["eu_owned_or_controlled"][0] if rows["eu_owned_or_controlled"] else None,
        "parents": rows["declared_parents"],
        "flags": rows["psc_flags"],
        "controls": controls,
        "loops": sorted(rows["ownership_loops"], key=json.dumps),
    })


def page_signature(memo):
    owners = sorted([owner["id"], owner["lo"], owner["hi"], owner["verdict"], owner["chains"], owner["witnessK"]] for owner in memo["owners"])
    return normalise({"owners": owners, "ofac": memo["ofac"], "uk": memo["uk"], "eu": memo["eu"], "parents": memo["declaredParents"], "flags": memo["flags"], "controls": memo["controls"], "loops": sorted(memo["loops"], key=json.dumps)})


def drive(numbers, remote, cache):
    if cache.exists():
        return json.loads(cache.read_text())
    with tempfile.TemporaryDirectory() as scratch:
        source = Path(scratch) / "numbers.txt"
        target = Path(scratch) / "out.json"
        source.write_text("\n".join(numbers) + "\n")
        command = ["node", str(DRIVER), str(source), str(target)] + ([remote] if remote else [])
        subprocess.run(command, check=True, cwd=ROOT)
        cache.write_text(target.read_text())
        return json.loads(cache.read_text())


def compare(numbers, run, cache):
    if cache.exists():
        expected = json.loads(cache.read_text())
    else:
        with Pool(WORKERS) as pool:
            expected = pool.map(cli_signature, numbers)
        cache.write_text(json.dumps(expected))
    matches = 0
    mismatches = []
    for number, want, got in zip(numbers, expected, run["results"]):
        if got.get("found") and "error" not in want and order_free(page_signature(got)) == order_free(want):
            matches += 1
        else:
            mismatches.append(number)
    return matches, mismatches


def percentile(values, share):
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(len(ordered) * share))]


def timing_lines(run, label):
    results = [item for item in run["results"] if item.get("found")]
    fetched = [item["pulled"] for item in results if not item["pulled"]["shardCached"]]
    wire = [item["pulled"]["shardWireBytes"] for item in results]
    nodes = [item["pulled"]["nodes"] for item in results]
    wall = [item["wallMs"] for item in results]
    first = run["first"]
    lines = [
        f"{label}",
        f"base: {run['base']}",
        f"page errors: {len(run['errors'])}",
        f"engine load (wasm instantiate), ms: {first['load']['engineMs']:.0f}",
        f"cold: navigation to first memo on screen, ms: {first['wallMs']} (page script clock {first['firstMemoMs']:.0f})",
        f"cold: first shard, wire bytes {first['pulled']['shardWireBytes']}, json bytes {first['pulled']['shardJsonBytes']}",
        f"memos opened: {len(results)} ({len(fetched)} needed a shard fetch, {len(results) - len(fetched)} reused a cached shard)",
        f"shard fetch ms over uncached opens: median {statistics.median(p['fetchMs'] for p in fetched):.0f}, p95 {percentile([p['fetchMs'] for p in fetched], 0.95):.0f}, max {max(p['fetchMs'] for p in fetched):.0f}" if fetched else "shard fetch ms: none",
        f"warm: pull a closure from a cached shard (extract + import), ms: median {statistics.median(item['pulled']['extractMs'] + item['pulled']['importMs'] for item in results if item['pulled']['shardCached']):.1f}" if any(item['pulled']['shardCached'] for item in results) else "warm: no cached opens",
        f"memo query time in WASM, ms: median {statistics.median(item['queryMs'] for item in results):.1f}, p95 {percentile([item['queryMs'] for item in results], 0.95):.1f}, max {max(item['queryMs'] for item in results):.1f}",
        f"open to memo data (pull, import and all queries), ms wall: median {statistics.median(wall):.0f}, p95 {percentile(wall, 0.95)}, max {max(wall)}",
        f"shard wire bytes: min {min(wire)}, median {int(statistics.median(wire))}, max {max(wire)}",
        f"nodes pulled per memo: min {min(nodes)}, median {int(statistics.median(nodes))}, max {max(nodes)}",
    ]
    for item in run["searches"]:
        lines.append(f"search {item['text']!r}: {item['hits']} hits of {item['total']}, {item['chunks']} name chunk(s), {item['wallMs']} ms")
    return lines


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--remote")
    parser.add_argument("--label", default="local build served from web/dist")
    parser.add_argument("--suffix", default="")
    parser.add_argument("--reuse", action="store_true", help="reuse the browser and CLI runs cached in the temp directory")
    args = parser.parse_args()
    if not args.reuse:
        for name in ("web_api_run", "web_api_cli_random", "web_api_cli_screened", "web_api_cli_loops"):
            (Path(tempfile.gettempdir()) / f"{name}{args.suffix}.json").unlink(missing_ok=True)
    numbers = all_numbers()
    chosen = random.Random(SEED).sample(numbers, SAMPLE)
    screened = screened_numbers(set(numbers))
    looped = loop_numbers(set(numbers))
    run = drive(chosen + screened + looped, args.remote, Path(tempfile.gettempdir()) / f"web_api_run{args.suffix}.json")
    matches, mismatches = compare(chosen, {"results": run["results"][:SAMPLE]}, Path(tempfile.gettempdir()) / f"web_api_cli_random{args.suffix}.json")
    screened_matches, screened_mismatches = compare(screened, {"results": run["results"][SAMPLE:SAMPLE + len(screened)]}, Path(tempfile.gettempdir()) / f"web_api_cli_screened{args.suffix}.json")
    loop_matches, loop_mismatches = compare(looped, {"results": run["results"][SAMPLE + len(screened):]}, Path(tempfile.gettempdir()) / f"web_api_cli_loops{args.suffix}.json")
    with_owners = sum(1 for item in run["results"][:SAMPLE] if item.get("found") and item["owners"])
    parity = [
        f"companies in linkmap.rl: {len(numbers)}",
        f"sampled (seed {SEED}, from all companies): {SAMPLE}, of which {with_owners} have owners",
        "path: closure shard fetched in the page, imported into the WASM store, the memo statements run there",
        "compared with scripts/memo.py on linkmap.rl (order of blockers and of paths inside a verdict ignored, because path enumeration order is not defined): owners (id, lo, hi, 25% verdict, chain count, witness k), OFAC row, UK row, EU row, GLEIF declared parents, register flags, control paths (relationship ids excluded), ownership loops",
        f"base: {run['base']}",
        f"memos identical, random sample: {matches}/{SAMPLE}",
        f"memos identical, companies with an OFAC, UK or EU verdict (results/four_regime_verdicts.tsv): {screened_matches}/{len(screened)}",
        f"memos identical, every company in an ownership loop (results/ownership_rings.tsv): {loop_matches}/{len(looped)}",
    ]
    if mismatches or screened_mismatches or loop_mismatches:
        parity.append(f"mismatches: {mismatches + screened_mismatches + loop_mismatches}")
    (ROOT / "results" / f"web_api_parity{args.suffix}.txt").write_text("\n".join(parity) + "\n")
    timing = timing_lines(dict(run, results=run["results"][:SAMPLE + len(screened)]), args.label)
    (ROOT / "results" / f"web_api_timing{args.suffix}.txt").write_text("\n".join(timing) + "\n")
    print("\n".join(parity + [""] + timing))


if __name__ == "__main__":
    main()
