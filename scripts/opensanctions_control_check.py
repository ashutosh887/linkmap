import argparse
import csv
import hashlib
import json
import re
import subprocess
import sys
from collections import Counter, defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_graph as bg
import incumbent_check as ic
import person_matching as pm
import sanctions_verdicts as sv

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data" / "work"
ENTITIES = ic.WORK / "default-20261208065437-ohl" / "entities.ftm.json"
VERDICTS = ROOT / "results" / "four_regime_verdicts.tsv"
REGISTER = WORK / "company_names.csv"
OUTPUT = ROOT / "results" / "opensanctions_control_check.txt"
DETAIL = ic.WORK / "control_detail.tsv"
HOPS = 6
REGIMES = {"OFAC": {"us_ofac_sdn"}, "UK": {"gb_fcdo_sanctions", "gb_hmt_sanctions"},
           "EU": {"eu_fsf", "eu_journal_sanctions"}, "UN": {"un_sc_sanctions"}}
SETTLED = {"blocked", "owned or controlled"}
STORE_STATEMENT = """
UNWIND $numbers AS num
OPTIONAL MATCH (c:Company {number: num})
OPTIONAL MATCH (c)<-[r:OWNS|CONTROLS]-(o)
OPTIONAL MATCH (o)-[l:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->()
WITH num, c, o, r, collect(CASE WHEN l IS NULL THEN NULL ELSE {type: type(l), lead: coalesce(l.name_lead, false), conflict: coalesce(l.country_conflict, false)} END) AS listings
RETURN num, c IS NOT NULL AS in_store,
       collect(CASE WHEN o IS NULL THEN NULL ELSE {kind: labels(o)[0], hi: r.shares_hi, listings: listings} END) AS owners
"""
CLASSES = (
    ("agrees", "LinkMap reaches a settled verdict too (blocked, or owned or controlled)"),
    ("possible", "LinkMap: possibly blocked only (the stake band straddles 50%)"),
    ("outside", "every sanctioned owner OpenSanctions reaches is on none of the OFAC SDN, UK, EU or UN lists"),
    ("name_only", "the only route to an OFAC/UK/EU/UN party is a UK person OpenSanctions joined to a listed person by name, where the official list (OFAC SDN, UK, EU files LinkMap loads) gives a different birth month or year, none, or a different spelling"),
    ("ended", "every route to an OFAC/UK/EU/UN party runs through an ownership that has ended"),
    ("below", "every route to an OFAC/UK/EU/UN party is at most 50% (OFAC) or not more than 50% without board rights (UK, EU, UN), or influence without shares"),
    ("unknown", "OpenSanctions' route gives no stake size (a 'shareholder of' link, or an overseas-entity filing saying only 'more than 25%'), so neither test can be applied to its data"),
    ("lead", "LinkMap holds the owner's list match, but sets it aside as a lead by design (common name, alias spelling, or no list birth date to compare), so the memo shows a lead, not a verdict"),
    ("gap", "LinkMap gives no verdict where OpenSanctions' route holds: a LinkMap gap, reason given per company"),
)


def scan(path):
    orgs, owners_of, sanctioned = {}, defaultdict(list), {}
    digest = hashlib.sha256()
    lines = 0
    with open(path, "rb") as handle:
        for raw in handle:
            digest.update(raw)
            lines += 1
            if b'"schema":"Ownership"' in raw:
                entity = json.loads(raw)
                props = entity.get("properties", {})
                for asset in props.get("asset", []):
                    for owner in props.get("owner", []):
                        owners_of[asset].append({"owner": owner, "percentage": props.get("percentage", []),
                                                 "role": props.get("role", []), "ended": props.get("endDate", [])})
                continue
            if b'"sanction' not in raw:
                continue
            entity = json.loads(raw)
            props = entity.get("properties", {})
            topics = props.get("topics", [])
            if "sanction" in topics:
                sanctioned[entity["id"]] = {"caption": entity.get("caption", ""), "schema": entity["schema"],
                                            "datasets": entity.get("datasets", []), "births": props.get("birthDate", [])}
            if entity["schema"] in ic.ORG_SCHEMAS and "sanction.control" in topics and "sanction" not in topics:
                numbers = ic.uk_numbers_of(entity)
                if numbers:
                    orgs[entity["id"]] = {"caption": entity.get("caption", ""), "numbers": sorted(numbers)}
    return orgs, owners_of, sanctioned, digest.hexdigest(), lines


def routes(start, owners_of, sanctioned):
    found, queue = [], deque([(start, [])])
    while queue:
        node, path = queue.popleft()
        if len(path) >= HOPS:
            continue
        for edge in owners_of.get(node, []):
            if edge["owner"] == start or any(step["owner"] == edge["owner"] for step in path):
                continue
            step_path = path + [edge]
            if edge["owner"] in sanctioned:
                found.append(step_path)
            else:
                queue.append((edge["owner"], step_path))
    return found


def regimes_of(entity):
    return sorted(name for name, datasets in REGIMES.items() if set(entity["datasets"]) & datasets)


def band_top(edge):
    tops = [float(m[-1]) for text in edge["percentage"] for m in [re.findall(r"\d+(?:\.\d+)?", text)] if m]
    if tops:
        return max(tops)
    roles = " ".join(edge["role"]).lower()
    if "consolidated" in roles or "75% or more" in roles:
        return 100.0
    if "more than 50%" in roles:
        return 75.0
    if "not more than 50%" in roles:
        return 50.0
    if any(word in roles for word in ("shares", "surplus", "voting", "shareholder")) or not roles:
        return None
    return 0.0


def route_weight(path, regimes):
    tops = [band_top(step) for step in path]
    if any(top is None for top in tops):
        return "unknown"
    board = any("appoint or remove" in " ".join(step["role"]).lower() for step in path[:1])
    if min(tops) > 50 or (min(tops) >= 50 and "OFAC" in regimes) or (board and set(regimes) - {"OFAC"}):
        return "majority"
    return "below"


def tokens(name):
    return set(ic.normalise_name(name).split()) - {"MR", "MRS", "MS", "MISS", "DR", "SIR"}


def psc_rows(numbers):
    found = defaultdict(list)
    for path in sorted(WORK.glob("psc_*.tsv")):
        with open(path, newline="") as handle:
            for row in csv.DictReader(handle, delimiter="\t"):
                if row["company_number"] in numbers:
                    found[row["company_number"]].append(row)
    return found


def person_row(rows, caption):
    want = tokens(caption)
    best = max(((len(tokens(row["name"]) & want), row) for row in rows if row["kind"] == "I"), key=lambda pair: pair[0], default=(0, None))
    return best[1] if best[0] >= 2 or (best[0] == 1 and len(want) == 1) else None


def loose_person_row(rows, caption):
    want = tokens(caption)
    persons = [row for row in rows if row["kind"] == "I" and not row.get("ceased_on")]
    close = [row for row in persons if len(tokens(row["name"])) == len(want) and sum(1 for a in tokens(row["name"]) if any(a[:3] == b[:3] for b in want)) == len(want)]
    return close[0] if len(close) == 1 else None


def list_birth(row, names, outer):
    normalised = bg.person_normalised(row["name"])
    found = list(names.get(normalised, []))
    found += [dobs for longer in outer.get(bg.outer_tokens(normalised), ()) if set(normalised.split()) < set(longer.split()) for dobs in names[longer]]
    if not found:
        return "spelling"
    intervals = [interval for dobs in found for interval in dobs if len(interval) == 3]
    if not intervals:
        return "undated"
    if not (row["birth_year"].isdigit() and row["birth_month"].isdigit()):
        return "undated"
    born = pm.month_index(int(row["birth_year"]), int(row["birth_month"]))
    return "agrees" if any(first <= born <= last for first, last, _ in intervals) else "conflict"


def store_view(numbers):
    command = [sv.RELATE, "--database", str(ROOT / "linkmap.rl"), "--read-only", "--mode", "jsonl", "--max-rows", "0",
               "--timeout", "600000", "--param", f"numbers={json.dumps(sorted(numbers))}", STORE_STATEMENT]
    result = subprocess.run(command, check=True, capture_output=True, text=True)
    view = {}
    for line in result.stdout.splitlines():
        if line.startswith("{"):
            row = json.loads(line)
            view[row["num"]] = row
    return view


def register():
    with open(REGISTER, newline="") as handle:
        return {row["number"]: row["status"] for row in csv.DictReader(handle)}


def gap_reason(number, rows, in_store, owners, status):
    if number.startswith("OE"):
        return "overseas entity: the Register of Overseas Entities is not loaded"
    if status is None:
        return "not on today's register (dissolved or removed)"
    live = [row for row in rows if not row.get("ceased_on")]
    if in_store:
        listed = [l for o in owners for l in o["listings"]]
        if not listed:
            return "in the store, but no owner carries a list match (spelling or legal-form difference)"
        if all(l["lead"] or l["conflict"] for l in listed):
            return "in the store; the owner's list match is set aside as a lead (name or nationality guard)"
        return "in the store with a list match; the walk does not reach a verdict"
    if any(row["kind"] in ("C", "L") and not row["registration_number"].strip() for row in live):
        return "its corporate or state owner has no registration number in the PSC filing, so the build drops the edge and the company"
    if not live:
        return "no live PSC filing"
    return "not in the store (no owner the build selects)"


def classify(number, org, owners_of, sanctioned, verdicts, pscs, store, status, names, outer):
    verdict = verdicts.get(number)
    if verdict and any(verdict[f"{p}_verdict"] in SETTLED for p in ("ofac", "uk", "eu", "un")):
        return "agrees", ""
    if verdict and any(verdict[f"{p}_verdict"] == "possibly blocked" for p in ("ofac",)):
        return "possible", ""
    found = routes(org["id"], owners_of, sanctioned)
    regime_routes = [path for path in found if regimes_of(sanctioned[path[-1]["owner"]])]
    if not regime_routes:
        return "outside", ""
    rows = pscs.get(number, [])
    kinds = []
    for path in regime_routes:
        top, listed = path[0], sanctioned[path[-1]["owner"]]
        if len(path) == 1 and listed["schema"] == "Person":
            row = person_row(rows, listed["caption"]) or loose_person_row(rows, listed["caption"])
            if row and list_birth(row, names, outer) != "agrees":
                kinds.append("name_only")
                continue
            if row and row.get("ceased_on"):
                kinds.append("ended")
                continue
        if any(step["ended"] for step in path):
            kinds.append("ended")
        else:
            weight = route_weight(path, regimes_of(listed))
            kinds.append("gap" if weight == "majority" else weight)
    if "gap" in kinds or ("unknown" in kinds and (number.startswith("OE") or status is None)):
        view = store.get(number, {"in_store": False, "owners": []})
        reason = gap_reason(number, rows, view["in_store"], [o for o in view["owners"] if o], status)
        return ("lead", "") if reason.startswith("in the store; the owner's list match is set aside") else ("gap", reason)
    if "unknown" in kinds:
        return "unknown", ""
    for name in ("name_only", "ended", "below"):
        if all(kind == name for kind in kinds):
            return name, ""
    return "below", ""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--entities", type=Path, default=ENTITIES)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    orgs, owners_of, sanctioned, digest, lines = scan(args.entities)
    for org_id, org in orgs.items():
        org["id"] = org_id
    numbers = {number for org in orgs.values() for number in org["numbers"]}
    with open(VERDICTS, newline="") as handle:
        verdicts = {row["number"]: row for row in csv.DictReader(handle, delimiter="\t")}
    pscs = psc_rows(numbers)
    store = store_view(numbers)
    statuses = register()
    names = bg.listed_individual_names()
    outer = bg.by_outer_tokens(names)
    results = []
    for org in sorted(orgs.values(), key=lambda o: o["numbers"]):
        primary = next((n for n in org["numbers"] if n in verdicts), None) or next((n for n in org["numbers"] if store.get(n, {}).get("in_store")), None) or org["numbers"][0]
        kind, reason = classify(primary, org, owners_of, sanctioned, verdicts, pscs, store, statuses.get(primary), names, outer)
        found = routes(org["id"], owners_of, sanctioned)
        lists = Counter(d for path in found for d in sanctioned[path[-1]["owner"]]["datasets"])
        results.append({"number": primary, "numbers": org["numbers"], "caption": org["caption"], "kind": kind, "reason": reason,
                        "routes": found, "lists": lists, "in_store": store.get(primary, {}).get("in_store", False),
                        "status": statuses.get(primary)})
    counts = Counter(r["kind"] for r in results)
    out = ["OPENSANCTIONS CONTROL FLAGS: what lies behind each UK company OpenSanctions tags as controlled by a sanctioned party, and what LinkMap says about it",
           f"run: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')} UTC; script scripts/opensanctions_control_check.py",
           f"OpenSanctions file: {args.entities.relative_to(ROOT)} ({lines} lines, sha256 {digest}); licence CC BY-NC 4.0 (see results/incumbent_check.txt)",
           "flag: topic sanction.control (OpenSanctions' graph tagging: owned or controlled by a sanctioned entity at any stake, down the chain), on a Company, Organization, LegalEntity or PublicBody with a UK company number, not itself carrying topic sanction",
           "LinkMap side: results/four_regime_verdicts.tsv (OFAC, UK, EU, UN verdicts), the store linkmap.rl (is the company in it, do its owners carry a list match), the PSC filings in data/work, the register snapshot data/work/company_names.csv",
           f"routes: OpenSanctions Ownership relations from the company up to {HOPS} hops to an entity with topic sanction; a route counts for OFAC/UK/EU/UN when that entity carries us_ofac_sdn, gb_fcdo_sanctions or gb_hmt_sanctions, eu_fsf or eu_journal_sanctions, un_sc_sanctions",
           "",
           f"UK companies flagged sanction.control: {len(results)}"]
    for key, text in CLASSES:
        out.append(f"  {key}: {counts.get(key, 0)}  {text}")
    out.append("")
    other = Counter(d for r in results if r["kind"] == "outside" for d in r["lists"])
    out.append("lists behind the 'outside' flags (companies per dataset of the sanctioned owner): " + ", ".join(f"{d} {n}" for d, n in other.most_common(12)))
    gaps = Counter(r["reason"] for r in results if r["kind"] == "gap")
    out.append("LinkMap gaps by reason:")
    out += [f"  {n}: {reason}" for reason, n in gaps.most_common()]
    out.append("")
    out.append("per company: number | name | class | OpenSanctions route (top stake; listed party and its regimes) | LinkMap")
    for r in results:
        if r["kind"] in ("name_only", "lead"):
            out.append(f"  (not named: the owner is most likely a private person) | {r['kind']} | {len(r['routes'])} route(s) through a UK person sharing a name with a listed person | no verdict")
            continue
        regime_routes = [p for p in r["routes"] if regimes_of(sanctioned[p[-1]["owner"]])] or r["routes"]
        shown = []
        for path in regime_routes[:2]:
            listed = sanctioned[path[-1]["owner"]]
            who = listed["caption"] if listed["schema"] != "Person" or r["kind"] in ("agrees", "possible", "gap") else "a listed person"
            ended = " (ended)" if any(step["ended"] for step in path) else ""
            shown.append(f"top {'?' if band_top(path[0]) is None else format(band_top(path[0]), 'g')}%{ended}, {len(path)} hop(s) to {who} [{', '.join(regimes_of(listed)) or 'other lists only'}]")
        verdict = "verdict" if r["kind"] in ("agrees", "possible") else ("in store, no verdict" if r["in_store"] else "not in store")
        tail = f" | {r['reason']}" if r["reason"] else ""
        out.append(f"  {r['number']} | {r['caption']} | {r['kind']} | {'; '.join(shown)} | {verdict}{tail}")
    out.append("")
    out.append("limitations:")
    out.append("  OpenSanctions' sanction.control is a screening signal, not a legal verdict; this file sorts its flags against four legal tests, it does not say a flag is wrong")
    out.append("  'outside' owners sit on lists such as Ukraine's NSDC list or Japan's end-user list; a firm bound by those regimes may still need the flag")
    out.append("  'name_only' compares the birth month and year in the UK PSC filing with OpenSanctions' birthDate on the listed person; OpenSanctions may hold evidence for the join that this file does not see")
    out.append("  'gap' counts a route of more than 50%, 50% or more for OFAC, or board rights for UK, EU or UN; an overseas entity or a dissolved company counts as a gap even when the stake is unknown, since LinkMap holds no data on it")
    out.append("  'below' uses the PSC band top (25-50% reads 50, under the OFAC test) or OpenSanctions' percentage; the UK and EU control tests can still reach a company through board rights, which LinkMap's UK and EU verdicts already apply where it holds the company")
    out.append("  one snapshot of each side; the per-company table names no private person")
    args.output.write_text("\n".join(out) + "\n")
    with open(DETAIL, "w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t")
        writer.writerow(["number", "caption", "class", "reason", "routes"])
        for r in results:
            writer.writerow([r["number"], r["caption"], r["kind"], r["reason"],
                             " || ".join(" > ".join(f"{sanctioned.get(s['owner'], {}).get('caption', s['owner'])}[{band_top(s)}]" for s in p) for p in r["routes"][:4])])
    print("\n".join(out[:20]))


if __name__ == "__main__":
    main()
