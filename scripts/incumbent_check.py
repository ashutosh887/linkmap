import argparse
import csv
import hashlib
import html
import json
import re
import shutil
import unicodedata
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
SUPPORT = RESULTS / "support_set.txt"
VERDICTS = RESULTS / "four_regime_verdicts.tsv"
COUNTS = RESULTS / "ofac50_counts.txt"
OUTPUT = RESULTS / "incumbent_check.txt"
WORK = ROOT / "data" / "work" / "opensanctions"
FROZEN_LEADS = WORK / "name_leads_28.tsv"
COLLECTION = "default"
INDEX_URL = f"https://data.opensanctions.org/datasets/latest/{COLLECTION}/index.json"
PSC_INDEX_URL = "https://data.opensanctions.org/datasets/latest/ext_gb_coh_psc/index.json"
GRAPH_INDEX_URL = "https://data.opensanctions.org/datasets/latest/ann_graph_topics/index.json"
LICENSING_URL = "https://www.opensanctions.org/licensing/"
LICENCE_TEXT = "Creative Commons 4.0 Attribution NonCommercial"
LICENCE_LINK = "https://creativecommons.org/licenses/by-nc/4.0/"
STRICT = "company-and-dob-matched-person-blockers"
HOPS = 6
ORG_SCHEMAS = {"Company", "Organization", "LegalEntity", "PublicBody"}
NUMBER = re.compile(r"^[0-9A-Z]{8}$")
HEADER = re.compile(r"^(\d+)\. (.+): aggregate ([\d.]+)% to ([\d.]+)%(; also on the list itself)?$")
FACT = re.compile(r"^   [-+] (.+?) -> (.+?), (band (\d+)-(\d+)%|list match: .*\((\w+)\)), ")
UK_NUMBER_IN_TEXT = re.compile(r"(?:oc-companies-gb-|company-information\.service\.gov\.uk/company/|opencorporates\.com/companies/gb/)([0-9A-Za-z]{8})")
DIGIT_TOKEN = re.compile(rb"(?<![0-9A-Za-z])0*([1-9][0-9]{5,7})(?![0-9A-Za-z])")
PSC_REFERENT = re.compile(rb'"gb-coh-psc-([0-9A-Z]{8})-')
OFAC_REF = re.compile(rb'"ofac-(\d+)"')
SUFFIXES = [("LIMITED", "LTD"), ("PUBLIC LIMITED COMPANY", "PLC"), ("COMPANY", "CO"), ("AND", "&")]


def fetch(url, path):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(url, headers={"User-Agent": "incumbent-check"})
        with urllib.request.urlopen(request, timeout=120) as response, open(path, "wb") as out:
            shutil.copyfileobj(response, out, 1 << 20)
    return path


def split_label(label):
    if NUMBER.match(label):
        return label, label, "Company"
    match = re.match(r"^(.*) \(([^()]+)\)$", label)
    if match:
        return match.group(1), match.group(2), "Company"
    return label, label, "Person"


def parse_support(path):
    companies, current = {}, None
    for line in path.read_text(encoding="utf-8").splitlines():
        header = HEADER.match(line)
        if header:
            name, number, _ = split_label(header.group(2))
            current = {"number": number, "name": name if name != number else "", "edges": [], "listed_owners": {}, "sdn": set(),
                       "lo": float(header.group(3)), "hi": float(header.group(4)), "self_listed": bool(header.group(5))}
            companies[number] = current
            continue
        fact = FACT.match(line) if current else None
        if not fact:
            continue
        _, owner_key, owner_kind = split_label(fact.group(1))
        if fact.group(4):
            current["edges"].append((owner_key, owner_kind, int(fact.group(4))))
        else:
            current["listed_owners"][owner_key] = (owner_kind, fact.group(6))
            sdn = re.search(r" -> OFAC SDN (\d+) ", line)
            if sdn:
                current["sdn"].add(sdn.group(1))
    return companies


def owner_listed(kind, strength, scope):
    return scope == "all-blockers" or kind == "Company" or strength == "dob_match"


def confirmed(companies, scope):
    blocked = set()
    for _ in range(HOPS + 2):
        changed = False
        for number, company in companies.items():
            lo = 0
            for owner_key, owner_kind, band_lo in company["edges"]:
                listing = company["listed_owners"].get(owner_key)
                if (listing and owner_listed(listing[0], listing[1], scope)) or owner_key in blocked:
                    lo += band_lo
            if min(lo, 100) >= 50 and number not in blocked:
                blocked.add(number)
                changed = True
        if not changed:
            break
    return blocked


def read_counts(path):
    found = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        for key in ("all-blockers confirmed (lo>=50)", f"{STRICT} confirmed (lo>=50)",
                    f"{STRICT} confirmed and directly listed", f"{STRICT} confirmed, blocked but on no list"):
            if line.startswith(key + ":"):
                found[key] = int(line.rsplit(":", 1)[1])
    return found


def read_verdicts(path):
    with path.open(encoding="utf-8") as handle:
        return {row["number"]: row for row in csv.DictReader(handle, delimiter="\t")}


def normalise_name(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().upper()
    text = re.sub(r"[^A-Z0-9& ]+", " ", text)
    text = " ".join(text.split())
    for long, short in SUFFIXES:
        text = re.sub(rf"\b{long}\b", short, text)
    text = text.replace("&", " AND ")
    return " ".join(text.split())


def uk_numbers_of(entity):
    props = entity.get("properties", {})
    found = {}
    gb = "gb" in props.get("jurisdiction", []) or "gb" in props.get("country", []) or "gb" in props.get("mainCountry", [])
    for value in props.get("registrationNumber", []) + props.get("idNumber", []):
        compact = re.sub(r"[^0-9A-Za-z]", "", value).upper()
        if gb and NUMBER.match(compact):
            found.setdefault(compact, "registrationNumber (jurisdiction gb)")
        elif gb and compact.isdigit() and len(compact) < 8:
            found.setdefault(compact.zfill(8), "registrationNumber (jurisdiction gb, zero-padded)")
    texts = entity.get("referents", []) + props.get("sourceUrl", []) + props.get("opencorporatesUrl", [])
    for text in texts:
        for match in UK_NUMBER_IN_TEXT.finditer(text):
            found.setdefault(match.group(1).upper(), "Companies House or OpenCorporates GB reference")
    return found


def scan(entities_path, numbers, names):
    by_number, by_name, ofac_refs, raw_hits = defaultdict(list), defaultdict(list), set(), Counter()
    psc_referents = defaultdict(list)
    sanctioned, owners_of = {}, defaultdict(list)
    digest = hashlib.sha256()
    schemas = Counter()
    lines = 0
    with open(entities_path, "rb") as handle:
        for raw in handle:
            digest.update(raw)
            lines += 1
            for hit in {h.decode().zfill(8) for h in DIGIT_TOKEN.findall(raw)} & numbers:
                raw_hits[hit] += 1
            if b"gb-coh-psc-" in raw:
                referenced = {r.decode() for r in PSC_REFERENT.findall(raw)} & numbers
                if referenced:
                    entity = json.loads(raw)
                    for number in referenced:
                        psc_referents[number].append(f"{entity.get('caption', '')} [{entity['schema']} {entity['id']}; topics {','.join(entity.get('properties', {}).get('topics', [])) or 'none'}]")
            if b'"ofac-' in raw:
                ofac_refs.update(OFAC_REF.findall(raw))
            if b'"schema":"Ownership"' in raw:
                entity = json.loads(raw)
                props = entity.get("properties", {})
                for asset in props.get("asset", []):
                    for owner in props.get("owner", []):
                        owners_of[asset].append((owner, ",".join(props.get("percentage", [])), ",".join(entity.get("datasets", []))))
                schemas["Ownership"] += 1
                continue
            if b'"sanction' in raw:
                entity = json.loads(raw)
                topics = entity.get("properties", {}).get("topics", [])
                if "sanction" in topics:
                    sanctioned[entity["id"]] = entity.get("caption", "")
            schema = re.search(rb'"schema":"(\w+)"', raw)
            if not schema or schema.group(1).decode() not in ORG_SCHEMAS:
                continue
            schemas[schema.group(1).decode()] += 1
            entity = json.loads(raw)
            props = entity.get("properties", {})
            record = {"id": entity["id"], "caption": entity.get("caption", ""), "schema": entity["schema"],
                      "topics": props.get("topics", []), "target": entity.get("target", False),
                      "datasets": entity.get("datasets", [])}
            for number, how in uk_numbers_of(entity).items():
                if number in numbers:
                    by_number[number].append(dict(record, how=how))
            keys = {normalise_name(name) for name in props.get("name", []) + props.get("alias", []) + props.get("previousName", [])}
            for key in keys & names:
                by_name[key].append(dict(record, how="exact normalised name"))
    return by_number, by_name, sanctioned, owners_of, digest.hexdigest(), lines, schemas, {r.decode() for r in ofac_refs}, raw_hits, psc_referents


def ownership_path(entity_id, sanctioned, owners_of):
    frontier, seen = [(entity_id, [])], {entity_id}
    for _ in range(HOPS):
        next_frontier = []
        for node, path in frontier:
            for owner, percentage, _ in owners_of.get(node, []):
                if owner in seen:
                    continue
                seen.add(owner)
                step = path + [f"{sanctioned.get(owner) or owner} ({percentage or 'no percentage'})"]
                if owner in sanctioned:
                    return step
                next_frontier.append((owner, step))
        frontier = next_frontier
    return None


SANCTIONED = "sanctioned"
CONTROL = "controlled (topic sanction.control)"
LINKED = "linked (topic sanction.linked)"
EDGE = "linked (ownership edge only, no topic)"
PRESENT = "in OpenSanctions, not flagged"
ABSENT = "not in OpenSanctions"
NO_NAME = "no name in LinkMap results"
STATUSES = [SANCTIONED, CONTROL, LINKED, EDGE, PRESENT, ABSENT]
FLAGGED = (SANCTIONED, CONTROL, LINKED, EDGE)


def status_of(matches, sanctioned, owners_of):
    best = {"status": ABSENT, "how": "", "detail": "", "ofac": False, "datasets": []}
    for match in matches:
        topics = match["topics"]
        detail = f"{match['caption']} [{match['id']}]; topics {','.join(topics) or 'none'}; datasets {','.join(match['datasets'])}"
        path = None if "sanction" in topics else ownership_path(match["id"], sanctioned, owners_of)
        if path:
            detail += "; OpenSanctions owner path " + " > ".join(reversed(path))
        if "sanction" in topics:
            status = SANCTIONED
        elif "sanction.control" in topics:
            status = CONTROL
        elif "sanction.linked" in topics:
            status = LINKED
        else:
            status = EDGE if path else PRESENT
        if STATUSES.index(status) < STATUSES.index(best["status"]):
            best = {"status": status, "how": match["how"], "detail": detail,
                    "ofac": "us_ofac_sdn" in match["datasets"], "datasets": match["datasets"]}
    return best


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", type=Path, default=WORK)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--leads", type=Path, default=FROZEN_LEADS)
    args = parser.parse_args()

    index_path = fetch(INDEX_URL, args.work / f"index_{COLLECTION}.json")
    index = json.loads(index_path.read_text(encoding="utf-8"))
    psc_index = json.loads(fetch(PSC_INDEX_URL, args.work / "index_ext_gb_coh_psc.json").read_text(encoding="utf-8"))
    graph_index = json.loads(fetch(GRAPH_INDEX_URL, args.work / "index_ann_graph_topics.json").read_text(encoding="utf-8"))
    resource = next(r for r in index["resources"] if r["name"] == "entities.ftm.json")
    entities_path = fetch(resource["url"], args.work / f"{COLLECTION}-{index['version']}" / "entities.ftm.json")
    licensing = fetch(LICENSING_URL, args.work / "licensing.html").read_text(encoding="utf-8", errors="replace")
    licence_page_text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", licensing)).split())
    licence_ok = LICENCE_TEXT in licence_page_text and LICENCE_LINK in licensing

    support = parse_support(SUPPORT)
    verdicts = read_verdicts(VERDICTS)
    counts = read_counts(COUNTS)
    all_blocked = confirmed(support, "all-blockers")
    support_confirmed = len(all_blocked)
    strict = confirmed(support, STRICT)
    leads = all_blocked - strict
    lead_names = {}
    leads_source = "results/support_set.txt (all-blockers minus strict)"
    if not leads and args.leads.exists():
        with args.leads.open(encoding="utf-8") as handle:
            lead_names = {row["number"]: row["name"] for row in csv.DictReader(handle, delimiter="\t")}
        leads = set(lead_names) - strict
        all_blocked = strict | leads
        leads_source = (f"{args.leads.relative_to(ROOT)}, frozen from results/support_set.txt as it stood at 18:41 on 8 Dec (131 confirmed under all-blockers); "
                        "results/support_set.txt and results/ofac50_counts.txt were rerun at 19:13-19:17 under the name-lead rule and now confirm only the strict set, so no results file lists the leads any more")
    listed = {n for n in all_blocked if n in support and support[n]["self_listed"]}
    strict_listed, strict_unlisted = strict & listed, strict - listed
    support_cross = re.search(r"(\d+) confirmed each, mismatches 0", SUPPORT.read_text(encoding="utf-8"))
    strict_in_verdicts = {n for n, row in verdicts.items() if row["ofac_verdict"] == "blocked"}
    checks = [
        ("confirmed in results/support_set.txt, recomputed (its cross-check line)", support_confirmed, int(support_cross.group(1)) if support_cross else None),
        ("strict confirmed (results/ofac50_counts.txt)", len(strict), counts.get(f"{STRICT} confirmed (lo>=50)")),
        ("strict directly listed (results/ofac50_counts.txt)", len(strict_listed), counts.get(f"{STRICT} confirmed and directly listed")),
        ("strict on no list (results/ofac50_counts.txt)", len(strict_unlisted), counts.get(f"{STRICT} confirmed, blocked but on no list")),
        ("strict set equal to the blocked rows of results/four_regime_verdicts.tsv", int(strict == strict_in_verdicts), 1),
        ("directly listed flags equal to results/four_regime_verdicts.tsv", int(strict_listed == {n for n in strict_in_verdicts if verdicts[n]["ofac_directly_listed"] == "true"}), 1),
    ]
    all_blockers_now = counts.get("all-blockers confirmed (lo>=50)")
    if any(a != b for _, a, b in checks):
        raise SystemExit(f"LinkMap sets do not reproduce results/ofac50_counts.txt: {checks}")

    name_of = {n: (verdicts.get(n, {}).get("name") or support.get(n, {}).get("name") or lead_names.get(n, "")) for n in all_blocked}
    names = {normalise_name(v): n for n, v in name_of.items() if v}
    by_number, by_name, sanctioned, owners_of, sha, lines, schemas, ofac_refs, raw_hits, psc_referents = scan(entities_path, set(all_blocked), set(names))

    rows = {}
    for number in sorted(all_blocked):
        key = normalise_name(name_of[number]) if name_of[number] else None
        by_num = status_of(by_number.get(number, []), sanctioned, owners_of)
        by_nm = status_of(by_name.get(key, []), sanctioned, owners_of) if key else {"status": NO_NAME, "how": "", "detail": "", "ofac": False, "datasets": []}
        chosen = by_num if by_num["status"] in FLAGGED or by_nm["status"] not in FLAGGED else dict(by_nm, how=by_nm["how"] + " (no number match flagged)")
        rows[number] = {"number": by_num, "name": by_nm, "combined": chosen, "name_candidates": len({m["id"] for m in by_name.get(key, [])}) if key else 0}

    groups = [(f"strict {len(strict)} (confirmed blocked, strict rule)", strict),
              ("  of which directly listed on the OFAC SDN list", strict_listed),
              ("  of which on no list (blocked only through ownership)", strict_unlisted),
              (f"name-only leads ({len(leads)}, confirmed only under the all-blockers rule)", leads)]

    def count_line(label, members, field):
        counter = Counter(rows[n][field]["status"] for n in members)
        ofac = sum(1 for n in members if rows[n][field]["status"] == SANCTIONED and rows[n][field]["ofac"])
        line = (f"  {label}: {len(members)} | flagged sanctioned {counter[SANCTIONED]} (from us_ofac_sdn {ofac})"
                f" | flagged linked to a sanctioned owner {counter[CONTROL] + counter[LINKED] + counter[EDGE]}"
                f" (sanction.control {counter[CONTROL]}, sanction.linked only {counter[LINKED]}, ownership edge only {counter[EDGE]})"
                f" | not flagged {counter[PRESENT] + counter[ABSENT]} (in OpenSanctions {counter[PRESENT]}, absent {counter[ABSENT]})")
        return line + (f" | no name in LinkMap results {counter[NO_NAME]}" if counter[NO_NAME] else "")

    out = []
    out.append("INCUMBENT: does OpenSanctions, the free tool an analyst uses today, already flag the UK companies LinkMap finds blocked under the OFAC 50 Percent Rule?")
    out.append(f"run: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}; script scripts/incumbent_check.py")
    out.append(f"OpenSanctions collection: {index['title']} ({index['name']}), version {index['version']}, updated {index['updated_at']}, {index['entity_count']} entities, {index['target_count']} targets")
    out.append(f"index: {INDEX_URL}")
    out.append(f"file: {resource['url']} ({resource['size']} bytes, {lines} lines, sha256 {sha})")
    out.append(f"UK PSC enrichment in the collection: {'ext_gb_coh_psc' in index.get('datasets', [])} ({psc_index['title']}, version {psc_index['version']}, {psc_index['entity_count']} entities)")
    out.append(f"graph topics in the collection: {'ann_graph_topics' in index.get('datasets', [])} ({graph_index['title']}, version {graph_index['version']}, {graph_index['entity_count']} entities)")
    out.append(f"licence: {LICENCE_TEXT} (CC BY-NC 4.0, {LICENCE_LINK}), as stated on {LICENSING_URL}: {'confirmed' if licence_ok else 'NOT FOUND on the page, check by hand'}; non-commercial use only, attribution to OpenSanctions required")
    out.append(f"scanned: {sum(schemas[s] for s in ORG_SCHEMAS)} company-like entities ({', '.join(f'{s} {schemas[s]}' for s in sorted(ORG_SCHEMAS))}), {schemas['Ownership']} Ownership relations, {len(sanctioned)} entities with topic 'sanction'")
    out.append("")
    out.append("LinkMap sets (recomputed from results/support_set.txt, checked against results/ofac50_counts.txt and results/four_regime_verdicts.tsv):")
    for label, mine, theirs in checks:
        out.append(f"  {label}: {mine} (expected {theirs})")
    out.append(f"  results/ofac50_counts.txt all-blockers confirmed now reads {all_blockers_now}")
    out.append(f"  the {len(leads)} name-only leads (blocked only through a person matched to the SDN list by name alone): from {leads_source}")
    out.append("")
    out.append("OpenSanctions status per company, strongest first over every matched entity:")
    out.append(f"  {SANCTIONED}: the entity carries topic 'sanction' (on a sanctions list OpenSanctions collects, any country)")
    out.append(f"  {CONTROL}: OpenSanctions' graph tagging (ann_graph_topics) marks it owned by a sanctioned or sanction.control entity, down the full chain, regardless of the size of the stake")
    out.append(f"  {LINKED}: one relationship (ownership, directorship, family and others) from a sanctioned entity")
    out.append(f"  {EDGE}: no topic, but OpenSanctions' Ownership relations lead from it to a 'sanction' entity within {HOPS} hops")
    out.append(f"  {PRESENT}: matched, none of the above")
    out.append(f"  {ABSENT}: no entity matched")
    out.append("match: by UK company number first (registrationNumber or idNumber on an entity with jurisdiction or country gb, or an oc-companies-gb-, Companies House or OpenCorporates GB reference); by exact normalised name second, weaker, used only where the number found nothing flagged")
    out.append("")
    for field, title in (("number", "matched by UK company number"), ("name", "matched by exact normalised name only (weaker)"), ("combined", "combined (number, then name)")):
        out.append(f"counts, {title}:")
        out += [count_line(label, members, field) for label, members in groups]
        out.append("")
    out.append("OpenSanctions sources of the companies it flags sanctioned (combined), companies per dataset:")
    for label, members in groups:
        sources = Counter(d for n in members if rows[n]["combined"]["status"] == SANCTIONED for d in rows[n]["combined"]["datasets"])
        out.append(f"  {label}: " + (", ".join(f"{d} {c}" for d, c in sources.most_common()) or "none"))
    out.append("")
    unlisted_ofac = sorted(n for n in strict_unlisted if rows[n]["combined"]["status"] == SANCTIONED and rows[n]["combined"]["ofac"])
    out.append(f"on no list in LinkMap, but OpenSanctions has the company itself from us_ofac_sdn: {len(unlisted_ofac)}" + (" (" + ", ".join(f"{n} {rows[n]['combined']['detail'].split(' [')[0]}" for n in unlisted_ofac) + "); LinkMap's direct-listing match missed it, its 50% verdict still blocks it" if unlisted_ofac else ""))
    out.append("")

    absent_all = sorted(n for n in all_blocked if rows[n]["combined"]["status"] == ABSENT)
    absent_text = [n for n in absent_all if raw_hits.get(n)]
    absent_psc = [n for n in absent_all if psc_referents.get(n)]
    out.append(f"raw-text check over every line of the file: of the {len(absent_all)} companies not in OpenSanctions, {len(absent_text)} have their company number (leading zeros optional) as a token anywhere;"
               f" {len(absent_psc)} of them only inside a referent id 'gb-coh-psc-<number>-...' on another entity's record, with lines elsewhere {sum(1 for n in absent_text if raw_hits[n] > len(psc_referents.get(n, [])))}")
    out.append("  such a referent means OpenSanctions matched a PSC filing on that company to the entity carrying it (the owner) and merged it in, but it holds no entity for the company and no Ownership relation to it, so a search or screening of the company returns nothing")
    for label, members in groups:
        hit = [n for n in members if n in absent_psc]
        sanctioned_owner = [n for n in hit if any("sanction" in text.split("topics ")[1].split(",") or "sanction]" in text for text in psc_referents[n])]
        out.append(f"  {label}: not in OpenSanctions {sum(1 for n in members if n in absent_all)}; of which number seen only in a PSC referent on another record {len(hit)}; on a record with topic 'sanction' {len(sanctioned_owner)}")
    for number in absent_psc:
        rows[number]["combined"]["detail"] = "company number seen only in PSC referent on: " + "; ".join(sorted(set(psc_referents[number])))
    out.append("")
    out.append("companies OpenSanctions does not flag, whose OFAC-listed owner (the SDN entries their verdict rests on) OpenSanctions does hold (referent ofac-<ent_num>):")
    for label, members in groups:
        missed = [n for n in members if rows[n]["combined"]["status"] in (PRESENT, ABSENT)]
        if not any(n in support for n in members):
            out.append(f"  {label}: not flagged {len(missed)}; support facts not in today's results/support_set.txt")
            continue
        with_sdn = [n for n in missed if support.get(n, {}).get("sdn")]
        owner_held = [n for n in with_sdn if support[n]["sdn"] <= ofac_refs]
        out.append(f"  {label}: not flagged {len(missed)}; of which the support facts name an SDN entry {len(with_sdn)}; every such SDN entry held by OpenSanctions {len(owner_held)}")
    out.append("")

    def tally(members):
        return Counter(rows[n]["combined"]["status"] for n in members)

    strict_c, unlisted_c, leads_c = tally(strict), tally(strict_unlisted), tally(leads)
    linked = lambda c: c[CONTROL] + c[LINKED] + c[EDGE]
    out.append(f"headline: of the strict {len(strict)}, OpenSanctions flags {strict_c[SANCTIONED]} as sanctioned and {linked(strict_c)} as linked to a sanctioned owner, and does not flag {strict_c[PRESENT] + strict_c[ABSENT]}"
               f"; of the {len(strict_unlisted)} on no list, it flags {unlisted_c[SANCTIONED]} as sanctioned, {linked(unlisted_c)} as linked ({unlisted_c[CONTROL]} sanction.control), and misses {unlisted_c[PRESENT] + unlisted_c[ABSENT]} ({unlisted_c[ABSENT]} not in OpenSanctions at all)"
               f"; for {sum(1 for n in strict_unlisted if n in absent_psc)} of those {unlisted_c[ABSENT]}, OpenSanctions' record of the sanctioned owner carries the company's PSC filing as a referent id, with no company entity, flag or Ownership relation"
               f"; of the {len(leads)} name-only leads, sanctioned {leads_c[SANCTIONED]}, linked {linked(leads_c)}, not flagged {leads_c[PRESENT] + leads_c[ABSENT]}")
    out.append("")
    out.append("limitations:")
    out.append("  OpenSanctions does not apply the OFAC 50 Percent Rule: sanction.control fires on any stake from a sanctioned owner, however small, and never sums the stakes of several blocked owners; a sanction.control flag is a link, not a blocked verdict, and it can over-flag as well as miss")
    out.append("  OpenSanctions loads UK PSC data only around entities it already holds (ext_gb_coh_psc keeps a small set), so a company it does not hold can still have its owner in OpenSanctions; a company absent here gets no hit when screened in OpenSanctions")
    out.append("  'sanctioned' covers every list OpenSanctions collects (OFAC, UK, EU, UN, Ukraine and others), not OFAC alone; the sources line and the per-company table name the datasets")
    out.append("  the owner OpenSanctions links a company to need not be the owner LinkMap's verdict rests on; the per-company detail prints OpenSanctions' own owner path where its Ownership relations reach a sanctioned entity")
    out.append("  name matching uses only the names in results/four_regime_verdicts.tsv and results/support_set.txt; companies without a name there are matched by number only")
    out.append("  the LinkMap sets are recomputed from results/support_set.txt (the facts each confirmed verdict rests on) and checked against results/ofac50_counts.txt; the store was not opened")
    out.append(f"  one snapshot: OpenSanctions {index['version']} against the LinkMap results files as read at the run time above")
    out.append("")
    out.append("per company: number | name | LinkMap verdict | OpenSanctions status | matched by | OpenSanctions detail")
    for label, members in (("strict, directly listed", strict_listed), ("strict, on no list", strict_unlisted), ("name-only lead", leads)):
        for number in sorted(members):
            row = rows[number]["combined"]
            extra = f"; {rows[number]['name_candidates']} name candidates" if rows[number]["name_candidates"] > 1 else ""
            out.append(f"{number} | {name_of[number] or '(no name in results)'} | blocked ({label}) | {row['status']} | {row['how'] or 'none'} | {row['detail']}{extra}")
    args.output.write_text("\n".join(out) + "\n", encoding="utf-8")
    print("\n".join(out[:45]))


if __name__ == "__main__":
    main()
