import argparse
import csv
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise, uk_numbers_in_remarks
from handcheck_live_check import parse_pscs, text_of

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
QUERIES = ROOT / "queries"
COUNTS_FILE = ROOT / "results" / "ofac50_counts.txt"
REPORT = ROOT / "results" / "live_source_check.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
PSC_URL = "https://find-and-update.company-information.service.gov.uk/company/{number}/persons-with-significant-control"
SDN_URL = "https://sanctionslistservice.ofac.treas.gov/api/publicationpreview/exports/sdn.csv"
UK_URL = "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml"
AGENT = "linkmap-live-source-check (research script, 1 request per second)"
PAUSE_SECONDS = 1.0
EXACT_BAND = re.compile(r"^ownership-of-shares-(\d+)-to-(\d+)-percent$")
TITLES = {"mr", "mrs", "ms", "miss", "mx", "dr", "sir", "dame", "lady", "lord", "prof", "professor", "rev"}
MONTHS = {name: index for index, name in enumerate(
    ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], 1)}
STRONG = ("(coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 "
          "AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2))")
CONFIRMED_LINE = "all-blockers confirmed (lo>=50): "
OWNER_PATH = ("[[coalesce(owner.name, owner.number), coalesce(target.name, target.number)]]", "[[owner.id, target.id]]")
RULE_PATH = ("reverse([n IN nodes(p) | coalesce(n.name, n.number)]) + [coalesce(target.name, target.number)]",
             "reverse([n IN nodes(p) | n.id]) + [target.id]")


class Fetcher:
    def __init__(self, cache):
        self.cache = cache
        self.cache.mkdir(parents=True, exist_ok=True)
        self.last = 0.0
        self.fresh = 0
        self.cached = 0

    def get(self, url, binary=False):
        key = hashlib.sha256(url.encode()).hexdigest()[:24]
        body_path, meta_path = self.cache / f"{key}.body", self.cache / f"{key}.json"
        if body_path.exists() and meta_path.exists():
            self.cached += 1
            meta = json.loads(meta_path.read_text())
            data = body_path.read_bytes()
            return (data if binary else data.decode("utf-8", "replace")), meta
        wait = PAUSE_SECONDS - (time.monotonic() - self.last)
        if wait > 0:
            time.sleep(wait)
        request = urllib.request.Request(url, headers={"User-Agent": AGENT})
        fetched_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        try:
            with urllib.request.urlopen(request, timeout=180) as response:
                data, status = response.read(), response.status
                modified = response.headers.get("Last-Modified", "")
        except urllib.error.HTTPError as error:
            data, status, modified = b"", error.code, ""
        self.last = time.monotonic()
        self.fresh += 1
        meta = {"url": url, "status": status, "fetched_at": fetched_at, "last_modified": modified}
        body_path.write_bytes(data)
        meta_path.write_text(json.dumps(meta))
        return (data if binary else data.decode("utf-8", "replace")), meta


def run(statement, parameters=None):
    command = [RELATE, "--database", str(DATABASE), "--read-only", "--mode", "jsonl", "--timeout", "600000"]
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def expected_count():
    for line in COUNTS_FILE.read_text().splitlines():
        if line.startswith(CONFIRMED_LINE):
            return int(line[len(CONFIRMED_LINE):])
    sys.exit("results/ofac50_counts.txt has no confirmed count line")


def chain_statement():
    statement = (QUERIES / "ofac_50.cypher").read_text()
    for old, new in (OWNER_PATH, RULE_PATH):
        if old not in statement:
            sys.exit("queries/ofac_50.cypher no longer contains the path expression this script rewrites")
        statement = statement.replace(old, new)
    return statement


def owners_of(number):
    return run("MATCH (o)-[r:OWNS]->(c:Company {number: $number}) "
               "RETURN o.id AS id, labels(o)[0] AS kind, o.name AS name, o.number AS reg, o.external AS external, "
               "o.birth_month AS birth_month, o.birth_year AS birth_year, r.shares_lo AS lo, r.shares_hi AS hi, "
               "r.voting_lo AS voting_lo, r.voting_hi AS voting_hi, r.appoints AS appoints, r.notified_on AS notified",
               {"number": number})


def listings():
    found = {}
    rows = run(f"MATCH (n)-[l:LISTED_AS]->(s:Sanctioned) RETURN n.id AS id, n.name AS name, n.number AS reg, labels(n)[0] AS kind, "
               f"{STRONG} AS strong, l.match_strength AS strength, l.exact_id AS exact_id, s.sdn_id AS sdn_id, s.name AS list_name, "
               "s.programs AS programs")
    for row in rows:
        found.setdefault(row["id"], {"ofac": [], "uk": []})["ofac"].append(row)
    rows = run("MATCH (n)-[l:UK_LISTED_AS]->(s:UKDesignated) RETURN n.id AS id, l.match_strength AS strength, "
               "s.uk_id AS uk_id, s.name AS list_name, s.regime AS regime")
    for row in rows:
        found.setdefault(row["id"], {"ofac": [], "uk": []})["uk"].append(row)
    return found


def name_tokens(name, kind):
    tokens = re.sub(r"[^a-z0-9 ]", " ", (name or "").lower()).split()
    if kind == "Person":
        return [token for token in tokens if token not in TITLES]
    return normalise(name or "", "entity").split()


def digits_or_text(value):
    cleaned = re.sub(r"[^A-Za-z0-9]", "", value or "").upper()
    return cleaned.lstrip("0") or cleaned


def birth_of(text):
    found = re.match(r"([A-Za-z]+)\s+(\d{4})", text or "")
    if not found or found.group(1).lower() not in MONTHS:
        return None
    return MONTHS[found.group(1).lower()], int(found.group(2))


def psc_birth(page, psc_index):
    found = re.search(rf'id="psc-date-of-birth-{psc_index}"[^>]*>(.*?)</dd>', page, re.S)
    return birth_of(text_of(found.group(1))) if found else None


def live_register(fetcher, number):
    pages, metas, page_number = [], [], 1
    while True:
        url = PSC_URL.format(number=number) + (f"?page={page_number}" if page_number > 1 else "")
        body, meta = fetcher.get(url)
        pages.append(body)
        metas.append(meta)
        if meta["status"] != 200 or f"page={page_number + 1}" not in body or page_number >= 10:
            break
        page_number += 1
    entries = []
    for body in pages:
        for psc, found in zip(parse_pscs(body), re.finditer(r'<div class="appointment-(\d+)">', body)):
            psc["birth"] = psc_birth(body, found.group(1))
            psc["bands"] = [(int(m.group(1)), int(m.group(2))) for slug, _label in psc["natures"] for m in [EXACT_BAND.match(slug)] if m]
            entries.append(psc)
    heading = re.search(r'<h1 class="heading-xlarge"[^>]*>(.*?)</h1>', pages[0], re.S)
    return {"entries": entries, "metas": metas, "name": text_of(heading.group(1)) if heading else "",
            "status": metas[0]["status"], "pages": len(pages)}


def same_owner(psc, owner):
    if owner["kind"] == "Company":
        reg = digits_or_text(owner.get("reg"))
        live_reg = digits_or_text(psc["registration_number"])
        if reg and live_reg and reg == live_reg and not owner.get("external"):
            return True
        return name_tokens(psc["name"], "Company") == name_tokens(owner["name"], "Company")
    if name_tokens(psc["name"], "Person") != name_tokens(owner["name"], "Person"):
        return False
    return psc["birth"] is None or owner.get("birth_month") is None or psc["birth"] == (owner["birth_month"], owner["birth_year"])


def describe_psc(psc):
    natures = "; ".join(label for _slug, label in psc["natures"]) or "no nature of control shown"
    extra = f", reg {psc['registration_number']}" if psc["registration_number"] else ""
    if psc["birth"]:
        extra += f", born {psc['birth'][0]:02d}/{psc['birth'][1]}"
    ceased = f", ceased {psc['ceased_on']}" if psc["ceased_on"] else ""
    return f"{psc['name']} [{psc['status_shown']}{extra}, notified {psc['notified_on']}{ceased}] {natures}"


def judge_hop(owner, edges, register):
    stored = sorted({(edge["lo"], edge["hi"]) for edge in edges if edge["lo"] is not None})
    stored_text = ", ".join(f"{lo}-{hi}%" for lo, hi in stored) or "no share band"
    if register["status"] != 200:
        return "not found", stored_text, "-", f"live page returned HTTP {register['status']}"
    candidates = [psc for psc in register["entries"] if same_owner(psc, owner)]
    if not candidates:
        return "not found", stored_text, "-", f"no PSC entry named {owner['name']} on the live register ({len(register['entries'])} entries parsed)"
    active = [psc for psc in candidates if psc["status"] == "Active"]
    if not active:
        return "ceased", stored_text, "-", " | ".join(describe_psc(psc) for psc in candidates)
    live_bands = sorted({band for psc in active for band in psc["bands"]})
    live_text = ", ".join(f"{lo}-{hi}%" for lo, hi in live_bands) or "no share band"
    status = "match" if stored and set(stored) <= set(live_bands) else "changed"
    return status, stored_text, live_text, " | ".join(describe_psc(psc) for psc in active)


def load_sdn(text):
    rows = {}
    for row in csv.reader(io.StringIO(text)):
        if len(row) >= 12 and row[0].strip().isdigit():
            rows[row[0].strip()] = {"name": row[1].strip(), "type": row[2].strip(), "programs": row[3].strip(), "remarks": row[11].strip()}
    return rows


def load_uk(data):
    root = ET.fromstring(data)
    generated = (root.findtext("DateGenerated") or "").strip()
    designations = {}
    for designation in root.iter("Designation"):
        unique = (designation.findtext("UniqueID") or "").strip()
        names = [" ".join(part for part in ((name.findtext(tag) or "").strip() for tag in ("Name1", "Name2", "Name3", "Name4", "Name5", "Name6")) if part)
                 for name in designation.find("Names") or []]
        designations[unique] = {"names": names, "regime": (designation.findtext("RegimeName") or "").strip()}
    return generated, designations


def judge_listing(party_id, party, listed, sdn, uk):
    entries = listed.get(party_id, {"ofac": [], "uk": []})
    strong = [row for row in entries["ofac"] if row["strong"]]
    lines, stands = [], bool(strong)
    if not strong:
        lines.append("OFAC SDN: no strong listing for this party in the store")
    for row in strong:
        live = sdn.get(str(row["sdn_id"]))
        basis = "registration number" if row["exact_id"] else row["strength"] or "name"
        if live is None:
            stands = False
            lines.append(f"OFAC SDN ent_num {row['sdn_id']} ({row['list_name']}, matched by {basis}): NOT ON THE CURRENT SDN LIST")
            continue
        notes = []
        if normalise(live["name"], live["type"] or "entity") != normalise(row["list_name"] or "", live["type"] or "entity"):
            notes.append(f"name now {live['name']}")
        if row["exact_id"]:
            numbers = {number for number, _label in uk_numbers_in_remarks(live["remarks"])}
            if party.get("reg") and party["reg"] not in numbers:
                stands = False
                notes.append(f"UK company number {party['reg']} no longer in the entry's remarks")
            else:
                notes.append(f"UK company number {party.get('reg')} still in the entry's remarks")
        lines.append(f"OFAC SDN ent_num {row['sdn_id']} ({live['name']}, programs {live['programs']}, matched by {basis}): still listed"
                     + (f"; {'; '.join(notes)}" if notes else ""))
    for row in entries["uk"]:
        live = uk.get(row["uk_id"])
        state = f"still designated ({live['regime']})" if live else "NOT ON THE CURRENT UK SANCTIONS LIST"
        lines.append(f"UK Sanctions List {row['uk_id']} ({row['list_name']}, matched by {row['strength']}): {state}; "
                     "context only, the OFAC 50% verdict does not rely on UK designation")
    if not entries["uk"]:
        lines.append("UK Sanctions List: no UK designation linked to this party in the store; the OFAC 50% verdict does not rely on one")
    return stands, lines


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()
    started = time.monotonic()
    fetcher = Fetcher(args.cache)
    numbers = [row["number"] for row in run((QUERIES / "ofac_50_all.cypher").read_text()) if row["confirmed"]]
    expected = expected_count()
    if len(numbers) != expected:
        sys.exit(f"store gives {len(numbers)} confirmed companies, results/ofac50_counts.txt says {expected}")
    statement = chain_statement()
    listed = listings()
    sdn_text, sdn_meta = fetcher.get(SDN_URL)
    sdn = load_sdn(sdn_text)
    uk_data, uk_meta = fetcher.get(UK_URL, binary=True)
    uk_generated, uk = load_uk(uk_data)
    owner_cache, register_cache = {}, {}
    blocks, mismatches = [], []
    hops_checked = hops_matching = intact_companies = 0
    status_counts = {}
    party_cache = {}
    for number in numbers:
        row = run(statement, {"number": number})[0]
        chains = sorted({tuple(path) for blocker in row["blockers"] for path in blocker["paths"]})
        hops = []
        for chain in chains:
            for owner_id, owned_id in zip(chain, chain[1:]):
                if (owner_id, owned_id) not in hops:
                    hops.append((owner_id, owned_id))
        owned_numbers = {owned_id[1:] for _owner, owned_id in hops}
        for owned in owned_numbers:
            if owned not in owner_cache:
                owner_cache[owned] = owners_of(owned)
            if owned not in register_cache:
                register_cache[owned] = live_register(fetcher, owned)
        nodes = {owner["id"]: owner for owned in owned_numbers for owner in owner_cache[owned]}
        target_register = register_cache[number]
        display_name = row["name"] or target_register["name"] or "(name not in snapshot or on the live page)"
        lines = [f"{number}  {display_name}  directly listed: {'yes' if row['directly_listed'] else 'no'}  "
                 f"stored OFAC aggregate {row['lo_pct']:.1f}-{row['hi_pct']:.1f}%",
                 f"  live page: {PSC_URL.format(number=number)} (HTTP {target_register['status']}, fetched {target_register['metas'][0]['fetched_at']})"]
        if not row["name"] and target_register["name"]:
            lines.append(f"  name from the live page; the snapshot has none")
        company_ok = True
        for chain in chains:
            lines.append("  chain: " + " > ".join(f"{(nodes.get(node_id) or {}).get('name') or node_id[1:]}" for node_id in chain[:-1]) + f" > {number}")
        for owner_id, owned_id in hops:
            owned = owned_id[1:]
            owner = nodes[owner_id]
            edges = [edge for edge in owner_cache[owned] if edge["id"] == owner_id]
            status, stored_text, live_text, detail = judge_hop(owner, edges, register_cache[owned])
            hops_checked += 1
            hops_matching += status == "match"
            status_counts[status] = status_counts.get(status, 0) + 1
            company_ok &= status == "match"
            owner_label = owner["name"] + (f" ({owner['reg']})" if owner.get("reg") and owner["kind"] == "Company" else "")
            lines.append(f"    hop {owner_label} -> {owned}: stored {stored_text}, live {live_text}: {status}")
            lines.append(f"      live entry: {detail}")
            if status != "match":
                mismatches.append(f"{number} hop {owner_label} -> {owned}: {status}; stored {stored_text}, live {live_text}; {detail}")
        tops = sorted({chain[0] for chain in chains})
        for top in tops:
            party = nodes.get(top) or {"name": top, "reg": None}
            if top not in party_cache:
                party_cache[top] = judge_listing(top, party, listed, sdn, uk)
            stands, listing_lines = party_cache[top]
            lines.append(f"  listed party: {party['name']}" + (f" ({party['reg']})" if party.get("reg") else ""))
            lines += [f"    {line}" for line in listing_lines]
            company_ok &= stands
            if not stands:
                mismatches.append(f"{number} listed party {party['name']}: listing does not stand on the current list")
        intact_companies += company_ok
        lines.append(f"  chain intact today: {'yes' if company_ok else 'no'}")
        blocks.append(lines)
    finished = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    seconds = time.monotonic() - started
    header = [
        "LinkMap live source check: every hop behind the UK companies blocked under the OFAC 50% rule, against the live public sources",
        f"run finished: {finished}; run time {seconds:.0f} s; {fetcher.fresh} fresh requests, {fetcher.cached} served from the cache",
        f"store: linkmap.rl (UK PSC snapshot 2026-12-01), read-only with {RELATE.replace(str(Path.home()), '~')}",
        f"companies: {len(numbers)}, the 'all-blockers confirmed (lo>=50)' set of results/ofac50_counts.txt, chains from queries/ofac_50.cypher",
        f"source 1: Companies House register, {PSC_URL.format(number='<number>')}, at most 1 request per second",
        f"source 2: OFAC SDN list, {SDN_URL}, HTTP {sdn_meta['status']}, fetched {sdn_meta['fetched_at']}, Last-Modified {sdn_meta['last_modified']}, {len(sdn)} entries",
        f"source 3: UK Sanctions List, {UK_URL}, HTTP {uk_meta['status']}, fetched {uk_meta['fetched_at']}, Last-Modified {uk_meta['last_modified']}, "
        f"DateGenerated {uk_generated}, {len(uk)} designations",
        "hop statuses: match = the owner is an active PSC with the stored share band; changed = active with a different band; "
        "ceased = the owner's PSC entry is ceased; not found = no entry for the owner on the live register",
        "chain intact today = every hop matches and every listed party at the top of a chain is still on the current OFAC SDN list",
        "",
    ]
    totals = [
        "TOTALS",
        f"hops checked: {hops_checked}",
        f"hops matching: {hops_matching}",
        "hops by status: " + ", ".join(f"{status} {count}" for status, count in sorted(status_counts.items())),
        f"companies whose chain is intact today: {intact_companies} of {len(numbers)}",
        f"listed parties checked: {len(party_cache)}, still listed: {sum(stands for stands, _lines in party_cache.values())}",
        f"mismatches: {len(mismatches)}",
    ] + [f"  {line}" for line in mismatches]
    REPORT.write_text("\n".join(header + [line for block in blocks for line in block + [""]] + totals) + "\n")
    print("\n".join(totals))
    print(f"run time {seconds:.0f} s")


if __name__ == "__main__":
    main()
