import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sanctions_verdicts

from store_info import store_info

ROOT = Path(__file__).resolve().parent.parent
QUERY_DIR = ROOT / "queries"
RELATE = Path.home() / ".local" / "bin" / "relate"
QUERY_NAMES = ["effective_ownership", "threshold_25", "ownership_chains", "control_paths", "witness", "incomplete_branches"]
LEAD_WORDS = {
    "name_only": "name match",
    "dob_conflict": "name match, birth month/year differs",
    "common_name": "name and birth month/year match, but many holders share that name",
    "nationality_conflict": "name and birth month/year match, but their nationality and residence differ from the list",
}
SCREENING_QUERY_NAMES = ["psc_flags", "ofac_50", "uk_owned_or_controlled", "owners_on_designation_date", "one_designation_away",
                         "eu_owned_or_controlled", "un_owned_or_controlled", "declared_parents", "regimes_loaded"]
DEPTH_PATTERN = re.compile(r"\*1\.\.\d+")
FIXED_DEPTH_STATEMENTS = {"incomplete_branches"}
INCOMPLETE_DEPTH = 6
REGIME_DEPTH = max(int(n) for n in re.findall(r"\d+", re.search(r"REGIME_DEPTH = \{([^}]*)\}", (Path(__file__).resolve().parent.parent / "web" / "src" / "engine" / "depth.ts").read_text())[1]))
STATEMENTS = json.loads((ROOT / "web" / "src" / "data" / "register_statements.json").read_text())
NO_OWNER_STATEMENTS = set(STATEMENTS["noOwnerOrExempt"])
OWNER_UNKNOWN_STATEMENTS = set(STATEMENTS["ownerUnknown"])
WITNESS_COUNT_BLOCK = re.compile(r"CALL \{.*?\}\s*(?=MATCH p)", re.DOTALL)
WHAT_IF_DATA = ROOT / "web" / "src" / "data" / "what_if.json"
LOOPS_QUERY = ROOT / "web" / "queries" / "ownership_loops.cypher"
EDGE_COUNT_STATEMENT = "MATCH ()-[r:OWNS|CONTROLS]->() RETURN count(r) AS n"
_edge_count_cache = {}


def load_query(name, depth):
    text = (QUERY_DIR / f"{name}.cypher").read_text().strip()
    if name not in FIXED_DEPTH_STATEMENTS:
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


def incomplete_view(branch_rows, has_owners, flag_types, has_controls):
    branches = [
        {"owner_id": row["owner_id"], "owner_name": row["owner_name"], "external": bool(row["external"]),
         "beyond_cap": bool(row["beyond_cap"]), "flag_types": sorted(row["flag_types"] or []), "controlled": bool(row["controlled"]),
         "chains": row["chains"], "hops": row["hops"]}
        for row in branch_rows
    ]
    unknown = sorted({kind for kind in flag_types if kind in OWNER_UNKNOWN_STATEMENTS})
    explained = any(kind in NO_OWNER_STATEMENTS for kind in flag_types)
    if unknown:
        gap = "owner_unknown_statement"
    elif not has_owners and not branches and not explained:
        gap = "control_only" if has_controls else "no_record"
    else:
        gap = None
    return {"branches": branches, "root_gap": gap, "root_flag_types": unknown}


def incomplete_count(incomplete):
    return len(incomplete["branches"]) + (1 if incomplete["root_gap"] else 0)


def plural(count, word):
    return f"{count} {word}{'' if count == 1 else 's'}"


def statement_words(kinds):
    return ", ".join(kind.replace("-", " ") for kind in kinds)


def incomplete_root_line(incomplete):
    gap = incomplete["root_gap"]
    if gap == "no_record":
        return "this company: no owner is recorded and the register carries no statement about why"
    if gap == "control_only":
        return "this company: no ownership stake is recorded, only a control record (see control paths), so its owners are not known"
    return f"this company: the register says its owner is unknown or unconfirmed ({statement_words(incomplete['root_flag_types'])})"


def incomplete_branch_reason(branch):
    if branch["beyond_cap"]:
        return f"the chain continues past the {INCOMPLETE_DEPTH}-hop screening limit, so the owners above it were not screened"
    if branch["external"]:
        return "outside the UK register data (foreign or unresolved)"
    unknown = [kind for kind in branch["flag_types"] if kind in OWNER_UNKNOWN_STATEMENTS]
    if unknown:
        return f"the register says its owner is unknown or unconfirmed ({statement_words(unknown)})"
    if branch["flag_types"]:
        return f"the register states {statement_words(branch['flag_types'])}, and names no owner above it"
    if branch["controlled"]:
        return "no ownership stake is recorded above it, only a control record"
    return "no PSC record held for it"


def incomplete_headline(incomplete):
    count = incomplete_count(incomplete)
    return f"INCOMPLETE: the screen stops at {plural(count, 'point')} where ownership is missing or unknown. A verdict of not blocked does not cover what sits behind"


INCOMPLETE_ABSENT_NOTE = "No INCOMPLETE label does not mean the ownership record is complete. It means the screen found no missing or unknown owner within its limits."


def incomplete_lines(incomplete):
    if not incomplete_count(incomplete):
        return []
    lines = [incomplete_headline(incomplete)]
    if incomplete["root_gap"]:
        lines.append(f"    {incomplete_root_line(incomplete)}")
    for branch in incomplete["branches"]:
        lines.append(f"    {branch['owner_name'] or branch['owner_id']} ({branch['owner_id']}): {incomplete_branch_reason(branch)}; {plural(branch['chains'], 'chain')}, nearest at {plural(branch['hops'], 'hop')}")
    return lines


def what_if_ranks():
    rows = json.loads(WHAT_IF_DATA.read_text())["rows"]
    return {row["memo"]: row["rank"] for row in rows if row["memo"]}


def one_away_view(rows, blocked):
    if blocked:
        return []
    ranks = what_if_ranks()
    return [
        {"party_id": row["party_id"], "party_name": row["party_name"], "party_kind": row["party_kind"], "lo_pct": row["lo_pct"],
         "what_if_rank": ranks.get(row["party_id"]) if row["party_kind"] == "Company" else None}
        for row in rows
    ]


def one_away_open(parties, ofac):
    return bool(parties) and bool(ofac) and ofac["verdict"] == "possibly blocked"


def one_away_summary(parties):
    top = parties[0]
    count = f"{len(parties)} {'party' if len(parties) == 1 else 'parties'}"
    return (f"One designation away (collapsed, {count}): the largest lower bound is {format_pct(top['lo_pct'])}% via {top['party_name'] or top['party_id']}; "
            "shown in full only when the OFAC verdict is possibly blocked, where one designation can settle it.")


def one_away_lines(parties, is_open=True):
    if not parties:
        return []
    if not is_open:
        return [one_away_summary(parties)]
    lines = [
        "One designation away (leads to review, not findings): a single new designation of one of these parties could put this company at a confirmed 50% or more under the OFAC rule. What-if page: /what-if",
        "    A lower bound: it lists at most 5 parties, skips ownership links that publish no percentage band, does not add the new party's stake to stakes already held by listed parties, and multiplies stakes along the chain, which is not OFAC's link-by-link test. Not being listed here does not mean no single designation could reach this company.",
    ]
    for party in parties:
        rank = f"; rank {party['what_if_rank']} on /what-if" if party["what_if_rank"] else ""
        lines.append(f"    {party['party_name'] or party['party_id']} ({party['party_kind']}, {party['party_id']}): {format_pct(party['lo_pct'])}% lower bound{rank}")
    return lines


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
    regimes = {prefix: sanctions_verdicts.regime_view(extra[f"{prefix}_owned_or_controlled"]["rows"][0] if extra[f"{prefix}_owned_or_controlled"]["rows"] else None)
               for prefix in ("eu", "un")}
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
    psc_flags = extra["psc_flags"]["rows"]
    one_away = one_away_view(extra["one_designation_away"]["rows"], bool(ofac and ofac["verdict"] == "blocked"))
    incomplete = incomplete_view(results["incomplete_branches"], bool(owners), [flag["type"] for flag in psc_flags], bool(results["control_paths"]))
    return {
        "company_number": number,
        "depth_cap": depth,
        "incomplete": incomplete,
        "one_designation_away": one_away,
        "one_designation_away_open": one_away_open(one_away, ofac),
        "owners": owners,
        "control_paths": results["control_paths"],
        "psc_flags": extra["psc_flags"]["rows"],
        "declared_parents": extra["declared_parents"]["rows"],
        "ownership_loops": loops,
        "owners_on_designation_date": extra["owners_on_designation_date"]["rows"],
        "sanctions": {"ofac": ofac, "uk": uk, "eu": regimes["eu"], "un": regimes["un"],
                      "ofac_rule": sanctions_verdicts.OFAC_RULE, "uk_rule": sanctions_verdicts.UK_RULE,
                      "eu_rule": sanctions_verdicts.EU_RULE, "un_rule": sanctions_verdicts.UN_RULE,
                      "loaded": extra["regimes_loaded"]["rows"][0]},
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
    lines = [f"Ownership memo for company {memo['company_number']} (owner chains up to {memo['depth_cap']} hops; sanctions tests up to {REGIME_DEPTH})", ""]
    lines.extend(incomplete_lines(memo["incomplete"]) or [INCOMPLETE_ABSENT_NOTE])
    lines.append("")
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
        if party["strength"] == "weak name match":
            words = LEAD_WORDS.get(party.get("match_strength") or "", "name match only")
            lines.append(f"    {party['designated_party']} shares a name with the UK list entry {party['designation']}, designated {party['designated_on']} ({party['strength']})")
            lines.append(f"      a lead, not a designated person: {words}")
        else:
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
    lines.append("Declared parents (GLEIF accounting consolidation, CC0; a control path, not a share, not used by any sanctions test):")
    if not memo["declared_parents"]:
        lines.append("    none, or this company has no LEI")
    for parent in memo["declared_parents"]:
        where = "not on the PSC register above this company" if parent["in_psc_chain"] == "absent" else f"also in the PSC chain (by {parent['in_psc_chain']})"
        lines.append(f"    {parent['kind']} parent: {parent['parent_name']} (LEI {parent['parent_lei']}, {parent['country']}, "
                     f"{parent['registration_authority']} {parent['registration_id']}); {where}")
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
    lines.append("Sanctions screening (one graph, four regimes: OFAC, UK, EU, UN; match strength per blocker: registration number, name + DOB month/year match to review, or name lead):")
    sanctions = memo["sanctions"]
    lines.append(sanctions_verdicts.render_four(sanctions["ofac"], sanctions["uk"], sanctions["eu"], sanctions["un"], sanctions["loaded"]))
    one_away = one_away_lines(memo["one_designation_away"], memo["one_designation_away_open"])
    if one_away:
        lines.append("")
        lines.extend(one_away)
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


WEB_SOURCE = ROOT / "web" / "src" / "engine"
MARKDOWN_STATEMENTS = ["effective_ownership", "threshold_25", "ownership_chains", "control_paths", "witness", "incomplete_branches", "ofac_50",
                       "uk_owned_or_controlled", "psc_flags"]
DEPTH_FREE_STATEMENTS = {"control_paths", "ofac_50", "uk_owned_or_controlled", "psc_flags"}


def markdown_fill(text, values):
    return re.sub(r"\{\{(\w+)\}\}", lambda match: values[match.group(1)], text)


def shell_quote(text):
    return "'" + text.replace("'", "'\\''") + "'"


def markdown_statement(name, depth):
    text = (QUERY_DIR / f"{name}.cypher").read_text().strip()
    return text if name in DEPTH_FREE_STATEMENTS or name in FIXED_DEPTH_STATEMENTS else DEPTH_PATTERN.sub(f"*1..{depth}", text, count=1)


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
