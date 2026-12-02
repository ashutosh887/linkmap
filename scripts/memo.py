import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sanctions_verdicts

from store_info import store_info

ROOT = Path(__file__).resolve().parent.parent
QUERY_DIR = ROOT / "queries"
RELATE = Path.home() / ".local" / "bin" / "relate"
QUERY_NAMES = ["effective_ownership", "threshold_25", "ownership_chains", "control_paths", "witness"]
SCREENING_QUERY_NAMES = ["psc_flags", "ofac_50", "uk_owned_or_controlled", "owners_on_designation_date"]
DEPTH_PATTERN = re.compile(r"\*1\.\.\d+")
WITNESS_COUNT_BLOCK = re.compile(r"CALL \{.*?\}\s*(?=MATCH p)", re.DOTALL)
LOOPS_QUERY = ROOT / "web" / "queries" / "ownership_loops.cypher"
EDGE_COUNT_STATEMENT = "MATCH ()-[r:OWNS|CONTROLS]->() RETURN count(r) AS n"
_edge_count_cache = {}


def load_query(name, depth):
    text = (QUERY_DIR / f"{name}.cypher").read_text().strip()
    text = DEPTH_PATTERN.sub(f"*1..{depth}", text)
    if name == "witness":
        text = WITNESS_COUNT_BLOCK.sub("WITH $total AS n\n", text)
    return text


def edge_count(database):
    key = str(database)
    if key not in _edge_count_cache:
        command = [
            str(RELATE), "--database", key, "--read-only", "--mode", "envelope",
            "--timings", "-c", EDGE_COUNT_STATEMENT,
        ]
        completed = subprocess.run(command, capture_output=True, text=True)
        if completed.returncode != 0:
            raise RuntimeError(completed.stdout + completed.stderr)
        envelope = json.loads(completed.stdout.splitlines()[0])
        _edge_count_cache[key] = (envelope["rows"][0]["n"], envelope["timings"]["elapsed_ms"])
    return _edge_count_cache[key]


def run_statements(database, statements, number, total):
    command = [
        str(RELATE), "--database", str(database), "--read-only", "--mode", "envelope",
        "--timings", "--param", f"number={json.dumps(number)}",
        "--param", f"total={total}",
        "-c", "; ".join(statements),
    ]
    completed = subprocess.run(command, capture_output=True, text=True)
    if completed.returncode != 0:
        raise RuntimeError(completed.stdout + completed.stderr)
    return [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]


def build_memo(database, number, depth):
    statements = {name: load_query(name, depth) for name in QUERY_NAMES}
    screening = {name: (QUERY_DIR / f"{name}.cypher").read_text().strip() for name in SCREENING_QUERY_NAMES}
    loops_statement = LOOPS_QUERY.read_text().strip()
    total, count_ms = edge_count(database)
    envelopes = run_statements(database, list(statements.values()) + list(screening.values()) + [loops_statement], number, total)
    loops = sorted(envelopes[-1]["rows"], key=lambda loop: (loop["size"], loop["numbers"]))
    core = envelopes[:len(QUERY_NAMES)]
    results = {name: envelope["rows"] for name, envelope in zip(QUERY_NAMES, core)}
    timings = {name: envelope["timings"]["elapsed_ms"] for name, envelope in zip(QUERY_NAMES, core)}
    extra = {name: envelope for name, envelope in zip(SCREENING_QUERY_NAMES, envelopes[len(QUERY_NAMES):])}
    ofac_rows = extra["ofac_50"]["rows"]
    uk_rows = extra["uk_owned_or_controlled"]["rows"]
    ofac = sanctions_verdicts.ofac_view(ofac_rows[0] if ofac_rows else None)
    uk = sanctions_verdicts.uk_view(uk_rows[0] if uk_rows else None)
    verdicts = {row["owner_id"]: row for row in results["threshold_25"]}
    witnesses = {row["owner_id"]: row for row in results["witness"]}
    chains_by_owner = {}
    for chain in results["ownership_chains"]:
        chains_by_owner.setdefault(chain["owner_id"], []).append(chain)
    owners = []
    for row in results["effective_ownership"]:
        owner_id = row["owner_id"]
        verdict = verdicts.get(owner_id, {}).get("verdict", "below 25%")
        witness = witnesses.get(owner_id, {})
        owners.append({
            "owner_id": owner_id,
            "owner_name": row["owner_name"],
            "owner_type": row["owner_type"],
            "effective_lo_pct": row["eff_lo"],
            "effective_hi_pct": row["eff_hi"],
            "verdict_25": verdict,
            "witness": witness.get("witness"),
            "witness_k": witness.get("k"),
            "witness_n": witness.get("n"),
            "chains": [
                {
                    "path": chain["path"],
                    "stakes_lo": chain["lo_stakes"],
                    "stakes_hi": chain["hi_stakes"],
                    "chain_lo_pct": chain["chain_lo"],
                    "chain_hi_pct": chain["chain_hi"],
                    "relationship_ids": chain["rel_ids"],
                }
                for chain in chains_by_owner.get(owner_id, [])
            ],
        })
    return {
        "company_number": number,
        "depth_cap": depth,
        "owners": owners,
        "control_paths": results["control_paths"],
        "psc_flags": extra["psc_flags"]["rows"],
        "ownership_loops": loops,
        "owners_on_designation_date": extra["owners_on_designation_date"]["rows"],
        "sanctions": {"ofac": ofac, "uk": uk, "ofac_rule": sanctions_verdicts.OFAC_RULE, "uk_rule": sanctions_verdicts.UK_RULE},
        "cypher": statements,
        "cypher_screening": screening,
        "elapsed_ms_screening": {name: envelope["timings"]["elapsed_ms"] for name, envelope in extra.items()},
        "elapsed_ms_by_query": timings,
        "elapsed_ms_total": sum(timings.values()),
        "elapsed_ms_without_witness": sum(ms for name, ms in timings.items() if name != "witness"),
        "witness_total_edges": total,
        "witness_total_edges_count_ms": count_ms,
    }


def format_pct(value):
    return f"{value:.4f}".rstrip("0").rstrip(".")


def render_text(memo):
    lines = [f"Ownership memo for company {memo['company_number']} (depth cap {memo['depth_cap']})", ""]
    if not memo["owners"]:
        lines.append("No ultimate owners found in the store.")
    for owner in memo["owners"]:
        lines.append(
            f"{owner['owner_name']} [{owner['owner_type']}] "
            f"{format_pct(owner['effective_lo_pct'])}-{format_pct(owner['effective_hi_pct'])}% "
            f"verdict: {owner['verdict_25']}  witness: {owner['witness']}"
        )
        for chain in owner["chains"]:
            arrows = " -> ".join(chain["path"])
            stakes = " x ".join(f"{lo}-{hi}%" for lo, hi in zip(chain["stakes_lo"], chain["stakes_hi"]))
            lines.append(
                f"    {arrows}\n      {stakes} = "
                f"{format_pct(chain['chain_lo_pct'])}-{format_pct(chain['chain_hi_pct'])}%"
            )
    lines.append("")
    lines.append("Owners on the designation date (UK 'Date Designated'; stakes that ceased later are shown with their end date):")
    if not memo["owners_on_designation_date"]:
        lines.append("    no UK-designated party in this company's ownership chain, or no ceased-stake records kept for it")
    for party in memo["owners_on_designation_date"]:
        lines.append(f"    {party['designated_party']} designated {party['designated_on']} ({party['strength']})")
        if not party["owners"]:
            lines.append("      no owner on record on that date")
        for holder in party["owners"]:
            ended = f", ceased {holder['ceased_on']}" if holder["ceased_on"] else ", still current"
            lines.append(f"      {holder['name']} {holder['shares_lo']}-{holder['shares_hi']}% (notified {holder['notified_on']}{ended})")
    lines.append("")
    lines.append("Control paths (not multiplied, not part of the share):")
    if not memo["control_paths"]:
        lines.append("    none")
    for control in memo["control_paths"]:
        flags = []
        if control["appoints"]:
            flags.append("appoints directors")
        if control["influence"]:
            flags.append("significant influence")
        if control["voting_lo"] is not None:
            flags.append(f"voting {control['voting_lo']}-{control['voting_hi']}%")
        lines.append(f"    {control['controller_name']}: {', '.join(flags) or 'control'}")
    lines.append("")
    lines.append("Ownership loops to review (companies that own each other round a loop through this company; many are legitimate group structures or register errors):")
    if not memo["ownership_loops"]:
        lines.append("    none")
    for loop in memo["ownership_loops"]:
        members = " > ".join(f"{name or number} ({number})" for number, name in zip(loop["numbers"], loop["names"]))
        stakes = " > ".join(f"{lo}-{hi}%" for lo, hi in zip(loop["lo_stakes"], loop["hi_stakes"]))
        lines.append(f"    {loop['size']} companies: {members} > {loop['names'][0] or loop['numbers'][0]}")
        lines.append(f"      links {stakes}; circular stake {format_pct(loop['circular_lo'])}-{format_pct(loop['circular_hi'])}%")
    lines.append("")
    lines.append("Register flags (current PSC statements, super-secure records and exemptions):")
    if not memo["psc_flags"]:
        lines.append("    none")
    for flag in memo["psc_flags"]:
        dates = f" (since {flag['since']})" if flag["since"] else ""
        dates += f" (until {flag['until']})" if flag["until"] else ""
        lines.append(f"    [{flag['category']}] {flag['type']}: {flag['description']}{dates}")
    lines.append("")
    lines.append("Sanctions screening (one graph, two regimes; match strength per blocker: registration number, name + DOB month/year match to review, or name lead):")
    lines.append(sanctions_verdicts.render(memo["sanctions"]["ofac"], memo["sanctions"]["uk"]))
    lines.append("")
    lines.append("Cypher used:")
    for name, statement in memo["cypher"].items():
        lines.append(f"--- {name} ({memo['elapsed_ms_by_query'][name]:.1f} ms)")
        lines.append(statement)
    for name, statement in memo["cypher_screening"].items():
        lines.append(f"--- {name} ({memo['elapsed_ms_screening'][name]:.1f} ms)")
        lines.append(statement)
    lines.append("")
    lines.append(
        f"Elapsed: {memo['elapsed_ms_total']:.1f} ms with witness, "
        f"{memo['elapsed_ms_without_witness']:.1f} ms without "
        f"(edge count N={memo['witness_total_edges']}, computed once, {memo['witness_total_edges_count_ms']:.1f} ms, not per memo)"
    )
    return "\n".join(lines)


WEB_SOURCE = ROOT / "web" / "src"
MARKDOWN_STATEMENTS = ["effective_ownership", "threshold_25", "ownership_chains", "control_paths", "witness", "ofac_50",
                       "uk_owned_or_controlled", "psc_flags"]
DEPTH_FREE_STATEMENTS = {"control_paths", "ofac_50", "uk_owned_or_controlled", "psc_flags"}


def markdown_fill(text, values):
    return re.sub(r"\{\{(\w+)\}\}", lambda match: values[match.group(1)], text)


def shell_quote(text):
    return "'" + text.replace("'", "'\\''") + "'"


def markdown_statement(name, depth):
    text = (QUERY_DIR / f"{name}.cypher").read_text().strip()
    return text if name in DEPTH_FREE_STATEMENTS else DEPTH_PATTERN.sub(f"*1..{depth}", text, count=1)


def render_markdown(database, number, depth):
    info = store_info(database)
    texts = {name: markdown_statement(name, depth) for name in MARKDOWN_STATEMENTS}
    statement_template = (WEB_SOURCE / "memo_statement.md").read_text()
    statements = "".join(
        markdown_fill(statement_template, {"name": name, "source": f"queries/{name}.cypher", "text": text})
        for name, text in texts.items()
    )
    command = " ".join([
        "relate", "--database", shell_quote(info["path"]), "--read-only", "--mode", "envelope",
        "--param", shell_quote(f"number={json.dumps(number)}"),
        "-c", shell_quote("; ".join(texts.values())),
    ])
    text = markdown_fill((WEB_SOURCE / "memo_template.md").read_text(), {
        "number": number,
        "store_label": info["label"],
        "store_path": info["path"],
        "store_sha256": info["sha256"],
        "snapshot_date": info["snapshot_date"],
        "store_note": info["note"],
        "depth": str(depth),
        "statements": statements,
        "command": command,
    })
    return text if text.endswith("\n") else text + "\n"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("number")
    parser.add_argument("--database", default=str(ROOT / "linkmap.rl"))
    parser.add_argument("--depth", type=int, default=4)
    parser.add_argument("--format", choices=["text", "json"], default="text")
    parser.add_argument("--markdown", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.depth <= 10:
        sys.exit("depth must be between 1 and 10")
    if args.markdown:
        print(render_markdown(args.database, args.number, args.depth), end="")
        return
    memo = build_memo(args.database, args.number, args.depth)
    print(json.dumps(memo, indent=2) if args.format == "json" else render_text(memo))


if __name__ == "__main__":
    main()
