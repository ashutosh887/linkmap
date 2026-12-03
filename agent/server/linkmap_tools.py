import atexit
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import sanctions_verdicts as sv
import what_if as wi
from build_sanctions import normalise
from independent_walk import person_key as register_person_key

HERE = Path(__file__).resolve().parent
DATABASE = ROOT / "linkmap.rl"
WORK = ROOT / "data" / "work"
NUMBER = re.compile(r"^(?:[A-Z]{2}\d{6}|\d{1,8})$")
REGIMES = ("ofac", "uk", "eu")
REGIME_QUERY = {"ofac": "queries/ofac_50.cypher", "uk": "queries/uk_owned_or_controlled.cypher", "eu": "queries/eu_owned_or_controlled.cypher"}
REGIME_LABEL = {"ofac": "OFAC 50 Percent Rule", "uk": "UK OFSI general guidance 4.1", "eu": "EU Best Practices 11623/24 paras 63-64"}
NOT_FOUND = {"ofac": "not blocked", "uk": "not owned or controlled", "eu": "not owned or controlled"}
PATH_LIMIT = 3
LIST_LIMIT = 50


def pad(number):
    value = str(number).strip().upper()
    return value.zfill(8) if value.isdigit() else value


def psc_id(owned, owner, notified_on):
    return f"psc:{owned}<-{owner}@{notified_on or ''}"


def envelope(tool, params, cypher_files, source_ids, result, source="linkmap.rl"):
    if params.get("number"):
        source_ids = list(source_ids) + [f"companies_house:{params['number']}"]
    return {"tool": tool, "source": source, "cypher_file": cypher_files, "params": params,
            "source_record_ids": sorted(dict.fromkeys(source_ids)), "result": result}


class GraphTools:
    def __init__(self, database=DATABASE, scratch=None):
        import relate
        self.database = Path(database).resolve()
        self.scratch = Path(scratch or tempfile.mkdtemp(prefix="linkmap-mcp-"))
        self.scratch.mkdir(parents=True, exist_ok=True)
        self.copy = self.scratch / "linkmap-scratch.rl"
        shutil.copyfile(self.database, self.copy)
        atexit.register(shutil.rmtree, self.scratch, True)
        self.connection = relate.connect(str(self.copy))
        self.connection.statement_timeout = 300
        self.lock = threading.Lock()
        self.long_loops = None

    def text(self, relative):
        base = HERE if relative.startswith("cypher/") else ROOT
        return (base / relative).read_text()

    def cite(self, relative):
        return f"agent/server/{relative}" if relative.startswith("cypher/") else relative

    def run(self, relative, params=None):
        return [dict(row) for row in self.connection.execute(self.text(relative), params or {})]

    def close(self):
        self.connection.close()
        shutil.rmtree(self.scratch, ignore_errors=True)

    def search_company(self, query):
        with self.lock:
            value = query.strip()
            if NUMBER.match(value.upper()):
                params = {"number": pad(value)}
                rows = self.run("cypher/company_by_number.cypher", params)
                files = ["agent/server/cypher/company_by_number.cypher"]
            else:
                params = {"q": value}
                rows = self.run("queries/search_company.cypher", params)
                files = ["queries/search_company.cypher"]
            return envelope("search_company", params, files, [f"companies_house:{row['number']}" for row in rows], {"companies": rows})

    def direct_owners(self, number):
        return self.run("cypher/direct_owners.cypher", {"number": number})

    def ownership_chain(self, number):
        with self.lock:
            params = {"number": pad(number)}
            chains = self.run("queries/ownership_chains.cypher", params)
            effective = self.run("queries/effective_ownership.cypher", params)
            controls = self.run("queries/control_paths.cypher", params)
            rel_ids = sorted({rid for chain in chains for rid in chain.get("rel_ids") or []})
            records = {row["rid"]: row for row in self.run("cypher/edge_records.cypher", {"rel_ids": rel_ids})} if rel_ids else {}
            ids = []
            for chain in chains:
                chain["psc_rows"] = [psc_id(records[rid]["owned"], records[rid]["owner_id"], records[rid]["notified_on"])
                                     for rid in reversed(chain.pop("rel_ids") or []) if rid in records]
                ids += chain["psc_rows"]
            for row in controls:
                row.pop("rel_id", None)
                row["psc_row"] = psc_id(params["number"], row["controller_id"], row["notified_on"])
                ids.append(row["psc_row"])
            files = ["queries/ownership_chains.cypher", "queries/effective_ownership.cypher", "queries/control_paths.cypher",
                     "agent/server/cypher/edge_records.cypher"]
            return envelope("ownership_chain", params, files, ids,
                            {"chains_to_ultimate_owners": chains[:LIST_LIMIT], "chains_total": len(chains),
                             "effective_owners": effective[:LIST_LIMIT], "control_without_shares": controls,
                             "note": "chains of 1 to 4 OWNS hops; stakes are the register's bands; chain_lo and chain_hi multiply the bands along the chain"})

    def listed_paths(self, number):
        rows = self.run("cypher/listed_paths.cypher", {"number": number})
        for row in rows:
            row["psc_rows"] = [psc_id(row["nodes"][i + 1]["id"], row["nodes"][i]["id"], row["edges"][i]["notified_on"]) for i in range(len(row["edges"]))]
        return rows

    def regime_view(self, regime, number, owners, paths):
        rows = self.run(REGIME_QUERY[regime], {"number": number})
        row = rows[0] if rows else None
        view = {"ofac": sv.ofac_view, "uk": sv.uk_view, "eu": sv.regime_view}[regime](row)
        listed_key = "directly_designated" if regime == "uk" else "directly_listed"
        directly = bool(row and row.get(listed_key))
        by_name = {}
        for owner in owners:
            by_name.setdefault(owner["owner_name"] or owner["owner_id"], owner["owner_id"])
        for path in paths:
            for node in path["nodes"]:
                by_name.setdefault(node["name"], node["id"])
        if view is None:
            return {"rule": REGIME_LABEL[regime], "verdict": NOT_FOUND[regime], "directly_listed": directly, "blockers": []}, []
        blockers = []
        ids = []
        for blocker in view["blockers"]:
            number_or_key = by_name.get(blocker["name"])
            item = {key: blocker.get(key) for key in ("name", "kind", "listed", "blocked_by_rule", "confirmed_blocked", "lo_pct", "hi_pct",
                                                      "holds_over_50", "may_hold_over_50", "controls", "control_basis", "exact_id", "dob_match", "chains")
                    if key in blocker}
            item["id"] = number_or_key
            item["paths"] = blocker.get("paths", [])[:PATH_LIMIT]
            cited = [p for p in paths if p[regime] and [n["name"] for n in p["nodes"]] in [list(x) for x in blocker.get("paths", [])]]
            item["cited_paths"] = [{"psc_rows": p["psc_rows"], "listing_ids": p[regime]} for p in cited[:PATH_LIMIT]]
            for p in cited[:PATH_LIMIT]:
                ids += p["psc_rows"] + p[regime]
            ids += [psc_id(number, o["owner_id"], o["notified_on"]) for o in owners if o["owner_id"] == number_or_key]
            blockers.append(item)
        result = {"rule": REGIME_LABEL[regime], "verdict": view["verdict"], "directly_listed": directly, "blockers": blockers}
        for key in ("lo_pct", "hi_pct", "owned", "possible", "controlled"):
            if key in view:
                result[key] = view[key]
        if result["verdict"] == "possibly owned":
            result["verdict"] = "possibly owned or controlled"
        return result, ids

    def sanctions_rulings(self, number):
        with self.lock:
            params = {"number": pad(number)}
            owners = self.direct_owners(params["number"])
            paths = self.listed_paths(params["number"])
            result, ids = {}, [psc_id(params["number"], owner["owner_id"], owner["notified_on"]) for owner in owners]
            for regime in REGIMES:
                result[regime], cited = self.regime_view(regime, params["number"], owners, paths)
                ids += cited
            result["witness"] = self.run("queries/witness.cypher", params)
            result["note"] = ("verdicts use the memo's views (scripts/sanctions_verdicts.py) over the unchanged queries; lo uses the register's lower share bounds, "
                              "hi the upper bounds; witness: k of n edges the ownership chains rest on")
            files = list(REGIME_QUERY.values()) + ["queries/witness.cypher", "agent/server/cypher/direct_owners.cypher", "agent/server/cypher/listed_paths.cypher"]
            return envelope("sanctions_rulings", params, files, ids, result)

    def why_blocked(self, number, regime="ofac"):
        with self.lock:
            params = {"number": pad(number), "regime": regime}
            owners = self.direct_owners(params["number"])
            paths = self.listed_paths(params["number"])
            regimes = REGIMES if regime == "all" else (regime,)
            result, ids, files = {}, [], []
            for name in regimes:
                view, cited = self.regime_view(name, params["number"], owners, paths)
                evidence = [p for p in paths if p[name] and (name != "ofac" or all(e["type"] == "OWNS" for e in p["edges"]))]
                result[name] = {"verdict": view["verdict"], "lo_pct": view.get("lo_pct"), "hi_pct": view.get("hi_pct"),
                                "directly_listed": view["directly_listed"], "blockers": view["blockers"],
                                "paths_from_listed_parties": [{"nodes": p["nodes"], "edges": p["edges"], "psc_rows": p["psc_rows"], "listing_ids": p[name]}
                                                              for p in evidence[:8]],
                                "paths_total": len(evidence)}
                ids += cited
                for p in evidence[:8]:
                    ids += p["psc_rows"] + p[name]
                files.append(REGIME_QUERY[name])
            files += ["agent/server/cypher/listed_paths.cypher", "agent/server/cypher/direct_owners.cypher"]
            result["how_to_rerun"] = "relate --database linkmap.rl --read-only --param number='\"<number>\"' \"$(cat <cypher_file>)\""
            return envelope("why_blocked", params, files, ids, result)

    def what_if_designate(self, number=None, person_key=None):
        with self.lock:
            connection = self.connection
            if person_key:
                params = {"person_key": person_key}
                found = self.run("cypher/person_by_key.cypher", {"key": person_key})
                party = {"id": found[0]["id"], "kind": "Person", "name": found[0]["name"]} if found else None
            else:
                params = {"number": pad(number or "")}
                party = connection.execute(wi.COMPANY, {"key": params["number"]}).single()
                party = dict(party) if party else None
            if party is None:
                return envelope("what_if_designate", params, [], [], {"error": "party not found"})
            before = wi.screen(connection)
            connection.autocommit = False
            try:
                connection.execute(wi.DESIGNATE, {"id": party["id"]})
                inside = connection.execute(wi.COUNT_WHATIF).single()["n"]
                after = wi.screen(connection)
            finally:
                connection.rollback()
                connection.autocommit = True
            left = connection.execute(wi.COUNT_WHATIF).single()["n"]
            restored = wi.screen(connection) == before
            key = params.get("number")
            newly = [after[n] for n in after if n not in before or (after[n]["confirmed"] and not before[n]["confirmed"])]
            newly = sorted((row for row in newly if row["number"] != key), key=lambda row: (-row["lo_pct"], row["number"]))
            compact = [{"number": row["number"], "name": row["name"], "lo_pct": row["lo_pct"], "hi_pct": row["hi_pct"], "confirmed": row["confirmed"]} for row in newly]
            result = {"party": {"name": party["name"], "kind": party["kind"], "number": key, "person_key": person_key},
                      "blocked_or_possible_before": len(before), "blocked_or_possible_after": len(after),
                      "newly_blocked_confirmed": [row for row in compact if row["confirmed"]][:LIST_LIMIT],
                      "newly_possibly_blocked": [row for row in compact if not row["confirmed"]][:LIST_LIMIT],
                      "designation_nodes_inside_transaction": inside, "designation_nodes_after_rollback": left,
                      "screening_after_rollback_equals_before": restored,
                      "note": "OFAC 50 Percent Rule only; the designation is written inside a transaction on a scratch copy and rolled back"}
            ids = [f"companies_house:{row['number']}" for row in compact]
            return envelope("what_if_designate", params, ["queries/ofac_50_all.cypher", "scripts/what_if.py"], ids, result)

    def loops(self, number):
        with self.lock:
            params = {"number": pad(number)}
            short = self.run("web/queries/ownership_loops.cypher", params)
            if self.long_loops is None:
                self.long_loops = self.run("queries/ownership_loops_long.cypher")
            long = [row for row in self.long_loops if params["number"] in row["numbers"]]
            loops, ids = [], []
            for row in short + long:
                members = row["numbers"]
                links = []
                for i, owner in enumerate(members):
                    owned = members[(i + 1) % len(members)]
                    for edge in self.direct_owners(owned):
                        if edge["owner_id"] == owner and edge["type"] == "OWNS":
                            links.append({"owner": owner, "owned": owned, "shares_lo": edge["shares_lo"], "shares_hi": edge["shares_hi"],
                                          "psc_row": psc_id(owned, owner, edge["notified_on"])})
                ids += [link["psc_row"] for link in links]
                loops.append({"size": row["size"], "members": members, "names": row["names"], "links": links,
                              "circular_lo": row.get("circular_lo"), "circular_hi": row.get("circular_hi")})
            files = ["web/queries/ownership_loops.cypher", "queries/ownership_loops_long.cypher", "agent/server/cypher/direct_owners.cypher"]
            return envelope("loops", params, files, ids,
                            {"in_a_loop": bool(loops), "loops": loops,
                             "note": "2- and 3-company loops through the company, plus loops of 4 to 14 companies; each member owns the next and the last owns the first"})

    def declared_parents(self, number):
        with self.lock:
            params = {"number": pad(number)}
            rows = self.run("queries/declared_parents.cypher", params)
            ids = [f"gleif:{row['lei']}" for row in rows] + [f"gleif:{row['parent_lei']}" for row in rows] + \
                  [f"gleif_rr:{row['lei']}->{row['parent_lei']}:{row['kind']}" for row in rows]
            return envelope("declared_parents", params, ["queries/declared_parents.cypher"], ids,
                            {"parents": rows, "note": "GLEIF Level 2 accounting consolidation; carries no percentage, so no sanctions rule multiplies it"})

    def chain_gaps(self, number):
        with self.lock:
            params = {"number": pad(number)}
            branches = self.run("queries/incomplete_branches.cypher", params)
            flags = self.run("queries/psc_flags.cypher", params)
            ids = [f"companies_house:{row['owner_id']}" for row in branches]
            return envelope("chain_gaps", params, ["queries/incomplete_branches.cypher", "queries/psc_flags.cypher"], ids,
                            {"chain_ends": branches[:LIST_LIMIT], "chain_ends_total": len(branches), "register_flags": flags,
                             "note": "where each ownership chain stops: external = an owner with no UK register entry, beyond_cap = the chain goes on past 6 hops"})


class FlatTools:
    LISTS = (("OFAC", "sanctions.csv", "sdn_id", "sanction_ids.csv", "ofac"),
             ("UK", "uk_sanctions.csv", "uk_id", "uk_sanction_ids.csv", "uk"),
             ("EU", "eu_sanctions.csv", "list_id", "eu_sanction_ids.csv", "eu"))

    def __init__(self, work=WORK):
        self.work = Path(work)
        self.entries = []
        self.by_number = {}
        for label, names_file, column, ids_file, prefix in self.LISTS:
            with (self.work / names_file).open(newline="", encoding="utf-8") as handle:
                for row in csv.DictReader(handle):
                    self.entries.append({"list": label, "id": row[column], "name": row["name"], "normalised": row["normalised_name"],
                                         "tokens": set(row["normalised_name"].split()), "type": row["type"], "programs": row.get("programs", ""),
                                         "alias": "ALIAS" in row["source"], "record": f"{prefix}:{row[column]}"})
            with (self.work / ids_file).open(newline="", encoding="utf-8") as handle:
                for row in csv.DictReader(handle):
                    self.by_number.setdefault(pad(row["number"]), []).append({"list": label, "id": row[column], "record": f"{prefix}:{row[column]}"})
        self.parts = sorted(p for p in self.work.glob("psc_*.tsv") if p.stem.split("_")[1].isdigit())

    def sanctions_list_search(self, name, regime="all"):
        params = {"name": name, "regime": regime}
        wanted = {"ofac": "OFAC", "uk": "UK", "eu": "EU"}.get(regime)
        query = name.strip()
        hits = []
        if NUMBER.match(query.upper()):
            for item in self.by_number.get(pad(query), []):
                if wanted in (None, item["list"]):
                    primary = next((e for e in self.entries if e["record"] == item["record"] and not e["alias"]), None)
                    hits.append({"list": item["list"], "id": item["id"], "name": primary["name"] if primary else "", "match": "registration number",
                                 "record": item["record"]})
        normalised = normalise(query, "entity")
        tokens = set(normalised.split())
        exact = [e for e in self.entries if e["normalised"] == normalised]
        partial = [e for e in self.entries if tokens and e["normalised"] != normalised and tokens <= e["tokens"]]
        for match, group in (("exact normalised name", exact), ("all words present", partial)):
            for e in group:
                if wanted in (None, e["list"]):
                    hits.append({"list": e["list"], "id": e["id"], "name": e["name"], "type": e["type"], "programs": e["programs"],
                                 "alias": e["alias"], "match": match, "record": e["record"]})
        hits = hits[:20]
        files = [str(Path("data/work") / f) for _, f, _, ids, _ in self.LISTS for f in (f, ids)]
        return {"tool": "sanctions_list_search", "source": "sanctions lists (OFAC SDN, UK, EU) as normalised by scripts/build_sanctions.py",
                "cypher_file": [], "source_file": files, "params": params,
                "source_record_ids": sorted(dict.fromkeys(h["record"] for h in hits)),
                "result": {"matches": hits, "normalised_query": normalised,
                           "note": "names are compared after upper-casing, dropping punctuation and suffixes such as LTD and LIMITED"}}

    def psc_direct_owners(self, company_number):
        number = pad(company_number)
        params = {"company_number": number}
        completed = subprocess.run(["grep", "-h", f"^{number}\t", *map(str, self.parts)], capture_output=True, text=True, env={**os.environ, "LC_ALL": "C"})
        owners = []
        for line in completed.stdout.splitlines():
            fields = line.split("\t")
            row = dict(zip(["company_number", "kind", "name", "birth_year", "birth_month", "registration_number", "shares_lo", "shares_hi",
                            "voting_lo", "voting_hi", "appoints", "influence", "notified_on"], fields))
            kind = {"I": "individual", "C": "corporate", "L": "legal person"}.get(row["kind"], row["kind"])
            if row["kind"] == "C" and row["registration_number"].strip():
                owner = pad(row["registration_number"])
            elif row["kind"] == "I":
                owner = register_person_key(row["name"], row["birth_year"], row["birth_month"])
            else:
                owner = row["name"]
            owners.append({"kind": kind, "name": row["name"], "registration_number": row["registration_number"],
                           "birth": f"{row['birth_year']}-{row['birth_month']}" if row["birth_year"] else "",
                           "shares": f"{row['shares_lo']}-{row['shares_hi']}%" if row["shares_lo"] else "",
                           "voting": f"{row['voting_lo']}-{row['voting_hi']}%" if row["voting_lo"] else "",
                           "appoints_directors": row["appoints"] == "1", "significant_influence": row["influence"] == "1",
                           "notified_on": row["notified_on"], "record": psc_id(number, owner, row["notified_on"])})
        return {"tool": "psc_direct_owners", "source": "raw Companies House PSC rows (scripts/extract_psc.py output of the 2026-12-01 snapshot)",
                "cypher_file": [], "source_file": ["data/work/psc_<n>.tsv"], "params": params,
                "source_record_ids": [o["record"] for o in owners],
                "result": {"company_number": number, "direct_owners": owners,
                           "note": "current persons with significant control filed for this one company; owners of the owners need another lookup"}}


def dumps(payload, limit=60000):
    text = json.dumps(payload, default=str, ensure_ascii=False)
    if len(text) > limit:
        text = text[:limit] + '..."[truncated]"'
    return text
