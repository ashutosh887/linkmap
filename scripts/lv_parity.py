import csv
import json
import random
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import memo
import sanctions_verdicts as sv
from mcp_demo import McpSession, statement_of, tool_text

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap-lv.rl"
VERDICTS = ROOT / "results/lv_four_regime_verdicts.tsv"
OUT = ROOT / "results/lv_parity.txt"
RANDOM_SAMPLE = 174
MCP_SAMPLE = 40
SEED = 20261203
QUERIES = {"ofac": "ofac_50", "uk": "uk_owned_or_controlled", "eu": "eu_owned_or_controlled"}
NONE_VERDICT = {"ofac": "not blocked", "uk": "not owned or controlled", "eu": "not owned or controlled"}


def verdict_of(entry, regime):
    return entry["verdict"] if entry else NONE_VERDICT[regime]


def canonical(rows):
    return json.dumps(rows, sort_keys=True, default=str)


def main():
    started = time.time()
    expected = {row["number"]: row for row in csv.DictReader(VERDICTS.open(), delimiter="\t")}
    owned = [row["number"] for row in sv.run(DATABASE, "MATCH (:Person)-[:OWNS]->(c:Company {jurisdiction: 'LV'}) RETURN DISTINCT c.number AS number ORDER BY number")]
    pool = [number for number in owned if number not in expected]
    sample = sorted(expected) + random.Random(SEED).sample(pool, RANDOM_SAMPLE)
    cli_mismatch, with_verdict = [], 0
    for number in sample:
        sanctions = memo.build_memo(str(DATABASE), number, 4)["sanctions"]
        row = expected.get(number)
        has = False
        for regime in QUERIES:
            got = verdict_of(sanctions.get(regime), regime)
            want = row[f"{regime}_verdict"] if row else NONE_VERDICT[regime]
            has = has or want not in NONE_VERDICT.values()
            if got != want:
                cli_mismatch.append((number, regime, got, want))
        with_verdict += has
    session = McpSession(DATABASE, open("/dev/null", "w"))
    mcp_mismatch, mcp_checked = [], 0
    try:
        session.start()
        for number in sample[:MCP_SAMPLE]:
            for query in QUERIES.values():
                cli_rows = sv.run(DATABASE, statement_of(query), {"number": number})
                response = session.call("read_cypher", {"statement": statement_of(query), "parameters": {"number": number}})
                mcp_rows = json.loads(tool_text(response))["rows"]
                mcp_checked += 1
                if canonical(cli_rows) != canonical(mcp_rows):
                    mcp_mismatch.append((number, query))
    finally:
        session.close()
    lines = [
        "Latvia store parity: CLI memo vs the four-regime verdict file, and CLI vs MCP query rows",
        f"store: {DATABASE.name}; script: scripts/lv_parity.py; seed {SEED}",
        f"sample: {len(sample)} Latvian companies = {len(expected)} with a verdict under some regime + {RANDOM_SAMPLE} random owned companies",
        f"CLI memo vs results/lv_four_regime_verdicts.tsv: {len(sample) * len(QUERIES) - len(cli_mismatch)}/{len(sample) * len(QUERIES)} regime verdicts equal; companies with a listed-party verdict in sample: {with_verdict}",
        f"CLI vs MCP (relate serve --mcp stdio --read-only --safe), ofac_50 + uk_owned_or_controlled + eu_owned_or_controlled rows: {mcp_checked - len(mcp_mismatch)}/{mcp_checked} identical over {MCP_SAMPLE} companies",
        "browser vs CLI: not run, Latvia has no browser shards (see results/lv_shard_stats.txt)",
        f"mismatches: {cli_mismatch[:5]} {mcp_mismatch[:5]}",
        f"seconds: {time.time() - started:.0f}",
    ]
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
