import argparse
import csv
import hashlib
import json
import random
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict, deque
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

ROOT = Path(__file__).resolve().parent.parent
UK_XML = ROOT / "data" / "raw" / "uk_sanctions" / "UK-Sanctions-List.xml"
COUNTS_FILE = ROOT / "results" / "ceased_edges_counts.txt"
CONFLICTS_FILE = ROOT / "results" / "ceased_before_notified.tsv"
REPORT_FILE = ROOT / "results" / "post_designation_transfers.txt"
QUERY_FILE = ROOT / "queries" / "post_designation_transfers.cypher"
LIVE_SET = ROOT / "evals" / "transfers_live_set.csv"
LIVE_SET_HASH = ROOT / "evals" / "transfers_live_set.sha256"
DEFAULT_DATABASE = ROOT / "linkmap.rl"
SCOPES = ("relevant", "all")
DEFAULT_SCOPE = "relevant"
WINDOWS = (30, 90, 180)
SEED = 887
SAMPLE_SIZE = 10
LISTED_HEADER = [":START_ID(Entity)", ":END_ID(Entity)", "method", "normalised_name",
                 "confidence", "candidates:int", "alias_only:boolean", "exact_id:boolean"]


def use_sources(uk_xml_path, report_dir):
    global UK_XML, COUNTS_FILE, CONFLICTS_FILE
    UK_XML = Path(uk_xml_path)
    COUNTS_FILE = Path(report_dir) / "ceased_edges_counts.txt"
    CONFLICTS_FILE = Path(report_dir) / "ceased_before_notified.tsv"


def designation_dates():
    dates = {}
    for designation in ET.parse(UK_XML).getroot().findall("Designation"):
        raw = (designation.findtext("DateDesignated") or "").strip()
        if raw:
            dates[designation.findtext("UniqueID").strip()] = datetime.strptime(raw, "%d/%m/%Y").date().isoformat()
    return dates


def add_designation_dates(csv_dir):
    path = csv_dir / "ukdesignated.csv"
    with open(path, newline="", encoding="utf-8") as handle:
        table = list(csv.reader(handle))
    header = table[0]
    if "designated_on" in header:
        return 0
    dates = designation_dates()
    position = header.index("uk_id:string")
    table[0] = header + ["designated_on"]
    for row in table[1:]:
        row.append(dates.get(row[position], ""))
    with open(path, "w", newline="", encoding="utf-8") as sink:
        csv.writer(sink).writerows(table)
    return sum(1 for row in table[1:] if row[-1])


def read_column(path, name):
    with open(path, newline="", encoding="utf-8") as handle:
        reader = csv.reader(handle)
        position = next(reader).index(name)
        return [row[position] for row in reader]


def ceased_rows(parts):
    for part in parts:
        with open(part, newline="") as handle:
            yield from csv.DictReader(handle, delimiter="\t")


def candidate_edges(graph, parts, companies, stats):
    edges, conflicts, new_persons, new_companies = [], [], {}, {}
    known = graph.KNOWN_NUMBERS or set(graph.load_company_names())
    countries = graph.load_owner_countries()
    for row in ceased_rows(parts):
        stats["ceased_rows"] += 1
        company = graph.pad_number(row["company_number"])
        if company not in companies:
            continue
        stats["ceased_rows_for_store_companies"] += 1
        if not row["shares_lo"]:
            stats["dropped_control_only_no_share_band"] += 1
            continue
        if row["kind"] == "I" and row["name"].strip():
            key = graph.person_key(row["name"], row["birth_year"], row["birth_month"])
            owner = f"P{key}"
            new_persons.setdefault(key, (row["name"], row["birth_year"], row["birth_month"]))
        elif row["kind"] == "C" and row["registration_number"].strip():
            number = graph.owner_number(row, known, countries)
            if number == company:
                stats["dropped_self_owned"] += 1
                continue
            owner = f"C{number}"
            new_companies.setdefault(number, row["name"])
        else:
            stats["dropped_legal_person_or_unnamed_or_no_registration_number"] += 1
            continue
        if row["ceased_on"] < row["notified_on"]:
            stats["dropped_ceased_before_notified"] += 1
            conflicts.append([row["company_number"], row["kind"], row["name"], row["notified_on"], row["ceased_on"]])
            continue
        stats["same_day_notified_and_ceased_kept"] += row["ceased_on"] == row["notified_on"]
        edges.append((owner, f"C{company}", [row[field] for field in graph.EDGE_SOURCE] + [row["ceased_on"]]))
    return edges, conflicts, new_persons, new_companies


def relevant_company_ids(files, listed, edges, scope):
    if scope == "all":
        return None
    children = defaultdict(list)
    for path in files.get("OWNS", []):
        with open(path, newline="") as handle:
            reader = csv.reader(handle)
            next(reader)
            for row in reader:
                children[row[0]].append(row[1])
    reached = set(listed)
    queue = deque(listed)
    while queue:
        for child in children.get(queue.popleft(), ()):
            if child not in reached:
                reached.add(child)
                queue.append(child)
    relevant = {node for node in reached if node.startswith("C")}
    relevant |= {company for owner, company, _ in edges if owner in reached}
    return relevant


def append_rows(path, rows):
    with open(path, "a", newline="") as sink:
        csv.writer(sink).writerows(rows)


def extend_graph(graph, files, csv_dir, work=None, scope=DEFAULT_SCOPE):
    work = Path(work or graph.WORK)
    parts = sorted(work.glob("psc_ceased_*.tsv"))
    if not parts:
        return {}
    stats = defaultdict(int)
    stats["uk_designations_with_date"] = add_designation_dates(csv_dir)
    companies = set(read_column(csv_dir / "companies.csv", "number:string"))
    known_persons = set(read_column(csv_dir / "persons.csv", "key"))
    edges, conflicts, new_persons, new_companies = candidate_edges(graph, parts, companies, stats)
    new_persons = {key: value for key, value in new_persons.items() if key not in known_persons}
    new_companies = {number: name for number, name in new_companies.items() if number not in companies}
    registry = graph.load_company_names()
    primary, index = graph.load_sanctions()
    uk_index = graph.load_index(graph.UK_NAMES_FILE, "uk_id", "UK_ALIAS")[1]
    listing = {"LISTED_AS": ([], []), "UK_LISTED_AS": ([], [])}
    for relationship, name_index, label in (("LISTED_AS", index, "S"), ("UK_LISTED_AS", uk_index, "U")):
        company_edges, person_edges = graph.join_names(new_companies, new_persons, name_index, {}, defaultdict(int), "", label)
        listing[relationship] = (company_edges, person_edges)
    listed = set()
    for relationship in ("LISTED_AS", "UK_LISTED_AS"):
        for path in files.get(relationship, []):
            listed.update(read_column(path, ":START_ID(Entity)"))
        listed.update(edge[0] for part in listing[relationship] for edge in part)
    relevant = relevant_company_ids(files, listed, edges, scope)
    kept = [edge for edge in edges if relevant is None or edge[1] in relevant]
    stats["dropped_outside_scope"] = len(edges) - len(kept)
    used = {edge[0] for edge in kept}
    person_header = next(csv.reader(open(csv_dir / "persons.csv", newline="")))
    person_rows = []
    for key, (name, year, month) in new_persons.items():
        if f"P{key}" in used:
            values = {"id": f"P{key}", "key": key, "name": name, "birth_year": year, "birth_month": month}
            person_rows.append([values.get(column.split(":")[0], "") for column in person_header])
    company_header = next(csv.reader(open(csv_dir / "companies.csv", newline="")))
    company_rows = []
    for number, name in new_companies.items():
        if f"C{number}" in used:
            known = registry.get(number)
            values = {"id": f"C{number}", "number": number, "name": known[0] if known and known[0] else name,
                      "external": "false" if known else "true", "status": known[1] if known else ""}
            company_rows.append([values.get(column.split(":")[0], "") for column in company_header])
    append_rows(csv_dir / "persons.csv", person_rows)
    append_rows(csv_dir / "companies.csv", company_rows)
    stats["new_person_nodes"] = len(person_rows)
    stats["new_company_nodes"] = len(company_rows)
    for relationship, (company_edges, person_edges) in listing.items():
        for label, body in (("company", company_edges), ("person", person_edges)):
            body = [edge for edge in body if edge[0] in used]
            if body:
                files.setdefault(relationship, []).append(
                    write_csv(csv_dir / f"{relationship.lower()}_ceased_{label}.csv", LISTED_HEADER, sorted(body)))
                stats[f"new_{relationship.lower()}_{label}_edges"] = len(body)
    header = [":START_ID(Entity)", ":END_ID(Entity)", *graph.EDGE_FIELDS, "ceased_on"]
    for label, prefix in (("person", "P"), ("company", "C")):
        body = [(owner, company, *values) for owner, company, values in kept if owner.startswith(prefix)]
        if body:
            files.setdefault("OWNED", []).append(write_csv(csv_dir / f"owned_{label}.csv", header, body))
            stats[f"OWNED_{label}_edges"] = len(body)
    stats["OWNED_edges"] = len(kept)
    stats["scope"] = scope
    CONFLICTS_FILE.parent.mkdir(exist_ok=True)
    with open(CONFLICTS_FILE, "w", newline="") as sink:
        writer = csv.writer(sink, delimiter="\t", lineterminator="\n")
        writer.writerow(["company_number", "kind", "name", "notified_on", "ceased_on"])
        writer.writerows(sorted(conflicts))
    COUNTS_FILE.write_text("\n".join(f"{key}: {value}" for key, value in sorted(stats.items())) + "\n")
    print(COUNTS_FILE.read_text(), end="")
    return stats


def write_csv(path, header, body):
    with open(path, "w", newline="") as sink:
        writer = csv.writer(sink)
        writer.writerow(header)
        writer.writerows(body)
    return path


def load_cases(database, window):
    from sanctions_verdicts import run
    return run(database, QUERY_FILE.read_text(), {"window": window})


def case_strength(case):
    if case["strength"] == "registration-number match":
        return case["strength"]
    return f"{case['strength']} (lead)" if case["owner_kind"] == "Person" else case["strength"]


def within(case, days):
    return case["ceased_after_days"] <= days


def successors_within(case, days):
    return [s for s in case["successors"] if s["notified_after_days"] <= days]


def render_case(case, days):
    successors = successors_within(case, days)
    lines = [f"  divestment to review: {case['owner_name']} [{case['owner_kind']}, {case_strength(case)}] designated {case['designated_on']} "
             f"({case['designation']}), stake in {case['target_number']} {case['target_name'] or ''} ceased {case['ceased_on']} "
             f"({case['ceased_after_days']} days after)",
             f"    listed owner's chain: {case['owner_name']} -[{case['shares_lo']}-{case['shares_hi']}%, notified {case['notified_on']}, ceased {case['ceased_on']}]-> {case['target_name'] or case['target_number']}"]
    if not successors:
        lines.append("    successor chain: none notified in the window")
    for s in successors:
        upstream = "; ".join(s["upstream"]) or "no further owners in the store"
        lines.append(f"    successor chain: {s['name']} [{s['status']}] -[{s['shares_lo']}-{s['shares_hi']}%, notified {s['notified_on']}, {s['notified_after_days']} days after]-> "
                     f"{case['target_name'] or case['target_number']}; {s['name']} owned by: {upstream}")
    return lines


def days_between(first, second):
    return (date.fromisoformat(second) - date.fromisoformat(first)).days


def successors_for_check(case):
    if within(case, max(WINDOWS)):
        return successors_within(case, max(WINDOWS))
    return [s for s in case["successors"] if abs(days_between(case["ceased_on"], s["notified_on"])) <= max(WINDOWS)]


def sample_cases(cases):
    inside = [c for c in cases if within(c, max(WINDOWS))]
    rest = sorted((c for c in cases if not within(c, max(WINDOWS)) and successors_for_check(c)),
                  key=lambda c: (c["target_number"], c["owner_id"], c["ceased_on"]))
    generator = random.Random(SEED)
    filler = generator.sample(rest, min(max(SAMPLE_SIZE - len(inside), 0), len(rest)))
    return [(c, "inside 180-day window") for c in inside] + [(c, "seeded draw, later than 180 days") for c in filler], len(rest)


def select(database):
    cases = load_cases(database, 100000)
    chosen, pool = sample_cases(cases)
    chosen.sort(key=lambda item: item[0]["target_number"])
    fields = ["target_number", "target_name", "owner_id", "owner_name", "strength", "designated_on", "ceased_on",
              "notified_on", "selection", "successors"]
    with open(LIVE_SET, "w", newline="") as sink:
        writer = csv.DictWriter(sink, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        for case, selection in chosen:
            writer.writerow({
                "target_number": case["target_number"], "target_name": case["target_name"],
                "owner_id": case["owner_id"], "owner_name": case["owner_name"], "strength": case_strength(case),
                "designated_on": case["designated_on"], "ceased_on": case["ceased_on"], "notified_on": case["notified_on"],
                "selection": selection,
                "successors": " || ".join(f"{s['name']}|{s['id']}|{s['notified_on']}" for s in successors_for_check(case))})
    digest = hashlib.sha256(LIVE_SET.read_bytes()).hexdigest()
    LIVE_SET_HASH.write_text(f"{digest}  evals/transfers_live_set.csv\n")
    print(json.dumps({"seed": SEED, "later_pool_with_successor": pool, "selected": len(chosen),
                      "inside_window": sum(1 for _, sel in chosen if sel.startswith("inside")), "sha256": digest}))


def iso_from_page(text):
    try:
        return datetime.strptime(text, "%d %B %Y").date().isoformat()
    except ValueError:
        return ""


def check_live():
    import handcheck_live_check as live
    digest = hashlib.sha256(LIVE_SET.read_bytes()).hexdigest()
    if digest != LIVE_SET_HASH.read_text().split()[0]:
        sys.exit("evals/transfers_live_set.csv does not match its sha256")
    with open(LIVE_SET, newline="") as handle:
        rows = list(csv.DictReader(handle))
    lines, confirmed = [], 0
    for row in rows:
        page, _ = live.fetch(row["target_number"])
        lines.append(f"{row['target_number']}  {row['target_name'] or '(name not in snapshot)'}  [{row['strength']}; {row['selection']}]")
        lines.append(f"  live page: {live.URL.format(number=row['target_number'])}")
        if page.startswith("HTTP "):
            lines += [f"  fetch failed: {page}", ""]
            continue
        pscs = live.parse_pscs(page)
        owner_hits = [p for p in pscs if live.normal(p["name"]) == live.normal(row["owner_name"]) or
                      (row["owner_id"].startswith("C") and live.normal(p["registration_number"]) == live.normal(row["owner_id"][1:]))]
        owner_ok = any(p["status"] == "Ceased" and iso_from_page(p["ceased_on"]) == row["ceased_on"] for p in owner_hits)
        lines.append(f"  listed owner {row['owner_name']}: " + ("; ".join(f"[{p['status_shown']}, notified {p['notified_on']}, ceased {p['ceased_on']}]" for p in owner_hits) or "no PSC entry on the live page"))
        lines.append(f"    snapshot: ceased {row['ceased_on']}, designated {row['designated_on']} -> {'CONFIRMED' if owner_ok else 'NOT CONFIRMED'}")
        successors_ok = []
        for item in filter(None, row["successors"].split(" || ")):
            pieces = item.split("|")
            name, owner_id, notified = pieces[0], "|".join(pieces[1:-1]), pieces[-1]
            hits = [p for p in pscs if live.normal(p["name"]) == live.normal(name) or
                    (owner_id.startswith("C") and live.normal(p["registration_number"]) == live.normal(owner_id[1:]))]
            ok = any(iso_from_page(p["notified_on"]) == notified for p in hits)
            successors_ok.append(ok)
            lines.append(f"  successor {name}: " + ("; ".join(f"[{p['status_shown']}, notified {p['notified_on']}" + (f", ceased {p['ceased_on']}" if p["ceased_on"] else "") + "]" for p in hits) or "no PSC entry on the live page"))
            lines.append(f"    snapshot: notified {notified} -> {'CONFIRMED' if ok else 'NOT CONFIRMED'}")
        if not successors_ok:
            lines.append("  no successor in the snapshot for this case")
        both = owner_ok and (any(successors_ok) or not successors_ok)
        confirmed += both
        lines += [f"  overall: {'CONFIRMED' if both else 'NOT CONFIRMED'}", ""]
    header = [f"hand-check on the live Companies House PSC pages: {confirmed} of {len(rows)} cases confirmed "
              "(listed owner's PSC is Ceased on the snapshot's ceased date, and at least one named successor is notified on the snapshot's date)",
              f"check date: {date.today().isoformat()}",
              f"frozen set: evals/transfers_live_set.csv sha256 {digest} (seed {SEED}, produced by scripts/transfers.py select)",
              "scope: dates and PSC status only; whether a name-matched owner is the same person as the list entry is not tested here",
              f"source: {live.URL.format(number='<number>')}, 1 request per second, cached in data/work/live_psc/", ""]
    return header + lines


def report(database):
    from sanctions_verdicts import run
    cases = load_cases(database, 100000)
    totals = run(database, "MATCH (d:UKDesignated) RETURN count(d) AS designations, count(d.designated_on) AS dated")[0]
    owned = run(database, "MATCH ()-[r:OWNED]->() RETURN count(r) AS n")[0]["n"]
    lines = ["Relate by Neo4j Hackathon: LinkMap. Post-designation transfers (F4)",
             f"store: {Path(database).name}, OWNED edges {owned}, UK designations {totals['designations']}, with a date {totals['dated']}",
             "date source: UK Sanctions List 'Date Designated' (UK-Sanctions-List.xml). OFAC SDN dates: not read, because sdn.csv and alt.csv carry no designation date and no dated OFAC source is read in code; UK only.",
             "every case is a divestment to review. Many divestments are legitimate and some are required; LinkMap shows the dated path and the analyst judges it.",
             "case = a UK-designated owner whose stake in a company ceased within the window after its designation date. Successor = any other owner notified on the same company within the same window.", ""]
    lines.append(f"context: {len(cases)} cases at any lag after designation (stake ceased on or after the designation date), "
                 f"{len({c['owner_id'] for c in cases})} listed owners. Most are weak name matches to common names, so they are leads, not identities.")
    lines.append("store scope: ceased stakes are kept only for companies whose ownership chain touches a listed party or whose ceased owner is listed (see results/ceased_edges_counts.txt). "
                 "Companies outside the store's corporate-ownership subset are not covered.")
    lines.append("")
    for days in WINDOWS:
        inside = [c for c in cases if within(c, days)]
        with_successor = [c for c in inside if successors_within(c, days)]
        by_strength = defaultdict(int)
        for c in inside:
            by_strength[case_strength(c)] += 1
        lines.append(f"window {days} days: {len(inside)} cases, {len(with_successor)} with a successor notified in the window, "
                     f"{len({c['target_number'] for c in inside})} companies, {len({c['owner_id'] for c in inside})} listed owners")
        lines.append("  by match: " + ", ".join(f"{name} {count}" for name, count in sorted(by_strength.items())))
    lines.append("")
    for days in WINDOWS:
        inside = sorted((c for c in cases if within(c, days)), key=lambda c: (c["strength"] != "registration-number match", c["ceased_after_days"], c["target_number"]))
        lines.append(f"=== cases within {days} days ({len(inside)}) ===")
        for case in inside:
            lines += render_case(case, days)
        lines.append("")
    return lines


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["report", "select"])
    parser.add_argument("--database", type=Path, default=DEFAULT_DATABASE)
    args = parser.parse_args()
    if args.command == "select":
        select(args.database)
        return
    body = report(args.database)
    hand_check = check_live() if LIVE_SET.exists() else []
    REPORT_FILE.write_text("\n".join(body + ["=== hand-check ===", *hand_check]) + "\n")
    print("\n".join(body[:12]))


if __name__ == "__main__":
    main()
