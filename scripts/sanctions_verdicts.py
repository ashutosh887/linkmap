import argparse
import csv
import json
import os
import subprocess
import sys
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
QUERIES = ROOT / "queries"
RESULTS = ROOT / "results"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
OFAC_QUERY = "ofac_50"
UK_QUERY = "uk_owned_or_controlled"
OFAC_RULE = ("OFAC 50 Percent Rule: entities owned 50 percent or more, in the aggregate, directly or indirectly, "
             "by one or more blocked persons are themselves blocked. https://ofac.treasury.gov/faqs/topic/1521")
UK_RULE = ("OFSI general guidance 4.1: an entity is owned or controlled when the person holds (directly or indirectly) more than 50% "
           "of the shares or voting rights, has the right to appoint or remove a majority of the board of directors, or it is reasonable "
           "to expect the person would be able to ensure the affairs of the entity are conducted in accordance with the person's wishes. "
           "OFSI 4.1.4: \"OFSI would not simply aggregate different designated persons\u2019 holdings in a company, unless, for example, "
           "the shares or rights are subject to a joint arrangement between the designated parties or one party controls the rights of another.\" "
           "https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance")
EU_RULE = ("EU Best Practices for the effective implementation of restrictive measures (Council doc. 11623/24, 3 July 2024), "
           "para 63: ownership is \"the possession of 50% or more of the proprietary rights of an entity or having majority interest in it\", and "
           "\"the aggregated ownership of the entity should, also be taken into account\"; para 64: control includes the right to appoint or remove "
           "a majority of the board, a majority of voting rights, or a dominant influence. https://data.consilium.europa.eu/doc/document/ST-11623-2024-INIT/en/pdf")
UN_RULE = ("UN Security Council asset freezes reach the listed party and what it owns or controls, directly or indirectly, but the Council sets no percentage. "
           "LinkMap applies the EU test above (50% or more in aggregate, or control) to parties on the UN Security Council Consolidated List, "
           "because the EU carries UN listings into EU law and applies its own ownership test to them. "
           "https://main.un.org/securitycouncil/en/content/un-sc-consolidated-list")
REGIME_QUERIES = {"eu": "eu_owned_or_controlled", "un": "un_owned_or_controlled"}
REGIME_NAMES = {"eu": "EU", "un": "UN"}
SCOPES = ("all-blockers", "company-blockers-only", "company-and-dob-matched-person-blockers")


def run(database, statement, parameters=None):
    command = [RELATE, "--database", str(database), "--read-only", "--mode", "jsonl", "--timeout", "600000"]
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def load_statement(name):
    return (QUERIES / f"{name}.cypher").read_text()


def in_scope(blocker, scope):
    if scope == "all-blockers" or blocker.get("kind") == "Company":
        return True
    return scope == "company-and-dob-matched-person-blockers" and bool(blocker.get("dob_match"))


def cap(value):
    return 100.0 if value > 100 else value


def ofac_view(row, scope="all-blockers"):
    if row is None:
        return None
    blockers = sorted((b for b in row["blockers"] if in_scope(b, scope)), key=lambda b: b["name"])
    if not blockers:
        return None
    lo = cap(sum(b["lo_pct"] for b in blockers))
    hi = cap(sum(b["hi_pct"] for b in blockers))
    if hi < 50:
        return None
    return {"number": row["number"], "name": row["name"], "lo_pct": lo, "hi_pct": hi,
            "verdict": "blocked" if lo >= 50 else "possibly blocked",
            "directly_listed": row["directly_listed"], "blockers": blockers,
            "largest_single_lo": max(b["lo_pct"] for b in blockers)}


def uk_view(row, scope="all-blockers"):
    if row is None:
        return None
    blockers = sorted((b for b in row["blockers"] if in_scope(b, scope)), key=lambda b: b["name"])
    owned = any(b["holds_over_50"] for b in blockers)
    possible = any(b["may_hold_over_50"] for b in blockers)
    controlled = any(b["controls"] for b in blockers)
    if not (possible or controlled):
        return None
    verdict = "owned or controlled" if owned or controlled else "possibly owned"
    return {"number": row["number"], "name": row["name"], "verdict": verdict, "owned": owned, "possible": possible,
            "controlled": controlled, "directly_designated": row["directly_designated"], "blockers": blockers}


def regime_view(row, scope="all-blockers"):
    if row is None:
        return None
    blockers = sorted((b for b in row["blockers"] if in_scope(b, scope)), key=lambda b: b["name"])
    if not blockers:
        return None
    lo = cap(sum(b["lo_pct"] for b in blockers))
    hi = cap(sum(b["hi_pct"] for b in blockers))
    controlled = any(b["controls"] for b in blockers)
    if hi < 50 and not controlled:
        return None
    verdict = "owned or controlled" if lo >= 50 or controlled else "possibly owned"
    return {"number": row["number"], "name": row["name"], "verdict": verdict, "lo_pct": lo, "hi_pct": hi,
            "owned": lo >= 50, "possible": hi >= 50, "controlled": controlled,
            "directly_listed": row["directly_listed"], "blockers": blockers,
            "largest_single_lo": max(b["lo_pct"] for b in blockers)}


def basis(blocker):
    if blocker.get("blocked_by_rule"):
        return "not listed, itself owned or controlled by listed parties"
    if blocker.get("exact_id"):
        return "registration number"
    if blocker.get("kind") != "Person":
        return "name match"
    return "name + DOB month/year match, to review" if blocker.get("dob_match") else "name lead"


def describe_path(path):
    return " > ".join(str(name) for name in path)


def describe_ofac(view):
    if view is None:
        return "OFAC: no stake held by a listed party through OWNS chains of up to 6 hops"
    lines = [f"OFAC: {view['verdict']}, aggregate {view['lo_pct']:.2f}% to {view['hi_pct']:.2f}% "
             f"(50% or more in aggregate); directly listed: {view['directly_listed']}"]
    for blocker in view["blockers"]:
        lines.append(f"    {blocker['name']} [{blocker.get('kind', '?')}, {basis(blocker)}]: "
                     f"{blocker['lo_pct']:.2f}% to {blocker['hi_pct']:.2f}% over {blocker['chains']} chain(s)")
        lines += [f"        {describe_path(path)}" for path in sorted(blocker.get("paths", []), key=describe_path)]
    return "\n".join(lines)


def describe_uk(view, ofac):
    if view is None:
        if ofac is not None and ofac["verdict"] == "blocked" and ofac["largest_single_lo"] <= 50:
            return (f"UK: not owned or controlled by any one designated person. The largest single holding is "
                    f"{ofac['largest_single_lo']:.2f}% and there is no control limb; OFAC adds separate holdings together, "
                    "OFSI 4.1.4 does not.")
        return "UK: no UK-designated person holds more than 50% or controls this company"
    lines = [f"UK: {view['verdict']} (more than 50% held by one designated person, or control); "
             f"directly designated: {view['directly_designated']}"]
    for blocker in view["blockers"]:
        parts = []
        if blocker["holds_over_50"]:
            parts.append(f"holds {blocker['lo_pct']:.2f}% to {blocker['hi_pct']:.2f}%, more than 50% for certain")
        elif blocker["may_hold_over_50"]:
            parts.append(f"may hold more than 50% ({blocker['lo_pct']:.2f}% to {blocker['hi_pct']:.2f}%)")
        parts += sorted(set(blocker["control_basis"]))
        lines.append(f"    {blocker['name']} [{blocker.get('kind', '?')}, {basis(blocker)}]: {'; '.join(parts)}")
        lines += [f"        {describe_path(path)}" for path in sorted(blocker["paths"], key=describe_path) if len(path) > 1]
    return "\n".join(lines)


NOT_LOADED = {"eu": "EU: the EU list is not loaded in this store; run scripts/expand_store.sh",
              "un": "UN: the UN list is not loaded in this store. The UN terms of use do not allow redistribution, so the committed store leaves it out; "
                    "add it locally with REGIMES=eu,un scripts/expand_store.sh"}


def describe_regime(prefix, view, loaded=True):
    name = REGIME_NAMES[prefix]
    if not loaded:
        return NOT_LOADED[prefix]
    if view is None:
        return f"{name}: no {name}-listed party holds 50% or more in aggregate or controls this company"
    lines = [f"{name}: {view['verdict']}, aggregate {view['lo_pct']:.2f}% to {view['hi_pct']:.2f}% "
             f"(50% or more in aggregate, or control); directly listed: {view['directly_listed']}"]
    for blocker in view["blockers"]:
        parts = [f"{blocker['lo_pct']:.2f}% to {blocker['hi_pct']:.2f}% over {blocker['chains']} chain(s)"]
        parts += sorted(set(blocker["control_basis"]))
        lines.append(f"    {blocker['name']} [{blocker.get('kind', '?')}, {basis(blocker)}]: {'; '.join(parts)}")
        lines += [f"        {describe_path(path)}" for path in sorted(blocker["paths"], key=describe_path)]
    return "\n".join(lines)


def render_four(ofac, uk, eu, un, loaded=None):
    loaded = loaded or {"eu": True, "un": True}
    return "\n".join([describe_ofac(ofac), describe_uk(uk, ofac), describe_regime("eu", eu, loaded["eu"]), describe_regime("un", un, loaded["un"])])


def regimes_loaded(database):
    return run(database, load_statement("regimes_loaded"))[0]


def regime_verdicts(database, number):
    views = {}
    for prefix, query in REGIME_QUERIES.items():
        rows = run(database, load_statement(query), {"number": number})
        views[prefix] = regime_view(rows[0] if rows else None)
    return views


def company_verdicts(database, number):
    ofac_rows = run(database, load_statement(OFAC_QUERY), {"number": number})
    uk_rows = run(database, load_statement(UK_QUERY), {"number": number})
    return ofac_view(ofac_rows[0] if ofac_rows else None), uk_view(uk_rows[0] if uk_rows else None)


def render(ofac, uk):
    return "\n".join([describe_ofac(ofac), describe_uk(uk, ofac)])


def scoped(statement, scope):
    head, rest = statement.split("\nWHERE (", 1)
    if scope == "all-blockers":
        return statement
    if scope == "company-blockers-only":
        return head.replace("MATCH (blocker)-", "MATCH (blocker:Company)-", 1) + "\nWHERE (" + rest
    return head + "\nWHERE (blocker:Company OR l.match_strength = 'dob_match') AND (" + rest


def scoped_rows(database, name, scope):
    return {row["number"]: row for row in run(database, scoped(load_statement(name), scope))}


def store_wide_rows(database, scope="all-blockers"):
    return scoped_rows(database, "ofac_50_blockers_all", scope), scoped_rows(database, "uk_owned_or_controlled_all", scope)


def combine(ofac_rows, uk_rows, scope):
    combined = []
    for number in sorted(set(ofac_rows) | set(uk_rows)):
        ofac = ofac_view(ofac_rows.get(number), scope)
        uk = uk_view(uk_rows.get(number), scope)
        if ofac or uk:
            combined.append((number, ofac, uk))
    return combined


def ofac_label(view):
    return view["verdict"] if view else "not blocked"


def uk_label(view):
    return view["verdict"] if view else "not owned or controlled"


def count_lines(scope, combined):
    lines = [f"[{scope}] companies with a verdict under either regime: {len(combined)}"]
    crosstab = {}
    for _, ofac, uk in combined:
        key = (ofac_label(ofac), uk_label(uk))
        crosstab[key] = crosstab.get(key, 0) + 1
    for (ofac_text, uk_text), count in sorted(crosstab.items()):
        lines.append(f"[{scope}] OFAC {ofac_text} / UK {uk_text}: {count}")
    ofac_blocked = [item for item in combined if item[1] and item[1]["verdict"] == "blocked"]
    uk_owned = [item for item in combined if item[2] and item[2]["verdict"] == "owned or controlled"]
    lines += [
        f"[{scope}] OFAC blocked (aggregate lo >= 50): {len(ofac_blocked)}",
        f"[{scope}] UK owned or controlled by a single designated person: {len(uk_owned)}",
        f"[{scope}] OFAC blocked and UK not owned or controlled: {sum(1 for _, o, u in ofac_blocked if not u or u['verdict'] != 'owned or controlled')}",
        f"[{scope}] OFAC blocked and UK owned or controlled: {sum(1 for _, o, u in ofac_blocked if u and u['verdict'] == 'owned or controlled')}",
        f"[{scope}] UK owned or controlled and OFAC not blocked: {sum(1 for _, o, u in uk_owned if not o or o['verdict'] != 'blocked')}",
        f"[{scope}] OFAC blocked only by aggregation (no single OFAC blocker has lo above 50): "
        f"{sum(1 for _, o, _u in ofac_blocked if o['largest_single_lo'] <= 50)}",
        f"[{scope}] OFAC directly listed: {sum(1 for _, o, _u in combined if o and o['directly_listed'])}",
        f"[{scope}] UK owned or controlled through the control limb: {sum(1 for _, _o, u in combined if u and u['controlled'])}",
    ]
    return lines


def tsv_rows(combined):
    for number, ofac, uk in combined:
        name = (ofac or uk)["name"] or ""
        yield [number, name,
               ofac_label(ofac), f"{ofac['lo_pct']:.2f}" if ofac else "", f"{ofac['hi_pct']:.2f}" if ofac else "",
               " | ".join(describe_path(p) for b in (ofac["blockers"] if ofac else []) for p in sorted(b["paths"], key=describe_path)),
               uk_label(uk), "; ".join(sorted({basis for b in (uk["blockers"] if uk else []) for basis in b["control_basis"]})),
               " | ".join(describe_path(p) for b in (uk["blockers"] if uk else []) for p in sorted(b["paths"], key=describe_path) if len(p) > 1)]


def store_wide(database, counts_file=RESULTS / "sanctions_verdict_counts.txt", tsv_file=RESULTS / "sanctions_verdicts.tsv"):
    lines = [f"rule OFAC: {OFAC_RULE}", f"rule UK: {UK_RULE}",
             "UK limbs: more than 50% held by one designated person, counting in full the stakes of entities that person holds more than 50% of or can appoint the board of (UK sanctions regulations, Schedule on ownership and control), never adding two designated persons together; "
             "control limb = a direct edge with right to appoint or remove directors, significant influence or control, or voting rights over 50%; "
             "PSC share bands have an exclusive lower bound at 25 and 50, so the 50-to-75 band counts as more than 50%",
             "blockers: registration-number matches and strong name matches; Person blockers are name-only leads unless the edge has match_strength dob_match (name plus birth month and year agree with the list), which is still a match to review",
             "scopes: all-blockers; company-blockers-only (no person blockers); company-and-dob-matched-person-blockers (persons only where birth month and year agree)"]
    for scope in SCOPES:
        ofac_rows, uk_rows = store_wide_rows(database, scope)
        combined = combine(ofac_rows, uk_rows, scope)
        lines += count_lines(scope, combined)
        if scope == "all-blockers":
            RESULTS.mkdir(exist_ok=True)
            with open(tsv_file, "w", newline="") as handle:
                writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
                writer.writerow(["number", "name", "ofac_verdict", "ofac_lo_pct", "ofac_hi_pct", "ofac_paths",
                                 "uk_verdict", "uk_control_basis", "uk_paths"])
                writer.writerows(tsv_rows(combined))
    counts_file.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("number", nargs="?")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--four", action="store_true")
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--counts-file", type=Path, default=RESULTS / "sanctions_verdict_counts.txt")
    parser.add_argument("--tsv-file", type=Path, default=RESULTS / "sanctions_verdicts.tsv")
    args = parser.parse_args()
    if args.all:
        store_wide(args.database, args.counts_file, args.tsv_file)
    elif args.number:
        number = args.number.zfill(8) if args.number.isdigit() else args.number.upper()
        ofac, uk = company_verdicts(args.database, number)
        if args.four:
            views = regime_verdicts(args.database, number)
            print(f"{number}\n{render_four(ofac, uk, views['eu'], views['un'], regimes_loaded(args.database))}")
        else:
            print(f"{number}\n{render(ofac, uk)}")
    else:
        sys.exit("give a company number or --all")


if __name__ == "__main__":
    main()
