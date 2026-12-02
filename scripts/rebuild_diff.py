import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BEFORE_DIR = ROOT / "data" / "work" / "results_before"
AFTER_DIR = ROOT / "results"
OUTPUT = AFTER_DIR / "rebuild_diff.txt"

NUMBER = r"([0-9][0-9,\.]*)"
VERDICT_SCOPES = ("all-blockers", "company-blockers-only", "company-and-dob-matched-person-blockers")

SPECS = [
    ("store", "store size (bytes)", "graph_counts.txt", r"linkmap_\w+\.rl bytes: " + NUMBER),
    ("store", "nodes Company", "graph_counts.txt", r"^nodes Company: " + NUMBER),
    ("store", "nodes Person", "graph_counts.txt", r"^nodes Person: " + NUMBER),
    ("store", "nodes ListedName", "graph_counts.txt", r"^nodes ListedName: " + NUMBER),
    ("store", "nodes Sanctioned", "graph_counts.txt", r"^nodes Sanctioned: " + NUMBER),
    ("store", "nodes UKDesignated", "graph_counts.txt", r"^nodes UKDesignated: " + NUMBER),
    ("store", "nodes Flag", "graph_counts.txt", r"^nodes Flag: " + NUMBER),
    ("store", "relationships OWNS", "graph_counts.txt", r"^relationships OWNS: " + NUMBER),
    ("store", "relationships OWNED", "graph_counts.txt", r"^relationships OWNED: " + NUMBER),
    ("store", "relationships CONTROLS", "graph_counts.txt", r"^relationships CONTROLS: " + NUMBER),
    ("store", "relationships HAS_FLAG", "graph_counts.txt", r"^relationships HAS_FLAG: " + NUMBER),
    ("store", "relationships LISTED_AS", "graph_counts.txt", r"^relationships LISTED_AS: " + NUMBER),
    ("store", "relationships UK_LISTED_AS", "graph_counts.txt", r"^relationships UK_LISTED_AS: " + NUMBER),
    ("store", "chain paths Person-Company-Company", "graph_counts.txt", r"^chain paths: " + NUMBER),
    ("exact-id join", "OFAC numbers verified in Companies House", "sanctions_join_counts.txt", r"^ofac_numbers_verified_in_companies_house: " + NUMBER),
    ("exact-id join", "OFAC numbers parsed", "sanctions_join_counts.txt", r"^ofac_numbers_parsed: " + NUMBER),
    ("exact-id join", "person edges to OFAC list (before DOB step)", "sanctions_join_counts.txt", r"^person_edges: " + NUMBER),
    ("exact-id join", "company edges to OFAC list", "sanctions_join_counts.txt", r"^company_edges: " + NUMBER),
    ("flags", "HAS_FLAG edges", "psc_flags_counts.txt", r"^HAS_FLAG edges: " + NUMBER),
    ("flags", "companies with at least one current flag", "psc_flags_counts.txt", r"companies in store with at least one current flag: " + NUMBER),
    ("OFAC 50% rule", "company blockers only, confirmed (lo >= 50)", "ofac50_counts.txt", r"company-blockers-only confirmed \(lo>=50\): " + NUMBER),
    ("OFAC 50% rule", "company blockers only, directly listed", "ofac50_counts.txt", r"confirmed and directly listed: " + NUMBER),
    ("OFAC 50% rule", "company blockers only, blocked but on no list", "ofac50_counts.txt", r"confirmed, blocked but on no list: " + NUMBER),
    ("OFAC 50% rule", "all blockers, confirmed or possible (hi >= 50)", "ofac50_counts.txt", r"all-blockers companies with aggregate hi>=50 \(confirmed or possible\): " + NUMBER),
    ("OFAC 50% rule", "strongly listed Company nodes", "ofac50_counts.txt", r"strongly listed nodes Company: " + NUMBER),
    ("OFAC 50% rule", "strongly listed Person nodes", "ofac50_counts.txt", r"strongly listed nodes Person: " + NUMBER),
    ("hold-out eval", "confirmed (eff_lo >= 25)", "eval_results.txt", r"LinkMap confirmed \(eff_lo >= 25\): " + NUMBER),
    ("hold-out eval", "possible only", "eval_results.txt", r"LinkMap possible only \(eff_hi >= 25, eff_lo < 25\): " + NUMBER),
    ("hold-out eval", "band overlaps declared band", "eval_results.txt", r"LinkMap computed band overlaps declared band: " + NUMBER),
    ("hold-out eval", "missed", "eval_results.txt", r"LinkMap missed: " + NUMBER),
    ("hold-out eval", "undeclared extra owners", "eval_results.txt", r"Undeclared extra owners: " + NUMBER),
    ("hold-out eval", "frozen set sha256", "eval_results.txt", r"sha256: ([0-9a-f]{64})"),
    ("hold-out eval", "median ms for four statements", "eval_results.txt", r"four statements \(ms\): median " + NUMBER),
    ("usefulness", "corporate-only companies", "usefulness.txt", r"Companies with a corporate-only PSC page: " + NUMBER),
    ("usefulness", "named person, confirmed", "usefulness.txt", r"Named natural person, confirmed \(eff_lo >= 25\): " + NUMBER),
    ("usefulness", "confirmed or possible", "usefulness.txt", r"Confirmed or possible: " + NUMBER),
    ("memo timing", "full memo median ms (8 statements)", "memo_timing.txt", r"full_memo_median_ms: " + NUMBER),
    ("memo timing", "full memo max ms", "memo_timing.txt", r"full_memo_max_ms: " + NUMBER),
    ("memo timing", "ofac_50 median ms", "memo_timing.txt", r"ofac_50_median_ms: " + NUMBER),
    ("memo timing", "witness N count ms (once per store)", "memo_timing.txt", r"witness_n_count_ms: " + NUMBER),
    ("memo timing", "witness N edges", "memo_timing.txt", r"witness_n_edges: " + NUMBER),
    ("search", "'kentstone properties' search_ms median", "search_timing.txt", r"'kentstone properties'.*?search_ms median " + NUMBER),
    ("search", "'selvic shipping' search_ms median", "search_timing.txt", r"'selvic shipping'.*?search_ms median " + NUMBER),
    ("search", "end to end search plus memo wall ms", "search_timing.txt", r"exit 0, " + NUMBER + r" ms wall"),
    ("web shards", "shard and name files", "shard_stats.txt", r"^files_total: " + NUMBER),
    ("web shards", "total bytes", "shard_stats.txt", r"^bytes_total: " + NUMBER),
    ("web shards", "companies", "shard_stats.txt", r"^companies: " + NUMBER),
    ("web shards", "largest shard bytes", "shard_stats.txt", r"^shard_bytes_largest: " + NUMBER),
    ("web parity (local)", "random sample identical", "web_api_parity_local.txt", r"memos identical, random sample: (\d+/\d+)"),
    ("web parity (local)", "screened companies identical", "web_api_parity_local.txt", r"memos identical, companies with an OFAC or UK verdict.*?: (\d+/\d+)"),
]

for scope in VERDICT_SCOPES:
    prefix = r"^\[" + re.escape(scope) + r"\] "
    SPECS += [
        (f"verdicts [{scope}]", "companies with a verdict, either law", "sanctions_verdict_counts.txt", prefix + r"companies with a verdict under either regime: " + NUMBER),
        (f"verdicts [{scope}]", "OFAC blocked (lo >= 50)", "sanctions_verdict_counts.txt", prefix + r"OFAC blocked \(aggregate lo >= 50\): " + NUMBER),
        (f"verdicts [{scope}]", "OFAC blocked, UK not", "sanctions_verdict_counts.txt", prefix + r"OFAC blocked and UK not owned or controlled: " + NUMBER),
        (f"verdicts [{scope}]", "OFAC blocked and UK owned or controlled", "sanctions_verdict_counts.txt", prefix + r"OFAC blocked and UK owned or controlled: " + NUMBER),
        (f"verdicts [{scope}]", "UK owned or controlled, OFAC not blocked", "sanctions_verdict_counts.txt", prefix + r"UK owned or controlled and OFAC not blocked: " + NUMBER),
        (f"verdicts [{scope}]", "UK owned or controlled by one designated person", "sanctions_verdict_counts.txt", prefix + r"UK owned or controlled by a single designated person: " + NUMBER),
        (f"verdicts [{scope}]", "OFAC directly listed", "sanctions_verdict_counts.txt", prefix + r"OFAC directly listed: " + NUMBER),
    ]

SPECS += [
    ("person matching", "OFAC person edges, dob_match after", "person_matching.txt", r"\[OFAC SDN\] dob_match edges after, total \(edges / persons\): (\d+ / \d+)"),
    ("person matching", "UK person edges, dob_match after", "person_matching.txt", r"\[UK list\] dob_match edges after, total \(edges / persons\): (\d+ / \d+)"),
    ("person matching", "hand-check set", "person_matching.txt", r"^hand-check: (.*)"),
    ("transfers", "cases at any lag", "post_designation_transfers.txt", r"context: " + NUMBER + r" cases at any lag"),
    ("transfers", "cases within 30 days", "post_designation_transfers.txt", r"^window 30 days: " + NUMBER + r" cases"),
    ("transfers", "cases within 90 days", "post_designation_transfers.txt", r"^window 90 days: " + NUMBER + r" cases"),
    ("transfers", "cases within 180 days", "post_designation_transfers.txt", r"^window 180 days: " + NUMBER + r" cases"),
    ("transfers", "live hand-check", "post_designation_transfers.txt", r"hand-check on the live Companies House PSC pages: (\d+ of \d+) cases confirmed"),
    ("extension", "verdict", "extension_counts.txt", r"^verdict: (\w+)"),
]


def first_match(directory, name, pattern):
    path = directory / name
    if not path.exists():
        return "n/a (file absent)"
    found = re.search(pattern, path.read_text(), re.MULTILINE | re.DOTALL if ".*?" in pattern else re.MULTILINE)
    return found[1] if found else "n/a (line absent)"


def comparable(value):
    try:
        return float(value.replace(",", ""))
    except ValueError:
        return value


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--before", type=Path, default=BEFORE_DIR)
    parser.add_argument("--after", type=Path, default=AFTER_DIR)
    parser.add_argument("--out", type=Path, default=OUTPUT)
    args = parser.parse_args()
    lines = [f"before: {args.before.relative_to(ROOT)} (results/ as of the committed store, 1 Dec)",
             f"after: {args.after.relative_to(ROOT)} (results/ from the rebuilt linkmap.rl)",
             "every row is read from the named results file by scripts/rebuild_diff.py",
             "for the person matching, transfers and extension rows, before is the F3 and F4 test-store run (data/work/f3_test.rl, f4_test.rl) or the earlier extension run, because the committed store had neither step", "",
             "group | number | before | after | changed"]
    changed = 0
    for group, label, name, pattern in SPECS:
        before = first_match(args.before, name, pattern)
        after = first_match(args.after, name, pattern)
        differs = comparable(before) != comparable(after)
        changed += differs
        lines.append(f"{group} | {label} ({name}) | {before} | {after} | {'CHANGED' if differs else 'same'}")
    lines.append("")
    lines.append(f"rows: {len(SPECS)}, changed: {changed}")
    args.out.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
