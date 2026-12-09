import argparse
import csv
import datetime
import hashlib
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from collections import Counter, defaultdict, deque
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_graph
import independent_walk
from owns_export import export_owns, read_rows
from placeholder_numbers import is_placeholder

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
VERDICTS = ROOT / "results" / "sanctions_verdicts.tsv"
OUTPUT = ROOT / "results" / "mutation_check.txt"
BATCH_SCREEN = ROOT / "queries" / "ofac_50_blockers_all.cypher"
SINGLE_SCREEN = ROOT / "queries" / "ofac_50.cypher"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
STRONG = ("(coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 "
          "AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2))")
EDGE_COLUMNS = ("labels(o)[0] AS label, o.number AS number, o.name AS name, o.birth_year AS year, "
                "o.birth_month AS month, o.key AS key, c.number AS owned, r.shares_lo AS lo, r.shares_hi AS hi")
LISTED = (f"MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE {STRONG} "
          "RETURN DISTINCT labels(n)[0] AS label, n.number AS number, n.key AS key, n.name AS name, "
          "n.birth_year AS year, n.birth_month AS month")
SEED = 20261208
RANDOM_TARGETS = 300
VARIANTS = 5
COMPOUND = 10
BATCH = 400
SINGLE_STORE = 200
MAX_COMPONENT = 300
HOPS = 6
ROUNDS = 8
DEEPEST = 8
BANDS = ((25, 50), (50, 75), (75, 100))
KINDS = ("drop_edge", "move_band", "add_cycle", "split_stake", "add_intermediate", "duplicate_owner", "repoint_to_listed")
HONORIFIC_FORMS = ("Mr ", "Mrs ", "Dr. ", "MR ", "mr. ")
COMPANY_SUFFIXES = ((" LIMITED", " LTD"), (" LTD", " LIMITED"), (" PLC", " P.L.C."), (" COMPANY", " CO."))


def relate(database, statement, parameters=None, timeout=600000):
    command = [RELATE, "--database", str(database), "--read-only", "--mode", "jsonl", "--timeout", str(timeout),
               "--expression-memory-limit", "none"]
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], capture_output=True, text=True,
                            env={**os.environ, "RELATE_MAX_ROWS": "0"})
    if result.returncode != 0:
        raise RuntimeError(f"relate exited {result.returncode} on {database.name}: {(result.stderr or result.stdout).strip()[:600]}")
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def text(value):
    return "" if value is None else str(value)


class Record:
    __slots__ = ("owned", "kind", "registration", "name", "country", "year", "month", "lo", "hi")

    def __init__(self, owned, kind, registration, name, country, year, month, lo, hi):
        self.owned, self.kind, self.registration, self.name, self.country = owned, kind, registration, name, country
        self.year, self.month, self.lo, self.hi = year, month, lo, hi

    def copy(self, **changes):
        values = {slot: getattr(self, slot) for slot in self.__slots__}
        values.update(changes)
        return Record(**values)

def identity_record(row, owned, lo, hi):
    if row["label"] == "Person":
        return Record(owned, "I", "", row["name"] or "", "", text(row["year"]), text(row["month"]), lo, hi)
    number = row["number"]
    if "~" in number:
        registration, name, country = number.split("~", 2)
        return Record(owned, "C", registration, name, country, "", "", lo, hi)
    return Record(owned, "C", number, row["name"] or "", "", "", "", lo, hi)


def owner_of(record):
    if record.kind == "C":
        number = build_graph.pad_number(record.registration)
        return ("C", number if not is_placeholder(number) else build_graph.owner_key(number, record.name, record.country))
    return ("P", build_graph.person_key(record.name, record.year, record.month))


def load_base(workdir):
    listed_rows = relate(DATABASE, LISTED)
    records_by_owned = defaultdict(list)
    children = defaultdict(list)
    key_mismatch = []
    edge_count = 0
    exported = export_owns(DATABASE, EDGE_COLUMNS, workdir / "base.jsonl")
    for row in read_rows(workdir / "base.jsonl"):
        edge_count += 1
        record = identity_record(row, row["owned"], row["lo"], row["hi"])
        stored = ("P", row["key"]) if row["label"] == "Person" else ("C", row["number"])
        if owner_of(record) != stored:
            key_mismatch.append((stored[1], owner_of(record)[1], row["owned"]))
        records_by_owned[row["owned"]].append(record)
        if row["label"] == "Company":
            children[row["number"]].append(row["owned"])
    listed_companies = {row["number"] for row in listed_rows if row["label"] == "Company"}
    listed_persons = {row["key"] for row in listed_rows if row["label"] == "Person"}
    listed_identities = [identity_record(row, "", 0, 0) for row in listed_rows]
    (workdir / "base.jsonl").unlink()
    return records_by_owned, children, listed_companies, listed_persons, listed_identities, edge_count, key_mismatch, exported


def component(target, records_by_owned, children):
    seeds = [target]
    frontier = deque([(target, 0)])
    seen = {target}
    while frontier:
        node, depth = frontier.popleft()
        if depth == 2:
            continue
        for child in children.get(node, ()):
            if child not in seen:
                seen.add(child)
                seeds.append(child)
                frontier.append((child, depth + 1))
    for limit_seeds in (seeds, [target]):
        nodes, queue, records = set(limit_seeds), deque(limit_seeds), []
        while queue and len(nodes) <= MAX_COMPONENT:
            node = queue.popleft()
            for record in records_by_owned.get(node, ()):
                records.append(record)
                owner = owner_of(record)
                if owner[0] == "C" and owner[1] not in nodes and owner[1] in records_by_owned:
                    nodes.add(owner[1])
                    queue.append(owner[1])
        if len(nodes) <= MAX_COMPONENT:
            break
    unique = {}
    for record in records:
        unique[id(record)] = record
    return list(unique.values())


class Fresh:
    def __init__(self):
        self.count = 0

    def __call__(self):
        self.count += 1
        return f"ZZ{self.count:06d}"


def band(rng, weighted=False):
    return BANDS[2] if weighted and rng.random() < 0.6 else rng.choice(BANDS)


def corporate(owned, number, lo_hi):
    return Record(owned, "C", number, "", "", "", "", lo_hi[0], lo_hi[1])


def upstream(records, target):
    by_owned = defaultdict(list)
    for record in records:
        by_owned[record.owned].append(record)
    seen, queue = {target}, deque([target])
    while queue:
        node = queue.popleft()
        for record in by_owned.get(node, ()):
            owner = owner_of(record)
            if owner[0] == "C" and owner[1] not in seen:
                seen.add(owner[1])
                queue.append(owner[1])
    return seen


def downstream(records, target):
    by_owner = defaultdict(list)
    for record in records:
        by_owner[owner_of(record)[1]].append(record.owned)
    seen, queue = {target}, deque([target])
    while queue:
        node = queue.popleft()
        for owned in by_owner.get(node, ()):
            if owned not in seen:
                seen.add(owned)
                queue.append(owned)
    return seen


def drop_edge(records, rng, target, context):
    if not records:
        return None
    index = rng.randrange(len(records))
    record = records[index]
    return records[:index] + records[index + 1:], f"drop {describe(record)}"


def move_band(records, rng, target, context):
    if not records:
        return None
    index = rng.randrange(len(records))
    record = records[index]
    new = rng.choice([value for value in BANDS if value != (record.lo, record.hi)])
    return records[:index] + [record.copy(lo=new[0], hi=new[1])] + records[index + 1:], f"band {describe(record)} -> {new[0]}-{new[1]}"


def add_cycle(records, rng, target, context):
    above = sorted(node for node in upstream(records, target) if not is_placeholder(node))
    below = sorted(downstream(records, target))
    pairs = [(high, low) for high in above for low in below if high != low]
    fresh = context["fresh"]
    if not pairs:
        other = fresh()
        added = [corporate(other, target, band(rng, True)), corporate(target, other, band(rng, True))]
        return records + added, f"new ring {target} <-> {other}"
    high, low = rng.choice(pairs)
    lo_hi = band(rng, True)
    return records + [corporate(high, low, lo_hi)], f"cycle: {low} owns {high} {lo_hi[0]}-{lo_hi[1]}"


def split_stake(records, rng, target, context):
    if not records:
        return None
    index = rng.randrange(len(records))
    record = records[index]
    fresh = context["fresh"]
    first, second = band(rng), band(rng)
    if rng.random() < 0.5:
        one, two = fresh(), fresh()
        added = [record.copy(owned=one, lo=75, hi=100), record.copy(owned=two, lo=75, hi=100),
                 corporate(record.owned, one, first), corporate(record.owned, two, second)]
        note = f"split {describe(record)} through two vehicles {one} {first[0]}-{first[1]}, {two} {second[0]}-{second[1]}"
    else:
        holder = fresh()
        added = [record.copy(lo=first[0], hi=first[1]), corporate(record.owned, holder, second)]
        note = f"split {describe(record)} into {first[0]}-{first[1]} and co-holder {holder} {second[0]}-{second[1]}"
    return records[:index] + records[index + 1:] + added, note


def add_intermediate(records, rng, target, context):
    if not records:
        return None
    index = rng.randrange(len(records))
    record = records[index]
    holder = context["fresh"]()
    lo_hi = band(rng, True)
    added = [record.copy(owned=holder, lo=lo_hi[0], hi=lo_hi[1]), corporate(record.owned, holder, (record.lo, record.hi))]
    return records[:index] + records[index + 1:] + added, f"interpose {holder} ({lo_hi[0]}-{lo_hi[1]}) in {describe(record)}"


def name_form(record, rng):
    if record.kind == "I":
        name = record.name
        forms = [
            lambda: rng.choice(HONORIFIC_FORMS) + independent_walk.HONORIFICS.sub("", name.casefold()).title(),
            lambda: name.upper(),
            lambda: name.lower(),
            lambda: "  ".join(name.split()),
            lambda: name + ".",
            lambda: name.replace(" ", "-", 1),
        ]
        return record.copy(name=rng.choice(forms)())
    registration = record.registration
    if "~" in registration or is_placeholder(build_graph.pad_number(registration)):
        name = record.name
        forms = [lambda: name.lower(), lambda: name.title(), lambda: name.replace(" ", "  "),
                 lambda: next((name.replace(a, b) for a, b in COMPANY_SUFFIXES if a in name), name + " LIMITED"),
                 lambda: name + "."]
        return record.copy(name=rng.choice(forms)(), country=rng.choice([record.country.lower(), record.country.title(), record.country]))
    forms = [lambda: registration.lstrip("0") or registration, lambda: f" {registration} ", lambda: registration.lower()]
    if registration[:2].isalpha():
        forms.append(lambda: registration[:2] + registration[2:].lstrip("0"))
    return record.copy(registration=rng.choice(forms)())


def duplicate_owner(records, rng, target, context):
    if not records:
        return None
    record = rng.choice(records)
    twin = name_form(record, rng)
    lo_hi = (record.lo, record.hi) if rng.random() < 0.5 else band(rng)
    twin = twin.copy(lo=lo_hi[0], hi=lo_hi[1])
    return records + [twin], f"duplicate {describe(record)} as {describe(twin)}"


def repoint_to_listed(records, rng, target, context):
    if not records:
        return None
    index = rng.randrange(len(records))
    record = records[index]
    party = rng.choice(context["listed_identities"])
    moved = party.copy(owned=record.owned, lo=record.lo, hi=record.hi)
    return records[:index] + [moved] + records[index + 1:], f"repoint {describe(record)} to listed {describe(moved)}"


def deep_chain(records, rng, target, context, depth):
    listed_owned = [index for index, record in enumerate(records) if is_listed(record, context)]
    if not listed_owned:
        return None
    index = rng.choice(listed_owned)
    record = records[index]
    chain = [context["fresh"]() for _ in range(depth)]
    added = [record.copy(owned=chain[0], lo=75, hi=100)]
    added += [corporate(chain[step + 1], chain[step], (75, 100)) for step in range(depth - 1)]
    added.append(corporate(record.owned, chain[-1], (record.lo, record.hi)))
    return records[:index] + records[index + 1:] + added, f"{depth} intermediates at 75-100 between {describe(record)}"


OPERATIONS = {
    "drop_edge": drop_edge, "move_band": move_band, "add_cycle": add_cycle, "split_stake": split_stake,
    "add_intermediate": add_intermediate, "duplicate_owner": duplicate_owner, "repoint_to_listed": repoint_to_listed,
}


def is_listed(record, context):
    owner = owner_of(record)
    return owner[1] in (context["listed_companies"] if owner[0] == "C" else context["listed_persons"])


def describe(record):
    if record.kind == "I":
        who = f"{record.name} ({record.year}-{record.month})"
    elif "~" in record.registration:
        who = record.registration
    else:
        who = f"{record.registration}{' ' + record.name if record.name else ''}"
    return f"[{who} -> {record.owned} {record.lo}-{record.hi}]"


def psc_line(record):
    data = {"natures_of_control": [f"ownership-of-shares-{record.lo}-to-{record.hi}-percent"]}
    if record.kind == "C":
        data.update(kind="corporate-entity-person-with-significant-control", name=record.name,
                    identification={"registration_number": record.registration, "country_registered": record.country})
    else:
        birth = {key: int(value) for key, value in (("year", record.year), ("month", record.month)) if value}
        data.update(kind="individual-person-with-significant-control", name=record.name, date_of_birth=birth)
    return json.dumps({"company_number": record.owned, "data": data}, separators=(",", ":"))


def walk_verdicts(records, workdir, listed_companies, listed_persons):
    path = workdir / "mutant.zip"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("psc.txt", "\n".join(psc_line(record) for record in records) + "\n")
    corporate_rows, personal_rows, filed = independent_walk.read_zip((path, listed_persons))
    owners_of = defaultdict(list)
    corporate_nodes = set()
    for owned, number, placeholder, lo, hi in corporate_rows:
        owner = placeholder if placeholder and number not in filed else number
        corporate_nodes.add(owned)
        corporate_nodes.add(owner)
        owners_of[owned].append((("C", owner), lo, hi))
    companies = corporate_nodes | listed_companies
    for owned, key, lo, hi in personal_rows:
        if owned in companies:
            owners_of[owned].append((("P", key), lo, hi))
    walker = independent_walk.Walker(owners_of, listed_companies, listed_persons)
    return walker.reached(), owners_of


def bounded_verdicts(owners_of, listed_companies, listed_persons):
    strong = {("C", number) for number in listed_companies} | {("P", key) for key in listed_persons}
    owned_by = defaultdict(list)
    for owned, stakes in owners_of.items():
        for owner, _, _ in stakes:
            owned_by[owner].append(owned)
    closure = set()
    for source in strong & set(owned_by):
        depth = {source: 0}
        queue = deque([source])
        while queue:
            node = queue.popleft()
            if depth[node] == HOPS:
                continue
            for owned in owned_by.get(node, ()):
                closure.add(owned)
                if ("C", owned) not in depth:
                    depth[("C", owned)] = depth[node] + 1
                    queue.append(("C", owned))
    blocked_lo, blocked_hi = set(strong), set(strong)
    for _ in range(ROUNDS):
        blocked_lo, blocked_hi = (
            blocked_lo | {("C", number) for number in closure if ("C", number) not in blocked_lo
                          and sum(stake[1] for stake in owners_of.get(number, ()) if stake[0] in blocked_lo) >= 50},
            blocked_hi | {("C", number) for number in closure if ("C", number) not in blocked_hi
                          and sum(stake[2] for stake in owners_of.get(number, ()) if stake[0] in blocked_hi) >= 50},
        )
    verdicts = {}
    for number in closure:
        stakes = [stake for stake in owners_of.get(number, ()) if stake[0] in blocked_hi]
        if stakes:
            verdicts[number] = (min(100.0, float(sum(stake[1] for stake in stakes if stake[0] in blocked_lo))),
                                min(100.0, float(sum(stake[2] for stake in stakes))), len({stake[0] for stake in stakes}))
    return verdicts


def store_rows(records, listed_companies, listed_persons):
    registered = {build_graph.pad_number(record.owned) for record in records}
    countries = {(build_graph.pad_number(record.owned), record.name, record.registration): record.country
                 for record in records if record.kind == "C"}
    corporate_edges = []
    for record in records:
        if record.kind != "C":
            continue
        owned = build_graph.pad_number(record.owned)
        if not record.registration.strip():
            unnumbered = owner_of(record)[1]
            if unnumbered in listed_companies:
                corporate_edges.append((owned, unnumbered, record))
            continue
        row = {"registration_number": record.registration, "name": record.name, "company_number": record.owned}
        owner = build_graph.owner_number(row, registered, countries)
        if owner != owned:
            corporate_edges.append((owned, owner, record))
    companies = {number for owned, owner, _ in corporate_edges for number in (owned, owner)}
    companies |= {owner_of(record)[1] for record in records
                  if record.kind == "C" and owner_of(record)[1] in listed_companies}
    companies |= {build_graph.pad_number(record.owned) for record in records} & listed_companies
    person_edges, persons = [], {}
    for record in records:
        if record.kind != "I" or not record.name.strip():
            continue
        owned = build_graph.pad_number(record.owned)
        if owned not in companies:
            continue
        key = build_graph.person_key(record.name, record.year, record.month)
        persons.setdefault(key, record)
        person_edges.append((key, owned, record))
    return companies, persons, corporate_edges, person_edges


class StoreWriter:
    def __init__(self, directory):
        self.directory = directory
        self.files = {name: [] for name in ("companies", "persons", "sanctioned", "owns", "listed")}

    def add(self, prefix, records, listed_companies, listed_persons):
        companies, persons, corporate_edges, person_edges = store_rows(records, listed_companies, listed_persons)
        for number in companies:
            self.files["companies"].append((f"C{prefix}{number}", f"{prefix}{number}", number, "false", ""))
        for key, record in persons.items():
            self.files["persons"].append((f"P{prefix}{key}", f"{prefix}{key}", record.name, record.year, record.month))
        self.files["sanctioned"].append((f"S{prefix}", prefix, "mutation", "entity", "MUTATION"))
        for owned, owner, record in corporate_edges:
            self.files["owns"].append((f"C{prefix}{owner}", f"C{prefix}{owned}", record.lo, record.hi, "", "", "", "", ""))
        for key, owned, record in person_edges:
            self.files["owns"].append((f"P{prefix}{key}", f"C{prefix}{owned}", record.lo, record.hi, "", "", "", "", ""))
        for number in companies & listed_companies:
            self.files["listed"].append((f"C{prefix}{number}", f"S{prefix}", "mutation", number, 1, 1, "false", "true"))
        for key in set(persons) & listed_persons:
            self.files["listed"].append((f"P{prefix}{key}", f"S{prefix}", "mutation", key, 1, 1, "false", "true"))

    def build(self, database):
        headers = {
            "companies": ["id:ID(Entity)", "number:string", "name:string", "external:boolean", "status:string"],
            "persons": ["id:ID(Entity)", "key:string", "name:string", "birth_year:int", "birth_month:int"],
            "sanctioned": ["id:ID(Entity)", "sdn_id:string", "name:string", "type:string", "programs:string"],
            "owns": [":START_ID(Entity)", ":END_ID(Entity)", *build_graph.EDGE_FIELDS],
            "listed": [":START_ID(Entity)", ":END_ID(Entity)", "method:string", "normalised_name:string", "confidence",
                       "candidates:int", "alias_only:boolean", "exact_id:boolean"],
        }
        paths = {}
        for name, rows in self.files.items():
            path = self.directory / f"{name}.csv"
            with path.open("w", newline="") as sink:
                writer = csv.writer(sink)
                writer.writerow(headers[name])
                writer.writerows(rows)
            paths[name] = path
        command = [RELATE, "import", "--database", str(database)]
        for name, flag, label in (("companies", "--nodes", "Company"), ("sanctioned", "--nodes", "Sanctioned"),
                                  ("persons", "--nodes", "Person"), ("owns", "--relationships", "OWNS"),
                                  ("listed", "--relationships", "LISTED_AS")):
            if self.files[name]:
                command += [flag, f"{label}={paths[name]}"]
        result = subprocess.run(command, capture_output=True, text=True)
        if result.returncode != 0:
            raise RuntimeError(f"relate import failed: {(result.stderr + result.stdout).strip()[:600]}")
        summary = json.loads(result.stdout)
        if summary["rejected"]["total"]:
            raise RuntimeError(f"relate import rejected rows: {summary['rejected']}")
        return summary


def make_mutants(targets, records_by_owned, children, context, rng):
    mutants = []
    for group, target in targets:
        base = component(target, records_by_owned, children)
        mutants.append({"group": group, "target": target, "kind": "control", "records": base, "notes": ["no change"]})
        for kind in KINDS:
            for _ in range(VARIANTS):
                made = OPERATIONS[kind](base, rng, target, context)
                if made:
                    mutants.append({"group": group, "target": target, "kind": kind, "records": made[0], "notes": [made[1]]})
        for _ in range(COMPOUND):
            records, notes = base, []
            for kind in rng.sample(KINDS, rng.randint(2, 3)):
                made = OPERATIONS[kind](records, rng, target, context)
                if made:
                    records, notes = made[0], notes + [made[1]]
            mutants.append({"group": group, "target": target, "kind": "compound", "records": records, "notes": notes})
        for depth in range(1, DEEPEST + 1):
            made = deep_chain(base, rng, target, context, depth)
            if made:
                mutants.append({"group": group, "target": target, "kind": f"probe_chain_{depth}", "records": made[0], "notes": [made[1]]})
    return mutants


def view(row):
    return row["lo_pct"], row["hi_pct"], len(row["blockers"])


def compare_mutant(walked, stored):
    problems = []
    for number in sorted(set(walked) | set(stored)):
        problem = independent_walk.compare("company", number, walked.get(number), stored.get(number))
        if problem:
            problems.append(problem)
    return problems


def run_batches(mutants, workdir, context):
    timings = {"walk": 0.0, "import": 0.0, "query": 0.0}
    sizes = []
    for start in range(0, len(mutants), BATCH):
        chunk = mutants[start:start + BATCH]
        directory = workdir / f"batch{start // BATCH:03d}"
        directory.mkdir()
        writer = StoreWriter(directory)
        for offset, mutant in enumerate(chunk):
            writer.add(f"m{start + offset:05d}:", mutant["records"], context["listed_companies"], context["listed_persons"])
        clock = time.perf_counter()
        summary = writer.build(directory / "mutants.rl")
        timings["import"] += time.perf_counter() - clock
        sizes.append((summary["nodes"], summary["relationships"]))
        clock = time.perf_counter()
        rows = relate(directory / "mutants.rl", BATCH_SCREEN.read_text())
        timings["query"] += time.perf_counter() - clock
        stored = defaultdict(dict)
        for row in rows:
            prefix, number = row["number"].split(":", 1)
            stored[int(prefix[1:])][number] = view(row)
        clock = time.perf_counter()
        for offset, mutant in enumerate(chunk):
            walked, owners_of = walk_verdicts(mutant["records"], directory, context["listed_companies"], context["listed_persons"])
            mutant["walked"] = walked
            mutant["stored"] = stored.get(start + offset, {})
            mutant["problems"] = compare_mutant(walked, mutant["stored"])
            if mutant["problems"]:
                bounded = bounded_verdicts(owners_of, context["listed_companies"], context["listed_persons"])
                mutant["bounded"] = not compare_mutant(bounded, mutant["stored"])
        timings["walk"] += time.perf_counter() - clock
        shutil.rmtree(directory)
    return timings, sizes


def run_single(mutants, workdir, context, rng):
    chosen = rng.sample(range(len(mutants)), min(SINGLE_STORE, len(mutants)))
    results = []
    for index in chosen:
        mutant = mutants[index]
        directory = workdir / f"single{index:05d}"
        directory.mkdir()
        writer = StoreWriter(directory)
        writer.add("", mutant["records"], context["listed_companies"], context["listed_persons"])
        writer.build(directory / "one.rl")
        rows = relate(directory / "one.rl", SINGLE_SCREEN.read_text(), {"number": mutant["target"]})
        stored = view(rows[0]) if rows else None
        walked = mutant["walked"].get(mutant["target"])
        results.append((index, mutant["kind"], independent_walk.compare("single-store target", mutant["target"], walked, stored)))
        shutil.rmtree(directory)
    return results


def blocked(view_row):
    return view_row is not None and view_row[0] >= 50


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--random-targets", type=int, default=RANDOM_TARGETS)
    args = parser.parse_args()
    started = time.perf_counter()
    protected = sorted(ROOT.glob("linkmap*.rl"))
    hashes_before = {path.name: sha256(path) for path in protected}

    workdir = Path(tempfile.mkdtemp(prefix="linkmap-mutants-"))
    records_by_owned, children, listed_companies, listed_persons, listed_identities, edge_count, key_mismatch, exported = load_base(workdir)
    load_seconds = time.perf_counter() - started
    with VERDICTS.open() as handle:
        verdict_rows = list(csv.DictReader(handle, delimiter="\t"))
    blocked_targets = sorted(row["number"] for row in verdict_rows if row["ofac_verdict"] == "blocked")
    possible_targets = sorted(row["number"] for row in verdict_rows if row["ofac_verdict"] == "possibly blocked")
    rng = random.Random(args.seed)
    pool = sorted(set(records_by_owned) - set(blocked_targets) - set(possible_targets))
    random_targets = rng.sample(pool, args.random_targets)
    targets = ([("blocked", number) for number in blocked_targets] + [("possibly blocked", number) for number in possible_targets]
               + [("random", number) for number in random_targets])
    context = {"fresh": Fresh(), "listed_companies": listed_companies, "listed_persons": listed_persons,
               "listed_identities": listed_identities}
    mutants = make_mutants(targets, records_by_owned, children, context, rng)

    try:
        timings, sizes = run_batches(mutants, workdir, context)
        single = run_single(mutants, workdir, context, rng)
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
    hashes_after = {path.name: sha256(path) for path in protected}

    controls = {mutant["target"]: mutant for mutant in mutants if mutant["kind"] == "control"}
    main_set = [mutant for mutant in mutants if not mutant["kind"].startswith("probe_")]
    probes = [mutant for mutant in mutants if mutant["kind"].startswith("probe_")]
    agree = sum(not mutant["problems"] for mutant in main_set)
    bounded_main = sum(bool(mutant["problems"]) and mutant["bounded"] for mutant in main_set)
    bounded_probe = sum(bool(mutant["problems"]) and mutant["bounded"] for mutant in probes)
    compared = sum(len(set(mutant["walked"]) | set(mutant["stored"])) for mutant in main_set)
    by_kind = defaultdict(lambda: [0, 0, 0])
    for mutant in main_set:
        entry = by_kind[mutant["kind"]]
        entry[0] += 1
        entry[1] += not mutant["problems"]
        before = blocked(controls[mutant["target"]]["walked"].get(mutant["target"]))
        entry[2] += blocked(mutant["walked"].get(mutant["target"])) != before
    by_group = Counter((mutant["group"], not mutant["problems"]) for mutant in main_set)
    control_blocked = sorted(target for target, mutant in controls.items() if blocked(mutant["stored"].get(target)))
    probe_rows = defaultdict(lambda: [0, 0])
    for mutant in probes:
        probe_rows[mutant["kind"]][0] += 1
        probe_rows[mutant["kind"]][1] += not mutant["problems"]
    single_main = [problem for _, kind, problem in single if not kind.startswith("probe_")]
    single_probe = [problem for _, kind, problem in single if kind.startswith("probe_")]
    flips = sum(entry[2] for kind, entry in by_kind.items() if kind != "control")

    lines = [
        "mutation check: Relate's OFAC 50% verdict against the independent Python walk on perturbed ownership records",
        f"date: {datetime.datetime.now().astimezone().isoformat(timespec='seconds')}",
        f"relate: {subprocess.run([RELATE, '--version'], capture_output=True, text=True).stdout.splitlines()[0]}; python: {sys.version.split()[0]}",
        f"seed {args.seed}; base records read once from {DATABASE.name} (--read-only): {edge_count} OWNS edges with a share band; "
        f"strongly listed parties {len(listed_companies)} companies, {len(listed_persons)} persons; "
        f"read in {exported['parts']} relate statements, peak {exported['peak'] / 2**20:.0f} MiB per process",
        f"base records whose owner re-keys to its stored node with build_graph's keying: {edge_count - len(key_mismatch)} of {edge_count} "
        f"; examples: {'; '.join(f'{stored} re-keys to {keyed} (owns {owned})' for stored, keyed, owned in key_mismatch[:3])}",
        "method: each mutant is a set of PSC-style ownership records (owned company, owner registration number or name and birth month, share band). "
        "Relate side: the records are keyed with scripts/build_graph.py's functions (pad_number, owner_number, person_key), written as relate import CSVs "
        "into a temporary store (never a committed linkmap*.rl), and screened with queries/ofac_50_blockers_all.cypher. "
        "Walk side: the same records are written as a Companies House PSC snapshot zip and read by scripts/independent_walk.py (read_zip, Walker). "
        "Compared for every company either side reports with a blocked owner: lo, hi and the number of blocked direct owners.",
        f"targets: {len(blocked_targets)} blocked and {len(possible_targets)} possibly blocked from results/sanctions_verdicts.tsv, "
        f"{len(random_targets)} random companies with a share-band owner; each target's records are its owners to any depth "
        f"and its subsidiaries to 2 hops with their owners (capped at {MAX_COMPONENT} companies)",
        f"per target: 1 control, {VARIANTS} mutants of each of {len(KINDS)} kinds ({', '.join(KINDS)}), {COMPOUND} compound mutants of 2 or 3 kinds, "
        f"and a boundary probe of 1 to {DEEPEST} added holding companies between a listed party and its company",
        f"temporary stores: {len(sizes)} batches of up to {BATCH} mutants, largest {max(size[0] for size in sizes)} nodes / {max(size[1] for size in sizes)} relationships; "
        f"plus {len(single)} mutants each in a store of its own, screened with queries/ofac_50.cypher on the target",
        "",
        "HEADLINE",
        f"mutants run: {len(mutants)} ({len(main_set)} controls and mutants, {len(probes)} boundary probes)",
        f"Relate and the independent walk agree on {agree} of {len(main_set)} controls and mutants ({compared} company verdicts compared)",
        f"of the {len(main_set) - agree} that disagree, {bounded_main} match exactly when the walk is cut to the statement's {HOPS} OWNS hops "
        f"and {ROUNDS} rounds (a company deeper than that below a listed party); unexplained: {len(main_set) - agree - bounded_main}",
        f"single-store runs (queries/ofac_50.cypher on the target): agree on {single_main.count(None)} of {len(single_main)} controls and mutants, "
        f"{single_probe.count(None)} of {len(single_probe)} boundary probes",
        f"controls blocked by Relate: {len(control_blocked)} of {len(controls)}; the {len(blocked_targets)} committed blocked companies among them: "
        f"{sum(number in control_blocked for number in blocked_targets)}",
        f"mutants that changed the target's blocked verdict from its control (walk side): {flips} of {len(main_set) - len(controls)}",
        f"boundary probes agree on {sum(not mutant['problems'] for mutant in probes)} of {len(probes)}; "
        f"disagreeing probes explained by the {HOPS}-hop, {ROUNDS}-round bound: {bounded_probe} of {sum(bool(mutant['problems']) for mutant in probes)}",
        f"committed stores unchanged (sha256 before and after, {len(protected)} files): {hashes_before == hashes_after}",
        "",
        "by kind: mutants, agree, target verdict flipped",
    ]
    lines += [f"  {kind}: {entry[0]}, {entry[1]}, {entry[2]}" for kind, entry in sorted(by_kind.items())]
    lines.append("by target group: mutants, agree")
    for group in ("blocked", "possibly blocked", "random"):
        total = by_group[(group, True)] + by_group[(group, False)]
        lines.append(f"  {group}: {total}, {by_group[(group, True)]}")
    lines.append(f"boundary probe (the store statement walks {HOPS} OWNS hops and {ROUNDS} rounds; the walk has no bound): probes, agree")
    lines += [f"  {kind}: {entry[0]}, {entry[1]}" for kind, entry in sorted(probe_rows.items(), key=lambda item: int(item[0].rsplit('_', 1)[1]))]
    lines += ["", f"disagreements in controls and mutants: {len(main_set) - agree}"]
    for index, mutant in enumerate(mutants):
        if mutant["problems"] and not mutant["kind"].startswith("probe_"):
            lines.append(f"  mutant {index} {mutant['kind']} on {mutant['target']} ({mutant['group']}), "
                         f"{'explained by the hop/round bound' if mutant['bounded'] else 'UNEXPLAINED'}: {'; '.join(mutant['notes'])}")
            lines += [f"    {problem}" for problem in mutant["problems"]]
    lines.append(f"disagreements in boundary probes: {sum(bool(mutant['problems']) for mutant in probes)}")
    for index, mutant in enumerate(mutants):
        if mutant["problems"] and mutant["kind"].startswith("probe_"):
            lines.append(f"  mutant {index} {mutant['kind']} on {mutant['target']}, "
                         f"{'explained by the hop/round bound' if mutant['bounded'] else 'UNEXPLAINED'}: {'; '.join(mutant['notes'])}")
            lines += [f"    {problem}" for problem in mutant["problems"]]
    lines.append(f"disagreements in single-store runs: {sum(problem is not None for _, _, problem in single)}")
    lines += [f"  mutant {index} {kind}: {problem}" for index, kind, problem in single if problem]
    lines += [
        "",
        f"seconds: reading the store {load_seconds:.0f}, relate import {timings['import']:.0f}, relate screen {timings['query']:.0f}, "
        f"walk {timings['walk']:.0f}, total {time.perf_counter() - started:.0f}",
    ]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
