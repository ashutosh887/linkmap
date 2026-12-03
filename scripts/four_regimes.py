import argparse
import csv
import time
from collections import Counter
from pathlib import Path

import sanctions_verdicts as sv

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
PREFIXES = ("ofac", "uk", "eu", "un")
NONE_LABEL = {"ofac": "not blocked", "uk": "not owned or controlled", "eu": "not owned or controlled", "un": "not owned or controlled"}
SETTLED = {"ofac": "blocked", "uk": "owned or controlled", "eu": "owned or controlled", "un": "owned or controlled"}


def all_rows(database):
    ofac_rows, uk_rows = sv.store_wide_rows(database)
    rows = {"ofac": ofac_rows, "uk": uk_rows}
    for prefix in ("eu", "un"):
        rows[prefix] = {row["number"]: row for row in sv.run(database, sv.load_statement(f"{prefix}_owned_or_controlled_all"))}
    return rows


def views(rows, number, scope):
    return {"ofac": sv.ofac_view(rows["ofac"].get(number), scope), "uk": sv.uk_view(rows["uk"].get(number), scope),
            "eu": sv.regime_view(rows["eu"].get(number), scope), "un": sv.regime_view(rows["un"].get(number), scope)}


def label(prefix, view):
    return view["verdict"] if view else NONE_LABEL[prefix]


def directly(prefix, view):
    if not view:
        return False
    return bool(view.get("directly_designated") if prefix == "uk" else view.get("directly_listed"))


def summary(rows, scope):
    numbers = sorted(set().union(*(rows[p] for p in PREFIXES)))
    combined = [(n, views(rows, n, scope)) for n in numbers]
    combined = [(n, v) for n, v in combined if any(v.values())]
    lines = [f"[{scope}] companies with a verdict under at least one regime: {len(combined)}"]
    for prefix in PREFIXES:
        settled = sum(1 for _, v in combined if v[prefix] and v[prefix]["verdict"] == SETTLED[prefix])
        possible = sum(1 for _, v in combined if v[prefix] and v[prefix]["verdict"] != SETTLED[prefix])
        lines.append(f"[{scope}] {prefix.upper()} {SETTLED[prefix]}: {settled}; possible only: {possible}")
    patterns = Counter(tuple(int(bool(v[p]) and v[p]["verdict"] == SETTLED[p]) for p in PREFIXES) for _, v in combined)
    lines.append(f"[{scope}] settled-verdict patterns (OFAC,UK,EU,UN; 1 = blocked or owned or controlled):")
    lines += [f"[{scope}]     {''.join(map(str, key))}: {count}" for key, count in sorted(patterns.items(), key=lambda item: (-item[1], item[0]))]
    all_four = patterns.get((1, 1, 1, 1), 0)
    split = sum(count for key, count in patterns.items() if 0 < sum(key) < 4)
    lines.append(f"[{scope}] all four regimes settled: {all_four}; regimes disagree: {split}")
    eu_not_uk = [n for n, v in combined if v["eu"] and v["eu"]["verdict"] == SETTLED["eu"] and not (v["uk"] and v["uk"]["verdict"] == SETTLED["uk"])]
    lines.append(f"[{scope}] EU owned or controlled but UK not (aggregation or EU-only listing): {len(eu_not_uk)}")
    eu_only_listing = [n for n, v in combined if v["eu"] and v["eu"]["verdict"] == SETTLED["eu"] and not any(v[p] for p in ("ofac", "uk", "un"))]
    lines.append(f"[{scope}] EU owned or controlled with no verdict under OFAC, UK or UN: {len(eu_only_listing)}")
    un_reached = [n for n, v in combined if v["un"]]
    lines.append(f"[{scope}] UN verdict of any kind: {len(un_reached)}")
    return lines, combined


def tsv(combined, path):
    with path.open("w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(["number", "name", *[f"{p}_verdict" for p in PREFIXES], *[f"{p}_directly_listed" for p in PREFIXES]])
        for number, v in combined:
            name = next((x["name"] for x in v.values() if x), "") or ""
            writer.writerow([number, name, *[label(p, v[p]) for p in PREFIXES], *[str(directly(p, v[p])).lower() for p in PREFIXES]])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--counts-file", type=Path, default=RESULTS / "four_regime_counts.txt")
    parser.add_argument("--tsv-file", type=Path, default=RESULTS / "four_regime_verdicts.tsv")
    args = parser.parse_args()
    started = time.time()
    rows = all_rows(args.database)
    loaded = sv.regimes_loaded(args.database)
    lines = [f"store: {args.database.name}", f"lists loaded: OFAC true, UK true, EU {str(loaded['eu']).lower()}, UN {str(loaded['un']).lower()}", f"rule OFAC: {sv.OFAC_RULE}", f"rule UK: {sv.UK_RULE}", f"rule EU: {sv.EU_RULE}", f"rule UN: {sv.UN_RULE}",
             "blockers: registration-number matches and strong name matches (one list entry for the name, a primary name, 2 or more tokens); "
             "person blockers are name leads unless match_strength is dob_match"]
    for scope in sv.SCOPES:
        scope_lines, combined = summary(rows, scope)
        lines += scope_lines
        if scope == "all-blockers":
            tsv(combined, args.tsv_file)
    lines.append(f"seconds: {time.time() - started:.0f}")
    args.counts_file.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
