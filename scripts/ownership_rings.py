import csv
import json
import os
import re
import subprocess
import sys
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from store_info import store_info

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
QUERY = ROOT / "queries" / "ownership_rings.cypher"
TEXT_REPORT = ROOT / "results" / "ownership_rings.txt"
TSV_REPORT = ROOT / "results" / "ownership_rings.tsv"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
MAJORITY = 50
TOP = 10
TRUST_WORDS = re.compile(r"\b(TRUSTEES?|NOMINEES?|CUSTODIAN|EOT)\b", re.IGNORECASE)
COLUMNS = ["rank", "size", "numbers", "names", "bands", "weakest_link_lo", "circular_lo", "circular_hi",
           "all_links_50_or_more", "listed_members", "register_flag_members", "listing_lead_members"]


def run_query():
    command = [RELATE, "--database", str(DATABASE), "--read-only", "--mode", "jsonl", "--timeout", "600000", QUERY.read_text()]
    result = subprocess.run(command, check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def members_where(row, key):
    return [number for number, hit in zip(row["numbers"], row[key]) if hit]


def describe(row):
    bands = " > ".join(f"{lo}-{hi}%" for lo, hi in zip(row["lo_stakes"], row["hi_stakes"]))
    weakest = min(row["lo_stakes"])
    return {
        "size": row["size"],
        "numbers": ";".join(row["numbers"]),
        "names": " | ".join(name or "(no name)" for name in row["names"]),
        "bands": bands,
        "weakest_link_lo": weakest,
        "circular_lo": row["circular_lo"],
        "circular_hi": row["circular_hi"],
        "all_links_50_or_more": weakest >= MAJORITY,
        "listed_members": ";".join(members_where(row, "listed")),
        "register_flag_members": ";".join(members_where(row, "flagged")),
        "listing_lead_members": ";".join(number for number in members_where(row, "listed_any") if number not in members_where(row, "listed")),
    }


def strength_key(case):
    return (-case["weakest_link_lo"], -case["circular_lo"], -case["circular_hi"], case["size"],
            not case["listed_members"], not case["register_flag_members"], case["numbers"])


def fmt(value):
    return f"{value:.4f}".rstrip("0").rstrip(".")


def line(case):
    return (f"{case['rank']:>3}. {case['numbers'].replace(';', ' ')}  {case['names']}\n"
            f"     links {case['bands']}; weakest lower bound {case['weakest_link_lo']}%; "
            f"circular stake {fmt(case['circular_lo'])}-{fmt(case['circular_hi'])}%"
            + (f"; register flag on {case['register_flag_members']}" if case["register_flag_members"] else "")
            + (f"; listing lead on {case['listing_lead_members']}" if case["listing_lead_members"] else ""))


def main():
    cases = sorted((describe(row) for row in run_query()), key=strength_key)
    for position, case in enumerate(cases, 1):
        case["rank"] = position
    pairs = [case for case in cases if case["size"] == 2]
    triples = [case for case in cases if case["size"] == 3]
    both_ways = [case for case in pairs if case["all_links_50_or_more"]]
    triples_majority = [case for case in triples if case["all_links_50_or_more"]]
    listed = [case for case in cases if case["listed_members"]]
    flagged = [case for case in cases if case["register_flag_members"]]
    leads = [case for case in cases if case["listing_lead_members"]]
    trust_named = [case for case in cases if TRUST_WORDS.search(case["names"])]
    touching = [case for case in cases if case["listed_members"] or case["register_flag_members"]]
    companies = {number for case in cases for number in case["numbers"].split(";")}
    info = store_info(DATABASE)
    lines = [
        "ownership loops to review: companies that own each other through OWNS edges",
        f"store: {info['path']} sha256 {info['sha256']}, snapshot {info['snapshot_date']}",
        "script: scripts/ownership_rings.py, statement: queries/ownership_rings.cypher, read-only",
        "",
        f"pairs (A owns B and B owns A): {len(pairs)}",
        f"pairs with a lower bound of 50% or more both ways: {len(both_ways)}",
        f"three-company loops (A owns B, B owns C, C owns A): {len(triples)}",
        f"three-company loops with a lower bound of 50% or more on every link: {len(triples_majority)}",
        f"loops in all: {len(cases)}, on {len(companies)} distinct companies",
        f"loops with a member on a sanctions list (strong listing: registration number, or a unique non-alias name match): {len(listed)}",
        f"loops with a member that has only a weak listing lead (alias or ambiguous name match): {len(leads)}",
        f"loops with a member that carries a current register flag: {len(flagged)}",
        f"loops that touch a listed party or a register-flag company: {len(touching)}",
        f"loops with a trustee, nominee, custodian or EOT company among the members (by name): {len(trust_named)}",
        "",
        "definitions",
        "  a loop is listed once, from its lowest company number; a 3-loop and its reverse are two loops",
        "  several OWNS edges between the same two companies are collapsed to the highest band",
        "  circular stake: the product of the stakes round the loop, for the lower bounds and for the upper bounds; two links of 75-100% give 56.25-100%",
        "  register flag: any current PSC statement, super-secure record or exemption on the company (HAS_FLAG)",
        "  these are loops to review. Many are legitimate group structures (employee trusts, nominee and trustee companies) or register errors",
        "",
        f"top {TOP} by weakest link, then circular stake",
    ]
    lines += [line(case) for case in cases[:TOP]]
    lines += ["", "loops that touch a listed party, a weak listing lead or a register-flag company"]
    lines += [line(case) for case in cases if case["listed_members"] or case["register_flag_members"] or case["listing_lead_members"]]
    TEXT_REPORT.write_text("\n".join(lines) + "\n")
    with open(TSV_REPORT, "w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(COLUMNS)
        for case in cases:
            writer.writerow([fmt(case[name]) if isinstance(case[name], float) else str(case[name]).lower() if isinstance(case[name], bool) else case[name] for name in COLUMNS])
    print("\n".join(lines[4:13]))


if __name__ == "__main__":
    main()
