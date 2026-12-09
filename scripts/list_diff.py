import argparse
import csv
import hashlib
import json
import os
import shutil
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import relate

from build_graph import person_normalised
from build_sanctions import TYPE_NAMES, clean, normalise, uk_numbers_in_remarks
from build_uk_sanctions import KINDS, designation_names, registration_numbers
from forecast_lists import SOURCES, download
from person_matching import format_dobs, parse_uk_dob, sdn_dobs, status_clause
import sanctions_verdicts
from ofac50 import STRONG

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
OUTPUT = ROOT / "results" / "list_diff.txt"
CACHE = ROOT / "data" / "work" / "forecast_lists"
STORE_LISTS = {"ofac_sdn": ROOT / "data" / "raw" / "sdn.csv", "ofac_alt": ROOT / "data" / "raw" / "alt.csv",
               "uk": ROOT / "data" / "raw" / "uk_sanctions" / "UK-Sanctions-List.xml"}
SCREENS = {"ofac": (ROOT / "queries" / "ofac_50_all.cypher").read_text(),
           "uk": (ROOT / "queries" / "uk_owned_or_controlled_all.cypher").read_text()}
REGIMES = {"ofac": {"relationship": "LISTED_AS", "label": "Sanctioned", "key": "sdn_id", "list": "OFAC SDN"},
           "uk": {"relationship": "UK_LISTED_AS", "label": "UKDesignated", "key": "uk_id", "list": "UK Sanctions List"}}
COMPANY_BY_NUMBER = "MATCH (c:Company) WHERE c.number IN $numbers RETURN id(c) AS id, c.number AS number, c.name AS name"
COMPANY_BY_NAME = ("CALL db.index.fulltext.queryNodes('company_name', $query) YIELD node "
                   "RETURN id(node) AS id, node.number AS number, node.name AS name")
PERSON_BY_KEY = "MATCH (p:Person) WHERE p.key IN $keys RETURN id(p) AS id, p.name AS name, p.birth_year AS year, p.birth_month AS month"


def ofac_entries(sdn_path, alt_path):
    entries = {}
    with open(sdn_path, newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) < 12 or not row[0].strip().isdigit():
                continue
            kind = TYPE_NAMES.get(row[2].strip().lower() if row[2].strip() != "-0-" else "-0-")
            if kind is None:
                continue
            name = clean(row[1])
            entries[row[0].strip()] = {
                "id": row[0].strip(), "kind": kind, "name": name, "programs": clean(row[3]).replace(";", "|"),
                "names": [(normalise(name, kind), False)],
                "numbers": sorted({number for number, _ in uk_numbers_in_remarks(row[11])}) if kind == "entity" else [],
                "dobs": sorted(set(sdn_dobs(row[11]))) if kind == "individual" else []}
    with open(alt_path, newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            entry = entries.get(row[0].strip()) if len(row) >= 4 else None
            if entry and clean(row[3]):
                entry["names"].append((normalise(clean(row[3]), entry["kind"]), True))
    return entries


def uk_entries(xml_path):
    entries = {}
    for designation in ET.parse(xml_path).getroot().findall("Designation"):
        kind = KINDS.get((designation.findtext("IndividualEntityShip") or "").strip())
        if kind is None:
            continue
        unique = designation.findtext("UniqueID").strip()
        names = designation_names(designation)
        primary = next((text for text, is_primary in names if is_primary), names[0][0] if names else "")
        dobs = {parse_uk_dob(node.text) for node in designation.iter("DOB")} if kind == "individual" else set()
        entries[unique] = {
            "id": unique, "kind": kind, "name": primary, "programs": (designation.findtext("RegimeName") or "").strip(),
            "names": [(normalise(text, "entity"), not is_primary) for text, is_primary in names],
            "numbers": [number for number, _ in registration_numbers(designation)] if kind == "entity" else [],
            "dobs": sorted(d for d in dobs if d)}
    return entries


def fingerprint(entry):
    return (entry["kind"], tuple(sorted(set(entry["names"]))), tuple(entry["numbers"]), tuple(entry["dobs"]))


def name_index(entries):
    index = defaultdict(lambda: defaultdict(set))
    for entry in entries.values():
        for normalised, _ in entry["names"]:
            if normalised:
                index[entry["kind"]][normalised].add(entry["id"])
    return index


def load_lists(paths):
    return {"ofac": ofac_entries(paths["ofac_sdn"], paths["ofac_alt"]), "uk": uk_entries(paths["uk"])}


def file_sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def describe_paths(label, paths, lists):
    lines = [f"{label}:"]
    for name, path in paths.items():
        lines.append(f"  {name}: {display(path)}, sha256 {file_sha256(path)[:16]}")
    uk_date = (ET.parse(paths["uk"]).getroot().findtext("DateGenerated") or "").strip()
    lines.append(f"  entries: OFAC SDN {len(lists['ofac'])} (entities and individuals), UK {len(lists['uk'])} "
                 f"(entities and individuals; UK list DateGenerated {uk_date})")
    return lines


def display(path):
    try:
        return str(Path(path).resolve().relative_to(ROOT))
    except ValueError:
        return str(path)


def diff(before, after):
    added = sorted(set(after) - set(before), key=sort_key)
    removed = sorted(set(before) - set(after), key=sort_key)
    changed = sorted((key for key in set(before) & set(after) if fingerprint(before[key]) != fingerprint(after[key])), key=sort_key)
    return added, removed, changed


def sort_key(key):
    return (len(key), key)


def fulltext_query(normalised):
    return " AND ".join(f'"{token}"' for token in normalised.split())


def matches(connection, entry, index, new_names=None):
    found = []
    wanted = [(n, alias) for n, alias in entry["names"] if n and (new_names is None or n in new_names)]
    if entry["kind"] == "entity":
        numbers = entry["numbers"] if new_names is None else [n for n in entry["numbers"] if n in new_names]
        rows = list(connection.execute(COMPANY_BY_NUMBER, {"numbers": numbers})) if numbers else []
        exact = {row["number"] for row in rows}
        for row in rows:
            found.append({"node": row["id"], "party": f"{row['name']} ({row['number']})", "kind": "Company",
                          "exact_id": True, "candidates": 1, "alias_only": False, "normalised_name": normalise(row["name"] or "", "entity"),
                          "method": "registration-number", "match_strength": "registration_number"})
        for normalised in {n for n, _ in wanted if len(n.split()) >= 2}:
            alias_only = all(alias for n, alias in wanted if n == normalised)
            for row in connection.execute(COMPANY_BY_NAME, {"query": fulltext_query(normalised)}):
                if row["number"] in exact or normalise(row["name"] or "", "entity") != normalised:
                    continue
                found.append({"node": row["id"], "party": f"{row['name']} ({row['number']})", "kind": "Company",
                              "exact_id": False, "candidates": len(index["entity"][normalised]), "alias_only": alias_only,
                              "normalised_name": normalised, "method": "exact-normalised-name", "match_strength": "name_only"})
        return found
    months = sorted({ym for first, last, precise in entry["dobs"] if precise for ym in range(first, last + 1)})
    for normalised in {n for n, _ in wanted if len(n.split()) >= 2}:
        alias_only = all(alias for n, alias in wanted if n == normalised)
        keys = [f"{normalised.lower()}|{ym // 12}|{ym % 12 + 1}" for ym in months]
        for row in connection.execute(PERSON_BY_KEY, {"keys": keys}) if keys else []:
            if person_normalised(row["name"]) != normalised:
                continue
            found.append({"node": row["id"], "party": f"{row['name']} (born {row['month']:02d}/{row['year']})", "kind": "Person",
                          "exact_id": False, "candidates": len(index["individual"][normalised]), "alias_only": alias_only,
                          "normalised_name": normalised, "method": "name-only", "match_strength": None})
    return found


def changed_names(before, after):
    old = {n for n, _ in before["names"]} | set(before["numbers"])
    return {n for n, _ in after["names"] if n not in old} | {n for n in after["numbers"] if n not in old}


def listed_edges(connection, regime, list_id):
    spec = REGIMES[regime]
    statement = (f"MATCH (party)-[l:{spec['relationship']}]->(s:{spec['label']} {{{spec['key']}: $id}}) "
                 "RETURN id(l) AS rel, CASE WHEN party:Company THEN party.name + ' (' + party.number + ')' ELSE party.name END AS party, "
                 f"labels(party)[0] AS kind, l.method AS method, l.match_strength AS strength, l.candidates AS candidates, "
                 f"l.alias_only AS alias_only, {STRONG} AS strong")
    return list(connection.execute(statement, {"id": list_id}))


def add_entry(connection, regime, entry, edges):
    spec = REGIMES[regime]
    entry_node = connection.execute(
        f"CREATE (s:{spec['label']} {{{spec['key']}: $id, name: $name, type: $kind, programs: $programs, dob_ranges: $dobs, whatif: true}}) "
        "RETURN id(s) AS id", {"id": entry["id"], "name": entry["name"], "kind": entry["kind"], "programs": entry["programs"],
                                "dobs": format_dobs(entry["dobs"])}).single()["id"]
    for edge in edges:
        connection.execute(
            f"MATCH (party), (s) WHERE id(party) = $party AND id(s) = $entry "
            f"CREATE (party)-[:{spec['relationship']} {{exact_id: $exact_id, candidates: $candidates, alias_only: $alias_only, "
            "normalised_name: $normalised_name, method: $method, match_strength: $match_strength, confidence: 'whatif', "
            "country_conflict: false, whatif: true}]->(s)",
            {"party": edge["node"], "entry": entry_node, **{key: edge[key] for key in
             ("exact_id", "candidates", "alias_only", "normalised_name", "method", "match_strength")}})
    connection.execute(f"MATCH (p:Person)-[l:{spec['relationship']}]->(s:{spec['label']}) WHERE id(s) = $entry "
                       f"{status_clause('s')} SET l.match_strength = strength, l.name_lead = strength <> 'dob_match'", {"entry": entry_node})
    connection.execute(f"MATCH (:Person)-[l:{spec['relationship']}]->(s) WHERE id(s) = $entry AND l.match_strength = 'dob_conflict' DELETE l",
                       {"entry": entry_node})
    return list(connection.execute(
        f"MATCH (party)-[l:{spec['relationship']}]->(s) WHERE id(s) = $entry "
        "RETURN CASE WHEN party:Company THEN party.name + ' (' + party.number + ')' ELSE party.name END AS party, "
        f"l.match_strength AS strength, l.candidates AS candidates, l.alias_only AS alias_only, {STRONG} AS strong", {"entry": entry_node}))


def remove_entry(connection, regime, list_id):
    spec = REGIMES[regime]
    connection.execute(f"MATCH ()-[l:{spec['relationship']}]->(s:{spec['label']} {{{spec['key']}: $id}}) DELETE l", {"id": list_id})


def screen(connection, regime):
    rows = connection.execute(SCREENS[regime])
    if regime == "ofac":
        return {row["number"]: row for row in rows if row["confirmed"]}
    views = (sanctions_verdicts.uk_view(row) for row in rows)
    return {view["number"]: view for view in views if view and view["verdict"] == "owned or controlled"}


def plan(regime, before, after, index_after, connection, removed_only_from_store):
    added, removed, changed = diff(before, after)
    actions = {"added": [], "removed": [], "changed": []}
    for key in added:
        actions["added"].append((after[key], matches(connection, after[key], index_after)))
    for key in changed:
        fresh = changed_names(before[key], after[key])
        actions["changed"].append((after[key], matches(connection, after[key], index_after, fresh) if fresh else []))
    for key in removed:
        actions["removed"].append((before[key], listed_edges(connection, regime, key) if removed_only_from_store(key) else []))
    return actions


def apply(connection, regime, actions):
    applied = {"added": [], "removed": [], "changed": []}
    for kind in ("added", "changed"):
        for entry, edges in actions[kind]:
            if edges:
                applied[kind].append((entry, add_entry(connection, regime, entry, edges)))
    for entry, edges in actions["removed"]:
        remove_entry(connection, regime, entry["id"])
        if edges:
            applied["removed"].append((entry, edges))
    return applied


def verdict_line(regime, row):
    if regime == "ofac":
        return f"{row['number']} {row['name']}: {row['lo_pct']:.2f}% to {row['hi_pct']:.2f}%, {'on a list itself' if row['directly_listed'] else 'on no list'}"
    reason = "controlled" if row["controlled"] and not row["owned"] else "owned over 50%"
    return f"{row['number']} {row['name']}: {reason}, {'designated itself' if row['directly_designated'] else 'not designated itself'}"


def summarise_actions(regime, actions, applied):
    spec = REGIMES[regime]
    lines = [f"{spec['list']}: entries added {len(actions['added'])}, removed {len(actions['removed'])}, "
             f"changed {len(actions['changed'])}"]
    for kind, verb in (("added", "added"), ("removed", "removed"), ("changed", "changed")):
        for entry, _ in actions[kind][:40]:
            lines.append(f"  {verb}: {spec['list']} {entry['id']} {entry['name']} ({entry['kind']}{', ' + entry['programs'] if entry['programs'] else ''})")
        if len(actions[kind]) > 40:
            lines.append(f"  {verb}: and {len(actions[kind]) - 40} more")
    matched = [(kind, entry, edge) for kind in ("added", "changed", "removed") for entry, edges in applied[kind] for edge in edges]
    lines.append(f"  parties in the store matched to these entries: {len(matched)}")
    for kind, entry, edge in matched:
        how = edge.get("strength") or edge.get("method")
        lines.append(f"    {kind} {spec['list']} {entry['id']} -> {edge['party']} [{how}, list candidates {edge['candidates']}, "
                     f"alias only: {'yes' if edge['alias_only'] else 'no'}; {'strong' if edge['strong'] else 'weak, not used as a blocker'}]")
    return lines


def run(args):
    started = time.perf_counter()
    day = args.day or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    today_paths = {name: download(name, SOURCES[name], day) for name in ("ofac_sdn", "ofac_alt", "uk")} if not args.today_dir else \
        {name: Path(args.today_dir) / name for name in ("ofac_sdn", "ofac_alt", "uk")}
    store_paths = STORE_LISTS if not args.store_lists else {name: Path(args.store_lists) / name for name in ("ofac_sdn", "ofac_alt", "uk")}
    base_paths = store_paths if not args.since else {name: CACHE / args.since / name for name in ("ofac_sdn", "ofac_alt", "uk")}
    store_lists = load_lists(store_paths)
    base_lists = store_lists if not args.since else load_lists(base_paths)
    today_lists = load_lists(today_paths)
    lines = [f"list diff: which companies in the store become blocked or unblocked between two days' OFAC SDN and UK Sanctions Lists",
             f"run: {datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}, store {display(args.database)}",
             "method: each list is parsed with the store's own parsers (scripts/build_sanctions.py, build_uk_sanctions.py, person_matching.py); "
             "entries are compared by list id (OFAC ent_num, UK UniqueID); an added entry is matched to store parties by the store's strong rule: "
             "a UK company number in the entry, or an exact normalised name of 2 or more tokens (companies), or an exact normalised name with a "
             "precise birth month and year inside the entry's date of birth (persons, looked up by the Person key index); the candidate count is "
             "taken from the newer list; a removed entry drops every store edge to it; a changed entry (same id, new names, numbers or birth dates) "
             "adds matches for the new data only. The edits run inside one relate-db transaction on a copy of the store, the store's own "
             "screens (queries/ofac_50_all.cypher, queries/uk_owned_or_controlled_all.cypher) run before and after, and the transaction is rolled back.",
             "not rerun for new matches: the nationality guard (scripts/nationality_check.py), the common-name guard (scripts/common_name_guard.py), "
             "the OFAC country guard and the first-and-last-name rule (scripts/middle_name_match.py); a newly matched person or company is listed "
             "below so a reviewer can check it."]
    lines += describe_paths(f"older lists ({'the lists the store was built from' if not args.since else 'saved snapshot of ' + args.since})", base_paths, base_lists)
    lines += describe_paths(f"newer lists ({'downloaded ' + day if not args.today_dir else 'from ' + display(args.today_dir)})", today_paths, today_lists)
    work = Path(tempfile.mkdtemp()) / "list_diff.rl"
    shutil.copy(args.database, work)
    connection = relate.connect(str(work))
    results = {}
    try:
        connection.autocommit = False
        for regime in ("ofac", "uk"):
            in_store = set(store_lists[regime])
            to_base = plan(regime, store_lists[regime], base_lists[regime], name_index(base_lists[regime]), connection, in_store.__contains__)
            apply(connection, regime, to_base)
            actions = plan(regime, base_lists[regime], today_lists[regime], name_index(today_lists[regime]), connection, lambda key: True)
            touched = any(edges for kind in actions.values() for _, edges in kind)
            before = screen(connection, regime) if touched else None
            applied = apply(connection, regime, actions)
            after = screen(connection, regime) if touched else None
            results[regime] = (actions, applied, before, after)
        connection.rollback()
        connection.autocommit = True
        leftover = connection.execute("MATCH (s) WHERE s.whatif = true RETURN count(s) AS n").single()["n"]
    finally:
        connection.close()
        shutil.rmtree(work.parent, ignore_errors=True)
    totals = {"newly": 0, "unblocked": 0}
    for regime, (actions, applied, before, after) in results.items():
        spec = REGIMES[regime]
        lines.append("")
        lines += summarise_actions(regime, actions, applied)
        test = ("blocked under the OFAC 50% rule (aggregate lower bound 50% or more)" if regime == "ofac"
                else "owned or controlled by a UK-designated party (UK test)")
        lines.append(f"  test: {test}")
        if before is None:
            reason = ("no entry was added, removed or changed" if not any(actions.values())
                      else "no added, removed or changed entry matches a party in the store")
            lines.append(f"  newly blocked: 0 ({reason})")
            lines.append(f"  newly unblocked: 0 ({reason})")
            continue
        newly = sorted(set(after) - set(before))
        unblocked = sorted(set(before) - set(after))
        totals["newly"] += len(newly)
        totals["unblocked"] += len(unblocked)
        lines.append(f"  companies that meet it: {len(before)} with the older lists, {len(after)} with the newer lists")
        lines.append(f"  newly blocked: {len(newly)}")
        lines += [f"    {verdict_line(regime, after[number])}" for number in newly]
        lines.append(f"  newly unblocked: {len(unblocked)}")
        lines += [f"    {verdict_line(regime, before[number])}" for number in unblocked]
    lines += ["", f"rolled back: what-if nodes left in the copy after rollback: {leftover}",
              f"total: companies newly blocked {totals['newly']}, newly unblocked {totals['unblocked']}",
              f"took {time.perf_counter() - started:.0f} s"]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


def main():
    parser = argparse.ArgumentParser(description="Companies newly blocked or unblocked by today's OFAC SDN and UK Sanctions List changes.")
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--since", help="compare against the saved snapshot of this day in data/work/forecast_lists/ instead of the store's lists")
    parser.add_argument("--day", help="label for today's download in data/work/forecast_lists/ (default: today, UTC)")
    parser.add_argument("--today-dir", help="read the newer lists (ofac_sdn, ofac_alt, uk) from this directory instead of downloading")
    parser.add_argument("--store-lists", help="the lists the store was built from (ofac_sdn, ofac_alt, uk) if not data/raw/")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    run(parser.parse_args())


if __name__ == "__main__":
    main()
