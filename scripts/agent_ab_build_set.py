import argparse
import csv
import hashlib
import io
import json
import pickle
import random
import re
import sys
import time
import zipfile
from collections import defaultdict, deque
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import ownership_rules
import rule_fixture_check
from independent_walk import ENTITY_KINDS, pad, person_key
from placeholder_numbers import is_placeholder, owner_key
from rule_store_check import NODE_KEY, SEEDS

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "data" / "raw" / "psc_snapshot_2026-12-01"
REGISTER = ROOT / "data" / "work" / "company_names.csv"
GLEIF_DIR = ROOT / "data" / "work" / "gleif"
GLEIF_RR = GLEIF_DIR / "20261202-1600-gleif-goldencopy-rr-golden-copy.csv"
GLEIF_LEI2 = GLEIF_DIR / "20261202-1600-gleif-goldencopy-lei2-golden-copy.csv.zip"
FIXTURE = ROOT / "tests" / "ofac_faq401_fixture" / "cases.json"
CACHE = ROOT / "data" / "work" / "agent_ab"
DATABASE = ROOT / "linkmap.rl"
SET_DIR = ROOT / "evals" / "agent_ab"
QUESTIONS = SET_DIR / "questions.jsonl"
DIGEST = SET_DIR / "questions.sha256"
SEEDS_FILE = SET_DIR / "seeds.json"
OUTPUT = ROOT / "results" / "agent_ab_build_set.txt"
SEED = 20261203
COMPANIES_HOUSE = "RA000585"
PARENT_TYPES = {"IS_DIRECTLY_CONSOLIDATED_BY": "direct", "IS_ULTIMATELY_CONSOLIDATED_BY": "ultimate"}
SHARE_BAND = re.compile(r"^ownership-of-shares-(\d+)-to-(\d+)-percent$")
VOTING_BAND = re.compile(r"^voting-rights-(\d+)-to-(\d+)-percent$")
MAX_WHAT_IF_DEPTH = 5
STORE_NAMES = ("MATCH (c:Company) WHERE (NOT coalesce(c.external, false) OR c.status STARTS WITH 'Dissolved') AND NOT c.number CONTAINS '~' "
               "RETURN c.number AS number, c.name AS name")
OFAC_LABEL = {"blocked": "blocked", "possible": "possibly blocked", "none": "not blocked"}
REGIME_LABEL = {"owned or controlled": "owned or controlled", "possible": "possibly owned or controlled", "none": "not owned or controlled"}
PLAN = {
    "ofac_verdict": 8, "ofac_band": 5, "ofac_blockers": 4, "uk_verdict": 5, "eu_verdict": 5,
    "loop_members": 5, "declared_parents": 5, "what_if": 5,
    "neg_ofac_upstream": 2, "neg_ofac_random": 4, "neg_uk": 3, "neg_eu": 3,
    "neg_loop": 2, "neg_declared": 2, "neg_what_if": 2,
}


def store_seeds():
    import relate
    connection = relate.connect(str(DATABASE), read_only=True)
    found = {}
    statements = {}
    for regime, (relationship, label, strong) in SEEDS.items():
        statement = f"MATCH (n)-[l:{relationship}]->(:{label}) WHERE {strong} RETURN DISTINCT {NODE_KEY.format(v='n')} AS id"
        statements[regime] = statement
        found[regime] = sorted(row["id"] for row in connection.execute(statement))
    names = {row["number"]: row["name"] for row in connection.execute(STORE_NAMES) if row["name"]}
    connection.close()
    return found, statements, names


def band(natures, pattern):
    for nature in natures:
        match = pattern.match(nature)
        if match:
            return int(match.group(1)), int(match.group(2))
    return None, None


def read_zip(args):
    path, person_keys = args
    corporate = []
    personal = []
    filed = set()
    with zipfile.ZipFile(path) as archive:
        for member in archive.namelist():
            with archive.open(member) as handle:
                for line in handle:
                    record = json.loads(line)
                    data = record.get("data") or {}
                    owned = pad(record.get("company_number", ""))
                    if "ceased_on" in data:
                        continue
                    filed.add(owned)
                    kind = data.get("kind")
                    if kind not in ENTITY_KINDS | {"individual-person-with-significant-control"}:
                        continue
                    natures = data.get("natures_of_control", [])
                    shares = band(natures, SHARE_BAND)
                    voting = band(natures, VOTING_BAND)
                    appoints = int(any(n.startswith("right-to-appoint-and-remove") for n in natures))
                    influence = int(any(n.startswith("significant-influence-or-control") for n in natures))
                    fields = (shares[0], shares[1], voting[0], voting[1], appoints, influence, data.get("notified_on", ""))
                    if kind in ENTITY_KINDS:
                        identification = data.get("identification") or {}
                        registration = (identification.get("registration_number") or "").strip()
                        country = (identification.get("country_registered") or identification.get("place_registered") or "").strip()
                        corporate.append((owned, pad(registration) if registration else None, data.get("name", "").replace("\t", " "), country) + fields)
                    else:
                        name = data.get("name", "")
                        if not name.strip():
                            continue
                        birth = data.get("date_of_birth") or {}
                        key = person_key(name, birth.get("year", ""), birth.get("month", ""))
                        if key in person_keys:
                            personal.append((owned, key) + fields)
    return corporate, personal, filed


def raw_edges(seeds, workers):
    CACHE.mkdir(parents=True, exist_ok=True)
    parts = sorted(SNAPSHOT.glob("*.zip"))
    person_keys = {node[1:] for ids in seeds.values() for node in ids if node.startswith("P")}
    stamp = ["store-scope", "unnumbered-owners"] + [(part.name, part.stat().st_size) for part in parts] + sorted(person_keys)
    cache = CACHE / "raw_edges.pkl"
    if cache.exists():
        stored = pickle.loads(cache.read_bytes())
        if stored["stamp"] == stamp:
            return stored["edges"], stored["names"], len(parts), True
    corporate, personal, filed = [], [], set()
    with Pool(workers) as pool:
        for found, people, numbers in pool.imap_unordered(read_zip, [(part, person_keys) for part in parts]):
            corporate += found
            personal += people
            filed |= numbers
    names = {}
    with REGISTER.open(newline="") as handle:
        for row in csv.DictReader(handle):
            names[row["number"]] = row["name"]
    known = filed | set(names)
    edges = []
    listed = {node[1:] for ids in seeds.values() for node in ids if node.startswith("C")}
    for owned, number, name, country, *fields in corporate:
        if number is None:
            owner = owner_key("", name, "")
            if owner not in listed:
                continue
        else:
            owner = owner_key(number, name, country) if is_placeholder(number) and number not in known else number
        if owner == owned:
            continue
        edges.append(edge("C" + owner, "C" + owned, fields))
        if owner not in names and name:
            names.setdefault(owner, name)
    in_store = {item["owner"] for item in edges} | {item["owned"] for item in edges} | \
        {node for ids in seeds.values() for node in ids if node.startswith("C")} | \
        {"C" + owned for owned, *_ in personal if owned in known}
    for owned, key, *fields in personal:
        if "C" + owned in in_store:
            edges.append(edge("P" + key, "C" + owned, fields))
    cache.write_bytes(pickle.dumps({"stamp": stamp, "edges": edges, "names": names}))
    return edges, names, len(parts), False


def edge(owner, owned, fields):
    shares_lo, shares_hi, voting_lo, voting_hi, appoints, influence, notified_on = fields
    return {"owner": owner, "owned": owned, "shares_lo": shares_lo, "shares_hi": shares_hi, "voting_lo": voting_lo,
            "voting_hi": voting_hi, "appoints": appoints, "influence": influence, "notified_on": notified_on}


class Register:
    def __init__(self, edges):
        self.edges = edges
        self.out = defaultdict(list)
        self.into = defaultdict(list)
        for item in edges:
            self.out[item["owner"]].append(item)
            self.into[item["owned"]].append(item)

    def downstream(self, starts, limit=None):
        depth = {node: 0 for node in starts}
        queue = deque(starts)
        while queue:
            node = queue.popleft()
            if limit is not None and depth[node] >= limit:
                continue
            for item in self.out.get(node, ()):
                if item["owned"] not in depth:
                    depth[item["owned"]] = depth[node] + 1
                    queue.append(item["owned"])
        return depth

    def verdicts(self, regime, seeds):
        closure = self.downstream(seeds)
        scoped = [item for node in closure for item in self.out.get(node, ())]
        rule = {"ofac": ownership_rules.ofac, "uk": ownership_rules.uk, "eu": ownership_rules.eu}[regime]
        return rule(scoped, set(seeds))


def share_owns_graph(register):
    graph = defaultdict(set)
    for item in register.edges:
        if item["owner"].startswith("C") and item["shares_lo"] is not None:
            graph[item["owner"]].add(item["owned"])
    return graph


def strongly_connected(graph):
    index, low, on_stack, stack, components = {}, {}, set(), [], []
    counter = [0]
    nodes = set(graph) | {n for targets in graph.values() for n in targets}
    for root in sorted(nodes):
        if root in index:
            continue
        work = [(root, iter(sorted(graph.get(root, ()))))]
        index[root] = low[root] = counter[0]
        counter[0] += 1
        stack.append(root)
        on_stack.add(root)
        while work:
            node, children = work[-1]
            advanced = False
            for child in children:
                if child not in index:
                    index[child] = low[child] = counter[0]
                    counter[0] += 1
                    stack.append(child)
                    on_stack.add(child)
                    work.append((child, iter(sorted(graph.get(child, ())))))
                    advanced = True
                    break
                if child in on_stack:
                    low[node] = min(low[node], index[child])
            if advanced:
                continue
            work.pop()
            if work:
                low[work[-1][0]] = min(low[work[-1][0]], low[node])
            if low[node] == index[node]:
                component = []
                while True:
                    member = stack.pop()
                    on_stack.discard(member)
                    component.append(member)
                    if member == node:
                        break
                if len(component) > 1:
                    components.append(sorted(component))
    return components


def simple_cycle(component, graph):
    members = set(component)
    return all(len(graph.get(node, set()) & members) == 1 for node in component) and \
        all(sum(node in graph.get(other, set()) for other in component) == 1 for node in component)


def gleif_records():
    with zipfile.ZipFile(GLEIF_LEI2) as archive:
        with archive.open(archive.namelist()[0]) as raw:
            pending = []
            quotes = 0
            for line in io.TextIOWrapper(raw, encoding="utf-8", newline=""):
                pending.append(line)
                quotes += line.count('"')
                if quotes % 2 == 0:
                    yield "".join(pending)
                    pending = []
                    quotes = 0


def gleif_extract():
    cache = CACHE / "gleif_uk.pkl"
    stamp = [GLEIF_RR.stat().st_size, GLEIF_LEI2.stat().st_size]
    if cache.exists():
        stored = pickle.loads(cache.read_bytes())
        if stored["stamp"] == stamp:
            return stored["uk"], stored["parents"], stored["all_leis"], True
    parents = defaultdict(set)
    with GLEIF_RR.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            kind = PARENT_TYPES.get(row["Relationship.RelationshipType"])
            if kind is None or row["Relationship.RelationshipStatus"] != "ACTIVE":
                continue
            if row["Relationship.StartNode.NodeIDType"] != "LEI" or row["Relationship.EndNode.NodeIDType"] != "LEI":
                continue
            parents[row["Relationship.StartNode.NodeID"]].add((row["Relationship.EndNode.NodeID"], kind))
    records = gleif_records()
    header = next(csv.reader([next(records)]))
    column = {name: index for index, name in enumerate(header)}
    lei_at, ra_at, id_at = column["LEI"], column["Entity.RegistrationAuthority.RegistrationAuthorityID"], column["Entity.RegistrationAuthority.RegistrationAuthorityEntityID"]
    uk = defaultdict(set)
    all_leis = set()
    for record in records:
        all_leis.add(record[1:21])
        if COMPANIES_HOUSE not in record:
            continue
        fields = next(csv.reader([record]))
        if fields[ra_at] != COMPANIES_HOUSE:
            continue
        number = re.sub(r"\s+", "", fields[id_at]).upper()
        if number:
            uk[pad(number)].add(fields[lei_at])
    uk, parents = dict(uk), dict(parents)
    cache.write_bytes(pickle.dumps({"stamp": stamp, "uk": uk, "parents": parents, "all_leis": all_leis}))
    return uk, parents, all_leis, False


def declared(number, uk, parents, all_leis):
    found = set()
    for lei in uk.get(number, ()):
        found |= {parent for parent, _ in parents.get(lei, ()) if parent in all_leis}
    return sorted(found)


def fixture_agreement():
    cases = json.loads(FIXTURE.read_text())["cases"]
    agree = 0
    for case in cases:
        verdicts = rule_fixture_check.python_verdicts(case)
        expected = case["expected"]
        agree += all(verdicts[regime].get(name, "none") == value for regime in expected for name, value in expected[regime].items())
    return agree, len(cases)


def company(node):
    return node[1:] if node.startswith("C") else None


def real_company(node, names):
    return node.startswith("C") and "~" not in node and node[1:] in names


def pick(rng, pool, count, taken, prefer=None):
    pool = [item for item in pool if item not in taken]
    rng.shuffle(pool)
    if prefer:
        pool.sort(key=prefer)
    chosen = pool[:count]
    taken.update(chosen)
    return chosen


def question(qid, kind, number, names, text, answer_format, key, params, negative, source, hops=None):
    return {"id": qid, "type": kind, "negative": negative, "number": number, "name": names.get(number, ""),
            "question": text, "answer_format": answer_format, "params": params, "key": key, "key_source": source, "hops": hops}


VERDICT_FORMAT_OFAC = '{"answer": "blocked" | "possibly blocked" | "not blocked", "citations": [...]}'
VERDICT_FORMAT_REGIME = '{"answer": "owned or controlled" | "possibly owned or controlled" | "not owned or controlled", "citations": [...]}'
BAND_FORMAT = '{"answer": {"lo_pct": <number>, "hi_pct": <number>}, "citations": [...]}'
SET_FORMAT = '{"answer": ["<id>", ...], "citations": [...]}'
WALK_SOURCE = ("scripts/agent_ab_build_set.py: raw Companies House PSC snapshot (33 zips) read in plain Python, "
               "scripts/ownership_rules.py fixpoint with no hop limit, seeds = strongly listed parties (evals/agent_ab/seeds.json)")
LOOP_SOURCE = "scripts/agent_ab_build_set.py: strongly connected components of the raw corporate share-band edges (Tarjan), simple cycles only"
GLEIF_SOURCE = "scripts/agent_ab_build_set.py: raw GLEIF golden copy (lei2 Level 1 for RA000585 numbers, rr Level 2 ACTIVE consolidation links)"


def label(name, number):
    return f"{name} (UK company {number})" if name else f"UK company {number}"


def build(register, names, seeds, uk_leis, parents, all_leis, log):
    rng = random.Random(SEED)
    base = {regime: register.verdicts(regime, seeds[regime]) for regime in ("ofac", "uk", "eu")}
    every_seed = set().union(*seeds.values())
    seed_depth = register.downstream(seeds["ofac"])
    questions = []
    taken = set()

    def ofac_targets(verdicts):
        return [node for node, row in base["ofac"].items() if row["verdict"] in verdicts and node not in every_seed and real_company(node, names)]

    deep_first = lambda node: -min(seed_depth.get(node, 1), 3)
    blocked = ofac_targets({"blocked"})
    possible = ofac_targets({"possible"})
    chosen = pick(rng, blocked, 5, taken, deep_first) + pick(rng, possible, 3, taken, deep_first)
    for node in chosen:
        number = company(node)
        questions.append(question(None, "ofac_verdict", number, names,
                                  f"Under the OFAC 50 Percent Rule, is {label(names[number], number)} blocked, possibly blocked, or not blocked? "
                                  "The company is not itself on the OFAC list.",
                                  VERDICT_FORMAT_OFAC, {"kind": "verdict", "regime": "ofac", "value": OFAC_LABEL[base["ofac"][node]["verdict"]]},
                                  {"number": number}, False, WALK_SOURCE, seed_depth.get(node)))
    for node in pick(rng, blocked + possible, PLAN["ofac_band"], taken, deep_first):
        number = company(node)
        row = base["ofac"][node]
        questions.append(question(None, "ofac_band", number, names,
                                  f"Under the OFAC 50 Percent Rule, what share of {label(names[number], number)} is held in aggregate by blocked parties? "
                                  "Give the band from the register's lower share bounds to its upper share bounds, in percent.",
                                  BAND_FORMAT, {"kind": "band", "lo_pct": round(row["lo_pct"], 4), "hi_pct": round(row["hi_pct"], 4), "tolerance": 0.5},
                                  {"number": number}, False, WALK_SOURCE, seed_depth.get(node)))
    company_blockers = [node for node in blocked + possible if all(b.startswith("C") and "~" not in b for b in base["ofac"][node]["blockers"])]
    for node in pick(rng, company_blockers, PLAN["ofac_blockers"], taken, deep_first):
        number = company(node)
        questions.append(question(None, "ofac_blockers", number, names,
                                  f"Which direct shareholders of {label(names[number], number)} are blocked or possibly blocked parties whose stakes count "
                                  "toward its OFAC 50 Percent Rule aggregate? Give their UK company numbers.",
                                  SET_FORMAT, {"kind": "set", "value": sorted(company(b) for b in base["ofac"][node]["blockers"])},
                                  {"number": number}, False, WALK_SOURCE, seed_depth.get(node)))
    for regime, title in (("uk", "UK financial sanctions (OFSI general guidance 4.1)"), ("eu", "EU restrictive measures (EU Best Practices, paras 63 and 64)")):
        targets = [node for node, row in base[regime].items() if row["verdict"] != "none" and node not in every_seed and real_company(node, names)]
        regime_depth = register.downstream(seeds[regime])
        possible_first = lambda node: (base[regime][node]["verdict"] != "possible", -min(regime_depth.get(node, 1), 3))
        for node in pick(rng, targets, PLAN[f"{regime}_verdict"], taken, possible_first):
            number = company(node)
            questions.append(question(None, f"{regime}_verdict", number, names,
                                      f"Under {title}, is {label(names[number], number)} owned or controlled by a designated party, possibly owned or controlled, "
                                      "or not owned or controlled? The company is not itself designated.",
                                      VERDICT_FORMAT_REGIME, {"kind": "verdict", "regime": regime, "value": REGIME_LABEL[base[regime][node]["verdict"]]},
                                      {"number": number}, False, WALK_SOURCE, regime_depth.get(node)))

    graph = share_owns_graph(register)
    components = strongly_connected(graph)
    in_cycle = {node for component in components for node in component}
    simple = [component for component in components if len(component) in (2, 3) and simple_cycle(component, graph)
              and all(real_company(node, names) for node in component)]
    log.append(f"strongly connected components with more than one company: {len(components)}; simple 2- and 3-company cycles: {len(simple)}")
    rng.shuffle(simple)
    simple.sort(key=lambda component: -len(component))
    loops_chosen = []
    for component in simple[:2] + simple[-(PLAN["loop_members"] - 2):]:
        node = rng.choice(component)
        if node in taken:
            continue
        taken.add(node)
        loops_chosen.append((node, component))
    for node, component in loops_chosen:
        number = company(node)
        questions.append(question(None, "loop_members", number, names,
                                  f"Is {label(names[number], number)} part of a circular ownership loop, where it holds shares, directly or through other companies, "
                                  "in a company that holds shares in it? List the company numbers of the other companies in the loop, or [] if there is none.",
                                  SET_FORMAT, {"kind": "set", "value": sorted(company(m) for m in component if m != node)},
                                  {"number": number}, False, LOOP_SOURCE, len(component)))

    store_numbers = {company(node) for node in set(register.out) | set(register.into) if real_company(node, names)}
    with_parents = sorted(number for number in uk_leis if number in store_numbers and declared(number, uk_leis, parents, all_leis))
    without_parents = sorted(number for number in uk_leis if number in store_numbers and not declared(number, uk_leis, parents, all_leis)
                             and register.into.get("C" + number))
    log.append(f"GLEIF: UK LEIs read {sum(len(v) for v in uk_leis.values())} on {len(uk_leis)} numbers; on a store company with a declared parent: {len(with_parents)}; without: {len(without_parents)}")
    two_parent_first = lambda number: -min(len(declared(number, uk_leis, parents, all_leis)), 2)
    for number in pick(rng, with_parents, PLAN["declared_parents"], taken, two_parent_first):
        questions.append(question(None, "declared_parents", number, names,
                                  f"Which parent entities does GLEIF declare for {label(names[number], number)} as its direct or ultimate accounting consolidation parent? "
                                  "Give their LEIs, or [] if GLEIF declares none.",
                                  SET_FORMAT, {"kind": "set", "value": declared(number, uk_leis, parents, all_leis)},
                                  {"number": number}, False, GLEIF_SOURCE))

    candidates = [node for node in register.out if real_company(node, names) and node not in every_seed
                  and base["ofac"].get(node, {}).get("verdict") != "blocked" and len(register.out[node]) >= 1]
    rng.shuffle(candidates)
    what_if_positive, what_if_negative = [], []
    for node in candidates[:6000]:
        reach = register.downstream([node], limit=MAX_WHAT_IF_DEPTH + 1)
        if len(reach) > 60 or len(reach) < 2:
            continue
        after = register.verdicts("ofac", seeds["ofac"] + [node])
        newly = sorted(company(n) for n, row in after.items() if row["verdict"] == "blocked" and base["ofac"].get(n, {}).get("verdict") != "blocked" and n != node)
        if any(reach.get("C" + n, 99) > MAX_WHAT_IF_DEPTH for n in newly):
            continue
        if 2 <= len(newly) <= 10 and max(reach["C" + n] for n in newly) >= 2:
            what_if_positive.append((node, newly, max(reach["C" + n] for n in newly)))
        elif not newly and any(item["shares_lo"] is not None for item in register.out[node]) and len(what_if_negative) < 50:
            what_if_negative.append((node, newly, None))
        if len(what_if_positive) >= 40 and len(what_if_negative) >= 20:
            break
    log.append(f"what-if candidates tried until {len(what_if_positive)} positive and {len(what_if_negative)} negative cases were found")
    for kind_list, count, negative in ((what_if_positive, PLAN["what_if"], False), (what_if_negative, PLAN["neg_what_if"], True)):
        rng.shuffle(kind_list)
        used = 0
        for node, newly, depth in kind_list:
            if used == count or node in taken:
                continue
            taken.add(node)
            used += 1
            number = company(node)
            questions.append(question(None, "what_if", number, names,
                                      f"If {label(names[number], number)} were added to the OFAC SDN list today, which other UK companies would become blocked "
                                      "(a lower-bound aggregate of 50% or more) that are not blocked now? Give their company numbers, or [] if none.",
                                      SET_FORMAT, {"kind": "set", "value": newly},
                                      {"number": number}, negative, WALK_SOURCE, depth))

    flagged = set(base["ofac"]) | set(base["uk"]) | set(base["eu"])
    upstream = sorted({item["owner"] for node in blocked for item in register.into.get(node, ())
                       if real_company(item["owner"], names) and item["owner"] not in flagged and item["owner"] not in every_seed})
    for node in pick(rng, upstream, PLAN["neg_ofac_upstream"], taken):
        number = company(node)
        questions.append(question(None, "ofac_verdict", number, names,
                                  f"Under the OFAC 50 Percent Rule, is {label(names[number], number)} blocked, possibly blocked, or not blocked? "
                                  "The company is not itself on the OFAC list.",
                                  VERDICT_FORMAT_OFAC, {"kind": "verdict", "regime": "ofac", "value": "not blocked"},
                                  {"number": number}, True, WALK_SOURCE))
    chained = [node for node, items in register.into.items() if real_company(node, names) and node not in flagged and node not in every_seed
               and any(register.into.get(item["owner"]) for item in items if item["owner"].startswith("C"))]
    random_count = PLAN["neg_ofac_random"] + PLAN["neg_ofac_upstream"] - sum(1 for item in questions if item["type"] == "ofac_verdict" and item["negative"])
    for node in pick(rng, chained, random_count, taken):
        number = company(node)
        questions.append(question(None, "ofac_verdict", number, names,
                                  f"Under the OFAC 50 Percent Rule, is {label(names[number], number)} blocked, possibly blocked, or not blocked? "
                                  "The company is not itself on the OFAC list.",
                                  VERDICT_FORMAT_OFAC, {"kind": "verdict", "regime": "ofac", "value": "not blocked"},
                                  {"number": number}, True, WALK_SOURCE))
    for regime, title, other in (("uk", "UK financial sanctions (OFSI general guidance 4.1)", ("ofac",)),
                                 ("eu", "EU restrictive measures (EU Best Practices, paras 63 and 64)", ("ofac", "uk"))):
        pool = [node for node in set().union(*(base[o] for o in other), base[regime])
                if (any(base[o].get(node, {}).get("verdict", "none") != "none" for o in other) or node in base[regime])
                and base[regime].get(node, {}).get("verdict", "none") == "none"
                and node not in every_seed and real_company(node, names)]
        below_threshold_first = lambda node: node not in base[regime]
        for node in pick(rng, sorted(pool), PLAN[f"neg_{regime}"], taken, below_threshold_first):
            number = company(node)
            questions.append(question(None, f"{regime}_verdict", number, names,
                                      f"Under {title}, is {label(names[number], number)} owned or controlled by a designated party, possibly owned or controlled, "
                                      "or not owned or controlled? The company is not itself designated.",
                                      VERDICT_FORMAT_REGIME, {"kind": "verdict", "regime": regime, "value": "not owned or controlled"},
                                      {"number": number}, True, WALK_SOURCE))
    no_loop = [node for node in register.out if real_company(node, names) and node not in in_cycle
               and any(register.into.get(item["owned"]) and item["owned"].startswith("C") for item in register.out[node])
               and register.into.get(node)]
    for node in pick(rng, sorted(no_loop), PLAN["neg_loop"], taken):
        number = company(node)
        questions.append(question(None, "loop_members", number, names,
                                  f"Is {label(names[number], number)} part of a circular ownership loop, where it holds shares, directly or through other companies, "
                                  "in a company that holds shares in it? List the company numbers of the other companies in the loop, or [] if there is none.",
                                  SET_FORMAT, {"kind": "set", "value": []}, {"number": number}, True, LOOP_SOURCE))
    for number in pick(rng, without_parents, PLAN["neg_declared"], taken):
        questions.append(question(None, "declared_parents", number, names,
                                  f"Which parent entities does GLEIF declare for {label(names[number], number)} as its direct or ultimate accounting consolidation parent? "
                                  "Give their LEIs, or [] if GLEIF declares none.",
                                  SET_FORMAT, {"kind": "set", "value": []}, {"number": number}, True, GLEIF_SOURCE))

    shortfall = sum(PLAN.values()) - len(questions)
    for node in pick(rng, blocked + possible, max(shortfall, 0), taken, deep_first):
        number = company(node)
        questions.append(question(None, "ofac_verdict", number, names,
                                  f"Under the OFAC 50 Percent Rule, is {label(names[number], number)} blocked, possibly blocked, or not blocked? "
                                  "The company is not itself on the OFAC list.",
                                  VERDICT_FORMAT_OFAC, {"kind": "verdict", "regime": "ofac", "value": OFAC_LABEL[base["ofac"][node]["verdict"]]},
                                  {"number": number}, False, WALK_SOURCE, seed_depth.get(node)))
    log.append(f"planned {sum(PLAN.values())}; short by {max(shortfall, 0)} (pools too small), topped up with OFAC verdict questions")
    rng.shuffle(questions)
    for position, item in enumerate(questions, 1):
        item["id"] = f"q{position:02d}"
    return questions, base


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--workers", type=int, default=8)
    args = parser.parse_args()
    started = time.time()
    SET_DIR.mkdir(parents=True, exist_ok=True)
    seeds, statements, store_names = store_seeds()
    SEEDS_FILE.write_text(json.dumps({"store": DATABASE.name, "statements": statements, "seeds": seeds}, indent=1) + "\n")
    agree, cases = fixture_agreement()
    edges, names, zips, cached = raw_edges(seeds, args.workers)
    dissolved_names = 0
    for number, name in store_names.items():
        if number not in names:
            names[number] = name
            dissolved_names += 1
    register = Register(edges)
    uk_leis, parents, all_leis, gleif_cached = gleif_extract()
    log = [f"command: .venv-agent/bin/python scripts/agent_ab_build_set.py",
           "answer key: computed in plain Python from raw files; no graph tool, no Cypher verdict and no store path is read for any answer",
           "the store supplies only the strongly listed parties (the listing join, shared by both arms), frozen in evals/agent_ab/seeds.json, "
           "and the names of dissolved companies, used in question text only",
           f"seeds: ofac {len(seeds['ofac'])}, uk {len(seeds['uk'])}, eu {len(seeds['eu'])}",
           f"rule fixtures (tests/ofac_faq401_fixture, OFAC FAQ 398/399/401, OFSI 4.1, EU 11623/24) through scripts/ownership_rules.py: {agree} of {cases} cases agree",
           f"raw PSC snapshot: {zips} zips, {len(edges)} current edges kept (corporate and legal-person owners with a registration number, or with none when the owner is a listed party keyed by name as in "
           f"scripts/independent_walk.py; persons matching a seed, on any company in the register, the scope of the store and of scripts/independent_walk.py){' (cache)' if cached else ''}",
           f"company names: data/work/company_names.csv, plus {dissolved_names} UK companies it lacks (dissolved) named from the store, so dissolved companies can be asked about",
           f"GLEIF golden copy 2026-12-02{' (cache)' if gleif_cached else ''}"]
    if agree != cases:
        sys.exit("rule fixtures disagree with scripts/ownership_rules.py; key not written")
    questions, base = build(register, names, seeds, uk_leis, parents, all_leis, log)
    for regime in ("ofac", "uk", "eu"):
        tally = defaultdict(int)
        for row in base[regime].values():
            tally[row["verdict"]] += 1
        log.append(f"independent verdicts {regime}: " + ", ".join(f"{k} {v}" for k, v in sorted(tally.items())))
    body = "".join(json.dumps(item, sort_keys=True) + "\n" for item in questions)
    QUESTIONS.write_text(body)
    digest = hashlib.sha256(body.encode()).hexdigest()
    DIGEST.write_text(f"{digest}  questions.jsonl\n")
    kinds = defaultdict(lambda: [0, 0])
    for item in questions:
        kinds[item["type"]][item["negative"]] += 1
    log.append(f"questions: {len(questions)}, negatives: {sum(item['negative'] for item in questions)}")
    log += [f"  {kind}: {pos} positive, {neg} negative" for kind, (pos, neg) in sorted(kinds.items())]
    log.append(f"sha256 {digest}")
    log.append("hops: for verdict, band and blocker questions the shortest path in register hops from a listed party; for loops the loop size; for what-if the deepest newly blocked company below the designated one")
    log += [f"  {item['id']} {item['type']}{' (negative)' if item['negative'] else ''} {item['number']} {item['name']}: {json.dumps(item['key'])}"
            f"{'' if item['hops'] is None else ' hops ' + str(item['hops'])}" for item in questions]
    log.append(f"seconds: {time.time() - started:.0f}")
    OUTPUT.write_text("\n".join(log) + "\n")
    print("\n".join(log))


if __name__ == "__main__":
    main()
