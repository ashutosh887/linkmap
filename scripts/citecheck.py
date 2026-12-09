import argparse
import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from agent_ab_layout import trial_dir, trial_label, trials_in

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
QUESTIONS = ROOT / "evals" / "agent_ab" / "questions.jsonl"
TRANSCRIPTS = ROOT / "results" / "agent_ab"
OUTPUT = ROOT / "results" / "citecheck.txt"
RAW_PSC = ROOT / "data" / "work"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
MODELS = {"deepseek.v3.2": "DeepSeek V3.2", "zai.glm-5": "GLM-5"}
ARMS = {"graph": "with LinkMap", "flat": "without LinkMap"}
REGIME_OF = {"ofac_verdict": "ofac", "ofac_band": "ofac", "ofac_blockers": "ofac", "uk_verdict": "uk", "eu_verdict": "eu", "what_if": "ofac"}
LIST_LABELS = {"ofac": ("Sanctioned", "sdn_id", "LISTED_AS"), "uk": ("UKDesignated", "uk_id", "UK_LISTED_AS"), "eu": ("EUDesignated", "list_id", "EU_LISTED_AS")}
PSC_ID = re.compile(r"^psc:(?P<owned>[^<]+)<-(?P<owner>.+)@(?P<date>[0-9-]*)$")
RR_ID = re.compile(r"^gleif_rr:(?P<child>[A-Z0-9]{20})->(?P<parent>[A-Z0-9]{20}):(?P<kind>\w+)$")
LISTING_ID = re.compile(r"^(?P<list>ofac|uk|eu):(?P<id>\S+)$")
BAND_TEXT = re.compile(r"(\d{2,3})\s*%?\s*(?:-|–|to)\s*(\d{2,3})\s*%")
KINDS = ("psc", "companies_house", "list entry", "gleif", "gleif_rr", "unrecognised id", "answer company", "answer lei", "answer percentage", "prose band")


def pad(value):
    text = str(value).strip().upper()
    return text.zfill(8) if text.isdigit() else text


def parse_answer(content):
    if not content:
        return None
    text = content.strip()
    candidates = re.findall(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL) + [text]
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        candidates.append(text[start:end + 1])
    for candidate in candidates:
        try:
            value = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if isinstance(value, dict):
            return value
    return None


def load_transcripts():
    questions = {}
    for line in QUESTIONS.read_text().splitlines():
        if line.strip():
            question = json.loads(line)
            questions[question["id"]] = question
    runs = []
    for model in MODELS:
        for arm, trial in [(arm, trial) for arm in ARMS for trial in trials_in(TRANSCRIPTS / model / arm)]:
            for path in sorted(trial_dir(TRANSCRIPTS / model / arm, trial).glob("q*.jsonl")):
                events = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
                finals = [event for event in events if event["event"] == "model" and not event["message"].get("tool_calls")]
                content = finals[-1]["message"].get("content") or "" if finals else ""
                tool_text = "\n".join(event.get("content") or "" for event in events if event["event"] == "tool")
                parsed = parse_answer(content) or {}
                runs.append({"model": model, "arm": arm, "trial": trial, "id": path.stem, "question": questions[path.stem], "content": content,
                             "tool_text": tool_text, "answer": parsed.get("answer"), "citations": parsed.get("citations") or [],
                             "path": str(path.relative_to(ROOT))})
    return runs


def as_list(value):
    if isinstance(value, list):
        return value
    if isinstance(value, str) and value.strip():
        return [value]
    return []


def collect(runs):
    want = {"numbers": set(), "persons": set(), "owned": set(), "targets": set(), "down": set(), "leis": set(), "rr": {},
            "ofac": set(), "uk": set(), "eu": set()}
    for run in runs:
        question = run["question"]
        number = pad(question["number"])
        want["targets"].add(number)
        want["down"].add(number)
        for citation in run["citations"]:
            text = str(citation).strip()
            psc = PSC_ID.match(text)
            rr = RR_ID.match(text)
            listing = LISTING_ID.match(text)
            if psc:
                want["owned"].add(pad(psc["owned"]))
            elif text.startswith("companies_house:"):
                want["numbers"].add(pad(text.split(":", 1)[1]))
            elif rr:
                want["rr"][text] = {"id": text, "child": rr["child"], "parent": rr["parent"]}
            elif text.startswith("gleif:"):
                want["leis"].add(text.split(":", 1)[1])
            elif listing:
                want[listing["list"]].add(listing["id"])
        if question["type"] in ("ofac_blockers", "loop_members", "what_if"):
            for item in as_list(run["answer"]):
                value = pad(item)
                if re.fullmatch(r"[A-Z0-9]{8}", value):
                    want["numbers"].add(value)
                else:
                    want["persons"].add(str(item).strip().lower())
        if question["type"] == "declared_parents":
            want["leis"].update(str(item).strip().upper() for item in as_list(run["answer"]))
    return want


def store_statements(want):
    named = {
        "companies": ("UNWIND $numbers AS n OPTIONAL MATCH (c:Company {number: n}) RETURN n, c IS NOT NULL AS found, c.name AS name", {"numbers": sorted(want["numbers"] | want["targets"])}),
        "persons": ("UNWIND $keys AS k OPTIONAL MATCH (p:Person {key: k}) RETURN k, p IS NOT NULL AS found", {"keys": sorted(want["persons"])}),
        "edges": ("UNWIND $owned AS n MATCH (c:Company {number: n})<-[r:OWNS|CONTROLS]-(o) "
                  "RETURN n AS owned, coalesce(o.number, o.key) AS owner, o.name AS owner_name, type(r) AS type, r.shares_lo AS shares_lo, "
                  "r.shares_hi AS shares_hi, r.voting_lo AS voting_lo, r.voting_hi AS voting_hi, r.notified_on AS notified_on",
                  {"owned": sorted(want["owned"] | want["targets"])}),
        "up": ("UNWIND $targets AS n MATCH (t:Company {number: n})<-[:OWNS|CONTROLS*1..6]-(u) RETURN n, collect(DISTINCT coalesce(u.number, u.key)) AS ids",
               {"targets": sorted(want["targets"])}),
        "down": ("UNWIND $down AS n MATCH (t:Company {number: n})-[:OWNS|CONTROLS*1..6]->(d:Company) RETURN n, collect(DISTINCT d.number) AS ids",
                 {"down": sorted(want["down"])}),
        "leis": ("UNWIND $leis AS x OPTIONAL MATCH (e:LegalEntity {lei: x}) RETURN x, e IS NOT NULL AS found", {"leis": sorted(want["leis"])}),
        "own_leis": ("UNWIND $targets AS n MATCH (c:Company {number: n})-[:HAS_LEI]->(e:LegalEntity) OPTIONAL MATCH (e)<-[r:CONSOLIDATES]-(p:LegalEntity) "
                     "RETURN n, e.lei AS lei, collect(p.lei) AS parents", {"targets": sorted(want["targets"])}),
        "rr": ("UNWIND $rr AS x OPTIONAL MATCH (c:LegalEntity {lei: x.child})<-[r:CONSOLIDATES]-(p:LegalEntity {lei: x.parent}) RETURN x.id AS id, collect(r.kind) AS kinds",
               {"rr": list(want["rr"].values())}),
    }
    for prefix, (label, key, link) in LIST_LABELS.items():
        named[prefix] = (f"UNWIND ${prefix}_ids AS i OPTIONAL MATCH (s:{label} {{{key}: i}}) OPTIONAL MATCH (n)-[:{link}]->(s) "
                         f"RETURN i, count(s) > 0 AS found, collect(DISTINCT s.name) AS names, collect(DISTINCT coalesce(n.number, n.key)) AS linked",
                         {f"{prefix}_ids": sorted(want[prefix])})
    return named


def run_store(database, named):
    parameters = {}
    for _statement, params in named.values():
        parameters.update(params)
    command = [RELATE, "--database", str(database), "--read-only", "--mode", "envelope", "--timeout", "600000"]
    for name, value in parameters.items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    completed = subprocess.run(command + ["-c", "; ".join(statement for statement, _params in named.values())], capture_output=True, text=True)
    if completed.returncode != 0:
        sys.exit(f"relate exited {completed.returncode}: {(completed.stderr or completed.stdout)[:500]}")
    envelopes = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
    return {name: envelope["rows"] for name, envelope in zip(named, envelopes)}


def raw_psc_rows(owned_numbers):
    parts = sorted(p for p in RAW_PSC.glob("psc_*.tsv") if p.stem.split("_")[1].isdigit())
    if not parts or not owned_numbers:
        return None
    patterns = "\n".join(f"^{number}\t" for number in sorted(owned_numbers))
    completed = subprocess.run(["grep", "-h", "-f", "/dev/stdin", *map(str, parts)], input=patterns, capture_output=True, text=True,
                               env={**os.environ, "LC_ALL": "C"})
    found = defaultdict(list)
    for line in completed.stdout.splitlines():
        fields = line.split("\t")
        if len(fields) >= 13:
            found[fields[0]].append({"kind": fields[1], "name": fields[2], "registration_number": fields[5], "notified_on": fields[12]})
    return found


def index_store(rows):
    store = {"companies": {row["n"]: row for row in rows["companies"]}, "persons": {row["k"]: row["found"] for row in rows["persons"]},
             "edges": defaultdict(list), "up": {row["n"]: set(row["ids"]) for row in rows["up"]},
             "down": {row["n"]: set(row["ids"]) for row in rows["down"]}, "leis": {row["x"]: row["found"] for row in rows["leis"]},
             "own_leis": defaultdict(dict), "rr": {row["id"]: row["kinds"] for row in rows["rr"]}}
    for row in rows["edges"]:
        store["edges"][row["owned"]].append(row)
    for row in rows["own_leis"]:
        store["own_leis"][row["n"]][row["lei"]] = set(row["parents"])
    for prefix in LIST_LABELS:
        store[prefix] = {row["i"]: row for row in rows[prefix]}
    return store


def band_of(edge):
    return {(edge.get("shares_lo"), edge.get("shares_hi")), (edge.get("voting_lo"), edge.get("voting_hi"))} - {(None, None)}


def sentences_of(content):
    return [part for part in re.split(r"(?<=[.!?])\s+|\n", content) if part.strip()]


class Checker:
    def __init__(self, store, raw):
        self.store = store
        self.raw = raw

    def chain(self, run):
        number = pad(run["question"]["number"])
        return {number} | self.store["up"].get(number, set()) | self.store["down"].get(number, set())

    def seen(self, run, text):
        return text in run["tool_text"]

    def item(self, run, kind, cited, resolves, says, reason, basis="store"):
        return {"model": run["model"], "arm": run["arm"], "trial": run["trial"], "id": run["id"], "type": run["question"]["type"], "kind": kind, "cited": cited,
                "resolves": resolves, "says": bool(resolves and says), "reason": reason, "basis": basis,
                "seen_in_tool_result": self.seen(run, cited) if kind not in ("answer company", "answer lei", "answer percentage", "prose band") else None}

    def psc(self, run, text, match):
        owned, owner, date = pad(match["owned"]), match["owner"].strip(), match["date"]
        owner_key = pad(owner) if re.fullmatch(r"[A-Za-z0-9]{1,8}", owner) else owner.lower()
        edges = [edge for edge in self.store["edges"].get(owned, []) if str(edge["owner"]).lower() == owner_key.lower()]
        dated = [edge for edge in edges if (edge["notified_on"] or "") == date]
        basis = "store"
        if not dated:
            raw = (self.raw or {}).get(owned, [])
            raw_hit = [row for row in raw if row["notified_on"] == date and (pad(row["registration_number"]) == owner_key or row["name"].lower() in owner_key)]
            if raw_hit:
                return [self.item(run, "psc", text, True, owned in self.chain(run), "in the raw register files only; on the chain of the company asked about"
                                  if owned in self.chain(run) else "in the raw register files only; not on the chain of the company asked about", "raw register files")]
            reason = (f"no PSC row with notified_on {date} for this owner (the store has {', '.join(sorted({e['notified_on'] or '' for e in edges}))})"
                      if edges else f"no PSC row from {owner} on {owned} in the store")
            return [self.item(run, "psc", text, False, False, reason, basis)]
        on_chain = owned in self.chain(run)
        results = [self.item(run, "psc", text, True, on_chain, "on the chain of the company asked about" if on_chain
                             else f"{owned} is not the company asked about nor on its chain", basis)]
        self.stated.append((text, owned, {pad(owner), owner.lower()} | {(edge["owner_name"] or "").lower() for edge in dated},
                            set().union(*(band_of(edge) for edge in dated))))
        return results

    def prose(self, run):
        results = []
        for sentence in sentences_of(run["content"]):
            lowered = sentence.lower()
            named = [row for row in self.stated if any(name and name in lowered for name in row[2])
                     and (row[1] in sentence or row[1].lstrip("0") in sentence)]
            if len(named) != 1:
                continue
            text, _owned, _names, bands = named[0]
            for found in BAND_TEXT.finditer(sentence):
                claimed = (int(found.group(1)), int(found.group(2)))
                ok = any(lo is not None and (lo, hi) == claimed for lo, hi in bands)
                results.append(self.item(run, "prose band", f"{text} stated as {claimed[0]}-{claimed[1]}%", True, ok,
                                         "the row's band" if ok else f"the row's bands are {', '.join(f'{lo}-{hi}%' for lo, hi in sorted(bands, key=str))}"))
        return results

    def company(self, run, text, number):
        row = self.store["companies"].get(number)
        if not row or not row["found"]:
            return self.item(run, "companies_house", text, False, False, f"no company {number} in the store")
        on_chain = number in self.chain(run)
        return self.item(run, "companies_house", text, True, on_chain, "the company asked about or on its chain" if on_chain
                         else f"{number} ({row['name']}) is not the company asked about nor on its chain")

    def listing(self, run, text, prefix, list_id):
        row = self.store[prefix].get(list_id)
        if not row or not row["found"]:
            return self.item(run, "list entry", text, False, False, f"no {prefix.upper()} entry {list_id} in the store")
        regime = REGIME_OF.get(run["question"]["type"])
        if regime and regime != prefix:
            return self.item(run, "list entry", text, True, False, f"a {prefix.upper()} listing cited for a {regime.upper()} question")
        on_chain = set(row["linked"]) & self.chain(run)
        if not on_chain:
            names = "; ".join(row["names"][:2])
            return self.item(run, "list entry", text, True, False, f"{names}: linked to no party on the chain of the company asked about"
                             + ("" if row["linked"] else " (linked to no register party at all)"))
        return self.item(run, "list entry", text, True, True, "linked to a party on the chain of the company asked about")

    def lei(self, run, text, lei, kind):
        number = pad(run["question"]["number"])
        if not self.store["leis"].get(lei):
            return self.item(run, kind, text, False, False, f"no LEI {lei} in the store")
        own = self.store["own_leis"].get(number, {})
        parents = set().union(*own.values()) if own else set()
        if kind == "answer lei":
            return self.item(run, kind, text, True, lei in parents, "a declared parent of the company asked about" if lei in parents
                             else "not a declared parent of the company asked about")
        ok = lei in own or lei in parents
        return self.item(run, kind, text, True, ok, "the company's own LEI or a declared parent" if ok else "neither the company's LEI nor a declared parent")

    def relationship(self, run, text, match):
        kinds = self.store["rr"].get(text) or []
        if match["kind"] not in kinds:
            return self.item(run, "gleif_rr", text, False, False, f"no {match['kind']} CONSOLIDATES relationship {match['parent']} -> {match['child']} in the store"
                             + (f" (kinds there: {', '.join(kinds)})" if kinds else ""))
        own = self.store["own_leis"].get(pad(run["question"]["number"]), {})
        return self.item(run, "gleif_rr", text, True, match["child"] in own, "the child is the company asked about" if match["child"] in own
                         else "the child LEI is not the company asked about")

    def answer_party(self, run, item):
        number = pad(run["question"]["number"])
        kind = run["question"]["type"]
        value = pad(item)
        is_company = bool(re.fullmatch(r"[A-Z0-9]{8}", value))
        exists = (self.store["companies"].get(value) or {}).get("found") if is_company else self.store["persons"].get(str(item).strip().lower())
        if not exists:
            return self.item(run, "answer company", str(item), False, False, f"no {'company' if is_company else 'person'} {item} in the store")
        up, down = self.store["up"].get(number, set()), self.store["down"].get(number, set())
        key = value if is_company else str(item).strip().lower()
        if kind == "ofac_blockers":
            return self.item(run, "answer company", str(item), True, key in up, "an owner up the chain" if key in up else "not an owner up the chain")
        if kind == "loop_members":
            ok = key in up and key in down
            return self.item(run, "answer company", str(item), True, ok, "owns and is owned through the company asked about" if ok else "not in an ownership loop with it")
        return self.item(run, "answer company", str(item), True, key in down, "owned down the chain of the designated company" if key in down
                         else "not owned down the chain of the designated company")

    def answer_band(self, run):
        number = pad(run["question"]["number"])
        answer = run["answer"]
        if not isinstance(answer, dict):
            return []
        listed, owners_of, direct = set(), defaultdict(set), []
        for citation in run["citations"]:
            text = str(citation).strip()
            listing, match = LISTING_ID.match(text), PSC_ID.match(text)
            if listing and listing["list"] == "ofac":
                listed.update(str(party).lower() for party in (self.store["ofac"].get(listing["id"]) or {}).get("linked") or [])
            if match:
                owner = match["owner"].strip()
                key = pad(owner) if re.fullmatch(r"[A-Za-z0-9]{1,8}", owner) else owner.lower()
                owners_of[pad(match["owned"])].add(key.lower())
                if pad(match["owned"]) == number:
                    direct += [edge for edge in self.store["edges"].get(number, []) if str(edge["owner"]).lower() == key.lower()
                               and (edge["notified_on"] or "") == match["date"] and edge["type"] == "OWNS" and edge["shares_lo"] is not None]

        def reaches_listed(party, seen):
            if party in listed:
                return True
            seen = seen | {party}
            return any(reaches_listed(up, seen) for up in owners_of.get(pad(party), set()) if up not in seen)

        rows = [edge for edge in direct if reaches_listed(str(edge["owner"]).lower(), frozenset())]
        stored = (min(100.0, float(sum(edge["shares_lo"] for edge in rows))), min(100.0, float(sum(edge["shares_hi"] for edge in rows))))
        results = []
        for field, value in zip(("lo_pct", "hi_pct"), stored):
            try:
                claimed = float(answer.get(field))
            except (TypeError, ValueError):
                results.append(self.item(run, "answer percentage", f"{field} {answer.get(field)!r}", False, False, "not a number"))
                continue
            ok = abs(claimed - value) <= 0.5
            basis = f"{len(rows)} cited ownership row(s) on the company that cited rows trace to a cited OFAC entry"
            results.append(self.item(run, "answer percentage", f"{field} {claimed:g}", True, ok,
                                     f"{basis}, summing to {value:g}" if ok else f"{basis} sum to {value:g}"))
        return results

    def check(self, run):
        self.stated = []
        results = []
        for citation in run["citations"]:
            text = str(citation).strip()
            psc, rr, listing = PSC_ID.match(text), RR_ID.match(text), LISTING_ID.match(text)
            if psc:
                results += self.psc(run, text, psc)
            elif text.startswith("companies_house:"):
                results.append(self.company(run, text, pad(text.split(":", 1)[1])))
            elif rr:
                results.append(self.relationship(run, text, rr))
            elif text.startswith("gleif:"):
                results.append(self.lei(run, text, text.split(":", 1)[1], "gleif"))
            elif listing:
                results.append(self.listing(run, text, listing["list"], listing["id"]))
            else:
                results.append(self.item(run, "unrecognised id", text, False, False, "not a record id any tool returns"))
        results += self.prose(run)
        kind = run["question"]["type"]
        if kind in ("ofac_blockers", "loop_members", "what_if"):
            results += [self.answer_party(run, item) for item in as_list(run["answer"])]
        elif kind == "declared_parents":
            results += [self.lei(run, str(item), str(item).strip().upper(), "answer lei") for item in as_list(run["answer"])]
        elif kind == "ofac_band":
            results += self.answer_band(run)
        return results


def count_line(label, items):
    cited = len(items)
    resolves = sum(item["resolves"] for item in items)
    says = sum(item["says"] for item in items)
    pct = f"{100 * says / cited:.1f}%" if cited else "-"
    return f"{label}: cited {cited}, resolves {resolves}, says what was claimed {says} ({pct}), does not {cited - says}"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    runs = load_transcripts()
    want = collect(runs)
    rows = run_store(args.database, store_statements(want))
    store = index_store(rows)
    needs_raw = {pad(m["owned"]) for run in runs for c in run["citations"] for m in [PSC_ID.match(str(c).strip())] if m}
    raw = raw_psc_rows(needs_raw)
    checker = Checker(store, raw)
    items = [item for run in runs for item in checker.check(run)]
    record_items = [item for item in items if item["kind"] not in ("prose band",)]
    trial_count = max(run["trial"] for run in runs)
    shape = f"{len(MODELS)} models x {len(ARMS)} arms x 60 questions" + (f" x {trial_count} trials" if trial_count > 1 else "")
    where = "results/agent_ab/<model>/<arm>/<id>.jsonl" + (", trial k in results/agent_ab/<model>/<arm>/trial<k>/<id>.jsonl" if trial_count > 1 else "")
    lines = [
        "LinkMap CITECHECK: does every record an A/B answer cites exist, and does it say what the answer claims? No model is called.",
        "command: python3 scripts/citecheck.py",
        f"input: the final answer of each of the {len(runs)} transcripts in {where} ({shape}), "
        "parsed as agent_ab_run.py parses it; questions from evals/agent_ab/questions.jsonl",
        f"store: {args.database.name}, read-only, one relate call for every lookup; "
        f"raw PSC files (data/work/psc_<n>.tsv, not in git) {'used for rows the store lacks' if raw is not None else 'not present, so not used'}",
        "what each record must say:",
        "  psc:<company><-<owner>@<date>: a PSC row from that owner on that company notified that day, on the company asked about or a company up or down its chain (6 hops)",
        "  companies_house:<number>: the company exists and is the company asked about or on its chain, up or down",
        "  ofac:/uk:/eu:<id>: the list entry exists, is on the regime the question asks about, and the store links it to a party on that chain",
        "  gleif:<lei> and gleif_rr:<child>-><parent>:<kind>: the LEI or the consolidation exists and belongs to the company asked about",
        "  answer company numbers: blockers are owners up the chain; loop members own it and are owned by it; what-if answers are owned down the chain",
        "  answer LEIs: declared parents of the company in GLEIF; answer percentages (OFAC band questions): equal, within 0.5 points, to the share bands "
        "of the cited ownership rows on the company whose owner the cited PSC rows trace up to a party the store links to a cited OFAC entry, "
        "lower bounds summed for lo and upper bounds for hi, capped at 100 (0 when no cited row traces to one)",
        "  prose band: a share band the answer's text states for a cited PSC row equals the row's band; checked only where one sentence names the owner and the company "
        "of exactly one cited row, so a two-company loop described in one sentence is skipped",
        "seen in a tool result: the cited id appears in a tool result of the same transcript, so the model copied it rather than wrote it",
        "",
        "HEADLINE (cited records, answer items and stated bands together)",
    ]
    for arm, arm_label in ARMS.items():
        lines.append("  " + count_line(f"{arm_label} ({arm}), both models", [i for i in items if i["arm"] == arm]))
    lines.append("")
    for model, model_label in MODELS.items():
        lines.append(f"{model_label} ({model})")
        for arm, arm_label in ARMS.items():
            group = [i for i in items if i["model"] == model and i["arm"] == arm]
            answers = [r for r in runs if r["model"] == model and r["arm"] == arm]
            lines.append(f"  {arm_label} ({arm}): {sum(bool(r['citations']) for r in answers)} of {len(answers)} answers cite at least one record")
            lines.append("    " + count_line("all", group))
            for kind in KINDS:
                chosen = [i for i in group if i["kind"] == kind]
                if chosen:
                    lines.append("    " + count_line(kind, chosen))
            cited_ids = [i for i in group if i["seen_in_tool_result"] is not None]
            lines.append(f"    cited ids seen in a tool result of the same transcript: {sum(bool(i['seen_in_tool_result']) for i in cited_ids)} of {len(cited_ids)}")
        lines.append("")
    failing = [item for item in items if not item["says"]]
    lines.append(f"EVERY ITEM THAT DOES NOT RESOLVE OR DOES NOT SAY WHAT WAS CLAIMED ({len(failing)})")
    for item in sorted(failing, key=lambda i: (i["model"], i["arm"], i["trial"], i["id"], i["kind"], i["cited"])):
        state = "does not resolve" if not item["resolves"] else "resolves, does not say it"
        seen = "" if item["seen_in_tool_result"] is None else ("; seen in a tool result" if item["seen_in_tool_result"] else "; not in any tool result")
        lines.append(f"  {item['model']} {item['arm']}{trial_label(item['trial'])} {item['id']} {item['type']} [{item['kind']}] {item['cited']}: {state}: {item['reason']}{seen}")
    text = "\n".join(lines) + "\n"
    args.output.write_text(text)
    start = lines.index("HEADLINE (cited records, answer items and stated bands together)")
    print("\n".join(lines[start:start + 1 + len(ARMS)]))
    print(f"wrote {args.output}")


if __name__ == "__main__":
    main()
