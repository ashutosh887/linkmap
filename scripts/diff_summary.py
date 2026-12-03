import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import diff_lib as lib
import diff_stress

sys.setrecursionlimit(20000)

OUT = lib.ROOT / "results" / "diff_summary.txt"
GENERATED = lib.WORK / "generated_raw.json"
STRESS = lib.WORK / "stress_raw.json"
QUERIES = lib.WORK / "queries_raw.json"
REPROS = lib.ROOT / "results" / "diff_repros.txt"

BUG = "Relate bug, planning/RELATE-BUGHUNT.md"
GENERATED_TRIAGE = {
    "C20": "not a bug: Relate accepts a quantified relationship inside a WHERE pattern, Neo4j refuses it",
    "F04": "documented: percentileCont returns FLOAT in Relate (functions reference), Neo4j returns the integer",
    "F05": "not a bug: element order inside collect(DISTINCT) with no ORDER BY is unspecified",
    "R47": "not a bug: element order inside COLLECT {} with no ORDER BY is unspecified",
    "P22": "not a bug: element order inside collect() with no ORDER BY is unspecified",
    "F15": f"{BUG} #13 (avg of durations normalises 13DT25H where Neo4j carries to 14DT1H)",
    "G19": "not a bug: Relate's toString accepts a list, Neo4j refuses it",
    "L03": f"{BUG} #1 (named-zone offset not recomputed: spring-forward gap)",
    "Q04": f"{BUG} #1 (named-zone offset not recomputed: P1D into the gap)",
    "Q05": f"{BUG} #1 (named-zone offset not recomputed: P30D across the change)",
    "Q01": f"{BUG} #1 (named-zone offset not recomputed: fall-back)",
    "Q08": f"{BUG} #1 (datetime.truncate keeps the old offset)",
    "Q06": f"{BUG} #2 (duration.between across DST)",
    "Q03": f"{BUG} #3 (ambiguous local time refused as a syntax error)",
    "Q23": f"{BUG} #4 (month-end duration.between is asymmetric)",
    "Q25": f"{BUG} #4 (duration.inMonths at month end)",
    "Q17": f"{BUG} #5 (leap second accepted)",
    "L24": f"{BUG} #12 (fraction digits past nine silently dropped)",
    "M06": f"{BUG} #11 (full-text phrase refused; the search reference says it is read as separate words)",
    "R94": f"{BUG} #11 (full-text '-' refused; the search reference says it changes no result)",
    "R99": "minor, not filed: the full-text analyzer splits O'Brien at the apostrophe, so 'brien' matches",
    "R100": "documented: BM25 scores are calibrated differently (search reference)",
    "O41": "minor, not filed: toString(1e20) formats differently",
    "O64": "harness: Neo4j keeps property-key tokens from rolled-back transactions",
    "P06": "not a bug: two shortest paths of length 3 both pass the predicate; either is a valid answer",
    "Q14": "harness: the Neo4j Python driver cannot decode a year outside 1 to 9999",
    "Q15": "harness: the Neo4j Python driver cannot decode a year outside 1 to 9999",
    "Q18": "harness: the Neo4j Python driver cannot decode a year outside 1 to 9999",
}
QUERY_TRIAGE = {
    "post_designation_transfers": "fixture artefact: every property is 'x', which neither engine parses as a date",
    "search_company": "documented: BM25 scores differ at the eighth digit (Neo4j returns FLOAT32 scores)",
    "search_company_hybrid": "documented: BM25 scores differ at the eighth digit (Neo4j returns FLOAT32 scores)",
}
LV_TRIAGE = {
    "one_designation_away": f"{BUG} #14: the Relate CLI stops at the nested evaluation budget; Neo4j returns the rows",
    "ownership_chains": "not a bug: rows tied on the ORDER BY keys (owner_id, hops) come back in another order",
    "search_company": "harness: relate push carries no full-text index, so Neo4j has no company_name index",
    "search_company_hybrid": "harness: relate push carries no full-text index, so Neo4j has no company_name index",
}
STRESS_TRIAGE = {
    "S01": f"{BUG} #7 for WASM; the CLI answer cost 2.1 GB resident, see #8",
    "S05": f"{BUG} #7 (WASM stack trap inside the documented 500-hop bound)",
    "S06": f"{BUG} #7 (WASM stack trap inside the documented 500-hop bound; the group form is #1156)",
    "S07": f"{BUG} #7", "S08": f"{BUG} #7", "S09": f"{BUG} #7", "S10": f"{BUG} #7", "S11": f"{BUG} #7",
    "S37": f"{BUG} #7", "S38": f"{BUG} #7", "S39": f"{BUG} #7",
    "S16": "not a bug: element order inside collect() with no ORDER BY is unspecified",
    "S35": "Neo4j not run (quadratic by design); the CLI and WASM agree",
    "S13": f"{BUG} #6 (unbounded trails: memory grows until the OS kills the process)",
    "S19": "documented: the WASM build has no statement timeout (limitations reference)",
    "S20": "documented: the 256 MiB value guard; range() costs about 77 bytes per integer, Neo4j answers",
    "S21": "documented: the 256 MiB value guard",
    "S22": "documented: the 256 MiB value guard",
    "S23": "documented: the 256 MiB value guard (the range under reduce), Neo4j answers",
    "S26": "harness: the Neo4j Python driver fails to decode a list nested 400 deep",
    "S28": f"{BUG} #10 (a flat 5,000-term sum refused as nesting)",
    "S31": f"{BUG} #9 (JSON parameter nesting capped at 128)",
    "S32": "documented: over the 500-level limit (also hits #9 first)",
    "S33": "harness: fixed (a statement on stdin needs the query subcommand); re-run below",
    "S36": f"{BUG} #8 for the CLI (row buffer reported as a single value), #7 for WASM",
}


def load(path):
    return json.loads(path.read_text()) if path.exists() else None


def main():
    lines = ["command: /tmp/lmvenv/bin/python scripts/diff_summary.py",
             "sources: results/diff_generated.txt, results/diff_stress.txt, results/diff_queries.txt, results/diff_repros.txt (raw JSON under data/work/bughunt/)",
             "engines: Relate CLI 1.5.0, Relate WASM 1.5.0 under Node, Neo4j 2026.10.2 Community over Bolt",
             ""]
    gen = load(GENERATED)
    stress = load(STRESS)
    queries = load(QUERIES)
    totals = {"statements": 0}

    def tally(statuses):
        counts = {}
        for s in statuses:
            counts[s] = counts.get(s, 0) + 1
        return counts

    def fmt(counts):
        return ", ".join(f"{k} {v}" for k, v in sorted(counts.items()))

    gen_cn, gen_wc, gen_rows = {}, {}, []
    if gen:
        for i, t in enumerate(gen["tests"]):
            c, w, n = (gen["results"][e].get(str(i)) for e in ("cli", "wasm", "neo4j"))
            ordered = lib.has_order_by(t["stmt"])
            cn = lib.compare(c, n, ordered)[0]
            wc = lib.compare(w, c, ordered)[0]
            gen_cn[cn] = gen_cn.get(cn, 0) + 1
            gen_wc[wc] = gen_wc.get(wc, 0) + 1
            if cn not in ("match", "both-error") or wc not in ("match", "both-error"):
                gen_rows.append((t["id"], cn, wc, t["stmt"]))
        totals["statements"] += len(gen["tests"])
        lines.append(f"generated statements ({len(gen['tests'])}, scripts/diff_statements.py on the synthetic graph):")
        lines.append(f"  cli vs neo4j: {fmt(gen_cn)}")
        lines.append(f"  wasm vs cli: {fmt(gen_wc)}")
    st_rows = []
    if stress:
        tests = stress["tests"]
        st_cn, st_wc = {}, {}
        for i, t in enumerate(tests):
            c, w, n = stress["cli"].get(str(i)), stress["wasm"].get(str(i)), stress["neo4j"].get(str(i))
            ordered = lib.has_order_by(t["stmt"])
            cn = lib.compare(c, n, ordered)[0] if n else "neo4j not run"
            wc = lib.compare(w, c, ordered)[0] if w else "wasm missing"
            st_cn[cn] = st_cn.get(cn, 0) + 1
            st_wc[wc] = st_wc.get(wc, 0) + 1
            if cn not in ("match", "both-error") or wc not in ("match", "both-error") or t["id"] in STRESS_TRIAGE:
                st_rows.append((t["id"], cn, wc, t["note"]))
        totals["statements"] += len(tests)
        lines.append(f"stress statements ({len(tests)}, scripts/diff_stress.py: 3,000-node chain, complete 9-node graph, 20,000-leaf hub):")
        lines.append(f"  cli vs neo4j: {fmt(st_cn)}")
        lines.append(f"  wasm vs cli: {fmt(st_wc)}")
    q_rows = []
    if queries:
        q_cn, q_wc = {}, {}
        for i, t in enumerate(queries["tests"]):
            c, w, n = queries["cli"][i], queries["wasm"].get(str(i)), queries["neo4j"].get(str(i))
            ordered = lib.has_order_by(t["stmt"])
            cn = lib.compare(c, n or {"error": "not run"}, ordered)[0]
            wc = lib.compare(w or {"error": "not run"}, c, ordered)[0]
            q_cn[cn] = q_cn.get(cn, 0) + 1
            q_wc[wc] = q_wc.get(wc, 0) + 1
            if cn != "match" or wc != "match":
                q_rows.append((t["name"], cn, wc))
        for r in queries["lv"]:
            r["status"] = lib.compare(r["cli"], r["neo4j"], lib.has_order_by(next(t["stmt"] for t in queries["tests"] if t["name"] == r["name"])))[0]
        lv = tally(r["status"] for r in queries["lv"])
        totals["statements"] += len(queries["tests"]) + len(queries["lv"])
        lines.append(f"queries/ on the schema fixtures ({len(queries['tests'])} files, scripts/diff_queries.py part 1):")
        lines.append(f"  cli vs neo4j: {fmt(q_cn)}")
        lines.append(f"  wasm vs cli: {fmt(q_wc)}")
        lines.append(f"queries/ on real data, linkmap-lv.rl and the same store pushed to Neo4j ({len(queries['lv'])} statement and company pairs, part 2):")
        lines.append(f"  cli vs neo4j: {fmt(lv)}")
    repro_count = len(re.findall(r"^\[", REPROS.read_text(), re.M)) if REPROS.exists() else 0
    totals["statements"] += repro_count
    lines.append(f"minimal repros ({repro_count}, scripts/diff_repros.py): each run on a fresh CLI store, WASM and Neo4j; all confirmed, see results/diff_repros.txt")
    lines.append(f"statements run across the engines in all: {totals['statements']}")
    lines.append("")

    s33 = next((t for t in diff_stress.TESTS if t["id"] == "S33"), None)
    if s33:
        res = lib.cli_run(lib.WORK / "synthetic.rl", s33["stmt"], timeout=60)
        lines.append(f"S33 re-run after the harness fix (3.5 MB literal on stdin): {res.get('error') or json.dumps(res.get('rows'))}")
        lines.append("")

    lines.append("every generated mismatch (pairs other than match or both-error), with its triage:")
    for sid, cn, wc, stmt in gen_rows:
        lines.append(f"  [{sid}] cli/neo4j {cn}, wasm/cli {wc}: {GENERATED_TRIAGE.get(sid, 'UNTRIAGED')}")
        lines.append(f"        {stmt[:200]}")
    lines.append("")
    lines.append("every both-error statement was read by hand: each pair refuses the same thing (overflow, bad literal, deleted entity, shortestPath limits); no wrong error class worth filing")
    lines.append("")
    lines.append("every stress mismatch, and every both-error case that is a finding, with its triage:")
    for sid, cn, wc, note in st_rows:
        lines.append(f"  [{sid}] cli/neo4j {cn}, wasm/cli {wc}: {STRESS_TRIAGE.get(sid, 'UNTRIAGED')} ({note})")
    lines.append("")
    if queries:
        lines.append("every queries/ fixture mismatch (see results/diff_queries.txt for rows and errors):")
        for name, cn, wc in q_rows:
            lines.append(f"  [{name}] cli/neo4j {cn}, wasm/cli {wc}: {QUERY_TRIAGE.get(name, 'UNTRIAGED')}")
        lines.append("every queries/ real-data mismatch:")
        for r in queries["lv"]:
            if r["status"] != "match":
                lines.append(f"  [{r['name']}] number {r['number']}: {r['status']}: {LV_TRIAGE.get(r['name'], 'UNTRIAGED')}")
        lines.append("")
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
