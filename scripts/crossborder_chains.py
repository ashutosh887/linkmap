import csv
import io
import os
import re
import sys
import time
import zipfile
from collections import Counter, defaultdict, deque
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import crossborder_common as cb
import sanctions_verdicts as sv

ROOT = cb.ROOT
WORK = cb.WORK
OUT = ROOT / "results/crossborder_chains.txt"
LINKS_TSV = ROOT / "results/crossborder_links.tsv"
UK_PSC = WORK / "crossborder_uk_foreign_corporate_psc.tsv"
UK_OWNS = WORK / "csv_final/owns_company.csv"
UK_NAMES = WORK / "company_names.csv"
GLEIF_RELATIONSHIPS = WORK / "gleif/global/relationships.tsv"
STORES = {"LV": WORK / "linkmap-lv.rl", "EE": WORK / "linkmap-ee.rl", "SK": WORK / "linkmap-sk.rl"}
VERDICTS = {"GB": ROOT / "results/four_regime_verdicts.tsv", "LV": ROOT / "results/lv_four_regime_verdicts.tsv",
            "EE": ROOT / "results/ee_four_regime_verdicts.tsv", "SK": ROOT / "results/sk_four_regime_verdicts.tsv"}
RA = {"RA000585": "GB", "RA000423": "LV", "RA000181": "EE", "RA000526": "SK"}
COUNTRY_WORDS = {"EE": ("ESTONIA", "EESTI"), "LV": ("LATVIA", "LATVIJA"), "SK": ("SLOVAKIA", "SLOVAK REPUBLIC", "SLOVENSK")}
UK_WORDS = ("UNITED KINGDOM", "ENGLAND", "WALES", "SCOTLAND", "NORTHERN IRELAND", "COMPANIES HOUSE", "GBR", "GB-")
NAMES = {"GB": "UK", "LV": "Latvia", "EE": "Estonia", "SK": "Slovakia"}
EXAMPLES = 12


def number_of(country, raw):
    text = re.sub(r"[^0-9A-Z]", "", (raw or "").upper())
    if country == "GB":
        found = re.fullmatch(r"([A-Z]{2})?(\d{1,8})", text)
        if not found:
            return ""
        prefix, digits = found.group(1) or "", found.group(2)
        return prefix + digits.zfill(8 - len(prefix))
    digits = re.sub(r"\D", "", text)
    return {"EE": digits if len(digits) == 8 else "", "LV": digits if len(digits) == 11 else "", "SK": digits.zfill(8) if 6 <= len(digits) <= 8 else ""}[country]


def registers():
    import ee_import
    import import_lv
    found = {"GB": {}, "LV": {}, "EE": {}, "SK": {}}
    with UK_NAMES.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            found["GB"][row["number"]] = row["name"]
    for number, entry in import_lv.load_register().items():
        found["LV"][number] = entry["name"]
    for number, entry in ee_import.load_register().items():
        found["EE"][number] = entry["name"]
    if (WORK / "sk_register.tsv").exists():
        with (WORK / "sk_register.tsv").open(encoding="utf-8") as handle:
            for row in csv.DictReader(handle, delimiter="\t"):
                found["SK"][row["number"]] = row["name"]
    return found


GENERIC = {"LIMITED", "LTD", "OU", "SIA", "SRO", "S", "R", "O", "AS", "A", "PLC", "GROUP", "HOLDING", "HOLDINGS", "COMPANY", "THE", "SABIEDRIBA", "AR", "IEROBEZOTU",
           "ATBILDIBU", "AKCIJU", "OSAUHING", "AKTSIASELTS", "SPOL", "OMANIKUKONTO", "INC", "LLC", "GMBH", "AB", "OY", "UAB", "SE", "AG", "BV", "SA", "CO"}


def name_words(text):
    return {w for w in cb.fold(cb.normalise(text or "", "entity")).split() if w not in GENERIC}


def same_name(first, second):
    a, b = name_words(first), name_words(second)
    return bool(a & b)


def store_edges():
    domestic = defaultdict(list)
    foreign_rows = defaultdict(list)
    for country, store in STORES.items():
        if not store.exists():
            continue
        for row in sv.run(store, f"MATCH (a:Company)-[r:OWNS]->(b:Company) WHERE a.jurisdiction = '{country}' RETURN a.number AS a, b.number AS b, r.pct AS pct"):
            domestic[(country, row["a"])].append(((country, row["b"]), row["pct"]))
        for row in sv.run(store, "MATCH (f:Company {jurisdiction: 'foreign'})-[r:OWNS]->(c:Company) RETURN f.number AS id, f.name AS name, "
                                 "coalesce(f.country, '') AS country, coalesce(f.foreign_id, '') AS code, c.number AS owned, c.name AS owned_name, r.pct AS pct"):
            foreign_rows[country].append(row)
    with UK_OWNS.open(newline="") as handle:
        for row in csv.reader(handle):
            if row[0].startswith("C") and row[1].startswith("C"):
                domestic[("GB", row[0][1:])].append((("GB", row[1][1:]), f"{row[2]}-{row[3]}"))
    return domestic, foreign_rows


def uk_psc_country(row):
    text = " ".join(row[key] for key in ("country_registered", "place_registered", "legal_authority", "legal_form")).upper()
    hits = [cc for cc, words in COUNTRY_WORDS.items() if any(word in text for word in words)]
    if not hits and row["address_country"].upper() in ("ESTONIA", "LATVIA", "SLOVAKIA") and not any(word in text for word in UK_WORDS):
        hits = [{"ESTONIA": "EE", "LATVIA": "LV", "SLOVAKIA": "SK"}[row["address_country"].upper()]]
    return hits[0] if len(hits) == 1 else ""


def band(natures):
    found = re.findall(r"ownership-of-shares-(\d+)-to-(\d+)-percent", natures)
    return f"{found[0][0]}-{found[0][1]}" if found else "control"


def code_keys(raw):
    text = re.sub(r"[^0-9A-Z]", "", (raw or "").upper())
    keys = {text} if len(text) >= 4 else set()
    court = re.search(r"(HR[AB])\s*(\d+)", (raw or "").upper())
    if court:
        keys.add(court.group(1) + court.group(2))
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) >= 6:
        keys.add(digits)
    return keys


def gleif_links(register, foreign_codes):
    wanted = {}
    by_code = {}
    names = {}
    with cb.GLEIF_ENTITIES.open(encoding="utf-8") as handle:
        header = handle.readline().rstrip("\n").split("\t")
        ra_at, id_at, lei_at, name_at, jur_at = (header.index(k) for k in ("ra", "ra_entity_id", "lei", "name", "jurisdiction"))
        for line in handle:
            parts = line.rstrip("\n").split("\t")
            country = RA.get(parts[ra_at])
            if country:
                number = number_of(country, parts[id_at])
                if number in register[country]:
                    wanted[parts[lei_at]] = (country, number, parts[name_at])
            jurisdiction = parts[jur_at][:2]
            for key in code_keys(parts[id_at]):
                if (jurisdiction, key) in foreign_codes:
                    by_code.setdefault((jurisdiction, key), set()).add(parts[lei_at])
                    names[parts[lei_at]] = (parts[name_at], parts[jur_at])
    links = []
    parents = defaultdict(list)
    with GLEIF_RELATIONSHIPS.open(encoding="utf-8") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            if row["relationship_status"] != "ACTIVE":
                continue
            parents[row["child"]].append((row["parent"], row["kind"]))
            child, parent = wanted.get(row["child"]), wanted.get(row["parent"])
            if child and parent and child[0] != parent[0]:
                links.append((parent, child, row["kind"]))
    return wanted, links, by_code, names, parents


def verdicts():
    found = {}
    for country, path in VERDICTS.items():
        if path.exists():
            for row in csv.DictReader(path.open(), delimiter="\t"):
                settled = [p.upper() for p in ("ofac", "uk", "eu") if row[f"{p}_verdict"] in ("blocked", "owned or controlled")]
                if settled:
                    found[(country, row["number"])] = settled
    return found


def descendants(domestic, links_from, start, limit=8):
    seen = {start: 0}
    queue = deque([start])
    while queue:
        node = queue.popleft()
        if seen[node] >= limit:
            continue
        for target, _ in domestic.get(node, ()):
            if target not in seen:
                seen[target] = seen[node] + 1
                queue.append(target)
    return seen


def main():
    started = time.time()
    register = registers()
    domestic, foreign_rows = store_edges()
    links = []
    leads = Counter()
    lead_examples = []
    lv_foreign = []
    index = defaultdict(list)
    for country in ("GB", "EE", "SK", "LV"):
        for number, name in register[country].items():
            key = " ".join(sorted(name_words(name)))
            if key:
                index[key].append((country, number))
    for country, rows in foreign_rows.items():
        for row in rows:
            owner_cc = row["country"] if row["country"] in register and row["country"] != country else ""
            number = number_of(owner_cc, row["code"]) if owner_cc else ""
            if number and number in register[owner_cc]:
                links.append({"source": f"{NAMES[country]} shareholder row (owner's own registration code)", "owner": (owner_cc, number), "owner_name": register[owner_cc][number],
                              "owned": (country, row["owned"]), "owned_name": row["owned_name"], "stake": f"{row['pct']:.2f}%", "name_agrees": same_name(row["name"], register[owner_cc][number]),
                              "row_name": row["name"]})
            elif owner_cc:
                hits = [hit for hit in index.get(" ".join(sorted(name_words(row["name"]))), []) if hit[0] == owner_cc]
                if len(hits) == 1:
                    links.append({"source": f"{NAMES[country]} shareholder row (owner's country and a name only one company in that register has)", "owner": hits[0],
                                  "owner_name": register[owner_cc][hits[0][1]], "owned": (country, row["owned"]), "owned_name": row["owned_name"], "stake": f"{row['pct']:.2f}%",
                                  "name_agrees": True, "row_name": row["name"]})
                else:
                    leads[f"{NAMES[country]} rows naming {NAMES[owner_cc]} as the owner's country with no matching code or unique name"] += 1
            elif country == "LV":
                leads["Latvia foreign corporate owners (no country, no code in members.csv)"] += 1
                lv_foreign.append(row)
    uk_rows = list(csv.DictReader(UK_PSC.open(encoding="utf-8"), delimiter="\t"))
    uk_country = Counter()
    for row in uk_rows:
        owner_cc = uk_psc_country(row)
        if not owner_cc:
            continue
        uk_country[owner_cc] += 1
        number = number_of(owner_cc, row["registration_number"])
        if number and number in register[owner_cc]:
            links.append({"source": "UK PSC row (corporate owner's registration number and country)", "owner": (owner_cc, number), "owner_name": register[owner_cc][number],
                          "owned": ("GB", row["company_number"]), "owned_name": register["GB"].get(row["company_number"], ""), "stake": band(row["natures"]),
                          "name_agrees": same_name(row["name"], register[owner_cc][number]), "row_name": row["name"]})
        else:
            leads[f"UK PSC rows naming {NAMES[owner_cc]} with a number not in its register"] += 1
            if len(lead_examples) < 5:
                lead_examples.append(f"{row['company_number']} owned by {row['name']} ({row['registration_number']}, {row['country_registered']})")
    confirmed = [link for link in links if link["name_agrees"]]
    foreign_codes = {}
    for country, rows in foreign_rows.items():
        for row in rows:
            if row["code"] and row["country"] not in ("", country):
                for key in code_keys(row["code"]):
                    foreign_codes[(row["country"], key)] = True
    wanted, consolidations, by_code, lei_names, gleif_parents = gleif_links(register, foreign_codes)
    resolved = []
    for country, rows in foreign_rows.items():
        for row in rows:
            if not row["code"] or row["country"] in ("", country):
                continue
            leis = set().union(*(by_code.get((row["country"], key), set()) for key in code_keys(row["code"])))
            leis = {lei for lei in leis if same_name(row["name"], lei_names[lei][0])}
            if len(leis) == 1:
                resolved.append((country, row, leis.pop()))
    for parent, child, kind in consolidations:
        links.append({"source": f"GLEIF {kind.replace('_', ' ').lower()} (accounting consolidation, no percentage)", "owner": parent[:2], "owner_name": parent[2],
                      "owned": child[:2], "owned_name": child[2], "stake": "control", "name_agrees": True, "row_name": parent[2]})
    flagged = verdicts()
    lines = ["command: python3 scripts/crossborder_chains.py",
             "inputs: data/work/linkmap-lv.rl, linkmap-ee.rl, linkmap-sk.rl (foreign owners with country and code, company OWNS edges); data/work/csv_final/owns_company.csv (UK company OWNS edges);",
             "        data/work/crossborder_uk_foreign_corporate_psc.tsv (scripts/crossborder_uk_psc.py over the PSC snapshot of 2026-12-01); registers: BasicCompanyData 2026-12-01, Latvia register.csv,",
             "        Estonia lihtandmed, Slovakia RPO (data/work/sk_register.tsv); GLEIF Golden Copy 2026-12-02 (entities.tsv, relationships.tsv); verdict TSVs in results/",
             "rule: a link crosses a border when the owner is identified in one country's register by its own registration number and the company it holds is in another's.",
             "      Shareholder and PSC links count only when the quoted number is in the owner's register and the quoted name shares a word with the register's name for it.",
             "      A shareholder row with the owner's country and no usable code counts when its name, generic words aside, is held by exactly one company in that country's register.",
             "      GLEIF links join the LEI's registration authority (RA000585 GB, RA000423 LV, RA000181 EE, RA000526 SK) and number to the register.", ""]
    lines.append("Registers")
    for country, numbers in register.items():
        lines.append(f"  {NAMES[country]}: {len(numbers)} registration numbers")
    lines.append(f"  LEIs whose authority and number resolve to one of the four registers: {len(wanted)}; by country: {dict(Counter(v[0] for v in wanted.values()))}")
    lines.append("")
    lines.append("Foreign corporate shareholders resolved to an LEI (GLEIF jurisdiction plus the registration code the shareholder row quotes, names sharing a word)")
    owner_rows = Counter(country for country, rows in foreign_rows.items() for row in rows if row["code"] and row["country"] not in ("", country))
    for country in sorted(owner_rows):
        got = [item for item in resolved if item[0] == country]
        lines.append(f"  {NAMES[country]}: {len({item[2] for item in got})} distinct LEIs for {len(got)} of {owner_rows[country]} owner-company rows that quote a foreign code")
    via = []
    for country, row, lei in resolved:
        for parent, kind in gleif_parents.get(lei, ()):
            home = wanted.get(parent)
            if home and home[0] != country:
                via.append((home, kind, lei, row, country))
    unique = list({(home[:2], lei, row["owned"]): (home, kind, lei, row, country) for home, kind, lei, row, country in via}.values())
    third = [item for item in unique if lei_names[item[2]][1][:2] not in (item[0][0], item[4])]
    lines.append(f"  owner rows whose LEI has a GLEIF parent (direct or ultimate) in another of the four registers: {len(unique)} distinct parent-owner-company chains; "
                 f"through a third country (the owner is registered in neither the parent's nor the company's country): {len(third)}")
    for home, kind, lei, row, country in sorted(unique, key=lambda item: item in third, reverse=True)[:EXAMPLES]:
        lines.append(f"    {NAMES[home[0]]} {home[1]} {home[2]} -[GLEIF {kind.lower().replace('_', ' ')}]-> {lei_names[lei][0]} ({lei_names[lei][1]}, LEI {lei}) "
                     f"-[{row['pct']:.2f}% in the {NAMES[country]} register]-> {NAMES[country]} {row['owned']} {row['owned_name']}")
    lines.append("")
    lines.append("Cross-border links by source")
    by_source = Counter(link["source"] for link in links)
    by_source_confirmed = Counter(link["source"] for link in links if link["name_agrees"])
    for source, count in sorted(by_source.items()):
        lines.append(f"  {source}: {count} (name agrees: {by_source_confirmed[source]})")
    kept = list({(link["owner"], link["owned"]): link for link in reversed([link for link in links if link["name_agrees"]])}.values())[::-1]
    lines.append(f"  links kept (number in register and name agrees, one per owner and company pair): {len(kept)}")
    pairs = Counter(f"{link['owner'][0]}->{link['owned'][0]}" for link in kept)
    lines.append("  kept links by direction (owner country -> company country): " + ", ".join(f"{k} {v}" for k, v in pairs.most_common()))
    lines.append(f"  UK PSC rows whose owner names Estonia, Latvia or Slovakia: {dict(uk_country)}")
    for key, value in sorted(leads.items()):
        lines.append(f"  not joined: {key}: {value}")
    lines.append("")
    reach = {}
    for link in kept:
        reach[link["owned"]] = descendants(domestic, None, link["owned"])
    crossed = set().union(*reach.values()) if reach else set()
    lines.append("Companies whose ownership chain crosses a border")
    lines.append(f"  distinct companies held through a cross-border link (the held company and every company below it, up to 8 hops): {len(crossed)}")
    lines.append("  by country: " + ", ".join(f"{NAMES[k]} {v}" for k, v in Counter(node[0] for node in crossed).most_common()))
    deep = [node for seen in reach.values() for node, depth in seen.items() if depth >= 1]
    lines.append(f"  of which below the held company (one or more domestic hops after the border): {len(set(deep))}")
    links_by_owner = defaultdict(list)
    for link in kept:
        links_by_owner[link["owner"]].append(link)
    double = []
    for first in kept:
        for node in reach[first["owned"]]:
            for second in links_by_owner.get(node, ()):
                if second["owned"][0] != node[0]:
                    double.append((first, node, second))
    lines.append(f"  chains crossing two borders (A owns B across a border, B's chain reaches C, C owns D across another): {len(double)}")
    for first, node, second in double[:EXAMPLES]:
        lines.append(f"    {NAMES[first['owner'][0]]} {first['owner'][1]} {first['owner_name']} -> {NAMES[first['owned'][0]]} {first['owned'][1]} {first['owned_name']}"
                     f"{'' if node == first['owned'] else f' -> ... -> {node[1]}'} -> {NAMES[second['owned'][0]]} {second['owned'][1]} {second['owned_name']} ({first['stake']}, {second['stake']})")
    lines.append("")
    lines.append("Verdicts that cross a border (the owner side has a settled OFAC, UK or EU verdict in its own country's store)")
    exposed = []
    for link in kept:
        regimes = flagged.get(link["owner"])
        if regimes:
            exposed.append((link, regimes))
    lines.append(f"  links whose owner has a settled verdict at home: {len(exposed)}")
    for link, regimes in exposed[:EXAMPLES]:
        below = len(reach[link["owned"]])
        lines.append(f"    {'/'.join(regimes)}: {NAMES[link['owner'][0]]} {link['owner'][1]} {link['owner_name']} -> {NAMES[link['owned'][0]]} {link['owned'][1]} {link['owned_name']} "
                     f"({link['stake']}; {below} companies at or below it; {link['source']})")
    held_flagged = [(link, flagged[link["owned"]]) for link in kept if link["owned"] in flagged]
    lines.append(f"  links whose held company has a settled verdict in its own store: {len(held_flagged)}")
    for link, regimes in held_flagged[:EXAMPLES]:
        lines.append(f"    {'/'.join(regimes)}: {NAMES[link['owned'][0]]} {link['owned'][1]} {link['owned_name']} is held by {NAMES[link['owner'][0]]} {link['owner'][1]} {link['owner_name']} ({link['stake']})")
    lines.append("")
    lines.append("Examples of cross-border links (largest chains below the held company first)")
    ordered = sorted(kept, key=lambda link: (-len(reach[link["owned"]]), link["source"], link["owned"]))
    shown = Counter()
    for link in ordered:
        if shown[link["source"]] >= 5:
            continue
        shown[link["source"]] += 1
        lines.append(f"  {NAMES[link['owner'][0]]} {link['owner'][1]} {link['owner_name']} -> {NAMES[link['owned'][0]]} {link['owned'][1]} {link['owned_name']} "
                     f"({link['stake']}; {len(reach[link['owned']])} companies at or below; {link['source']}; row says '{link['row_name']}')")
    lines.append("")
    lines.append("Name-only leads (not counted above): Latvian foreign corporate owners whose name equals exactly one company name in another register")
    name_leads = Counter()
    lead_rows = []
    for row in lv_foreign:
        hits = [hit for hit in index.get(" ".join(sorted(name_words(row["name"]))), []) if hit[0] != "LV"]
        if len(hits) == 1:
            name_leads[hits[0][0]] += 1
            lead_rows.append((row, hits[0]))
    lines.append("  " + ", ".join(f"{NAMES[k]} {v}" for k, v in name_leads.most_common()) + f" (of {len(lv_foreign)} owner-company rows)")
    for row, hit in lead_rows[:5]:
        lines.append(f"    '{row['name']}' -> {NAMES[hit[0]]} {hit[1]} {register[hit[0]][hit[1]]} (owns Latvia {row['owned']} {row['owned_name']}, {row['pct']:.2f}%)")
    lines.append("")
    rejected = [link for link in links if not link["name_agrees"]]
    lines.append(f"Number matched but name disagrees (dropped): {len(rejected)}")
    for link in rejected[:5]:
        lines.append(f"  row '{link['row_name']}' quotes {NAMES[link['owner'][0]]} {link['owner'][1]}, which the register names '{link['owner_name']}' ({link['source']})")
    if lead_examples:
        lines.append("UK PSC rows naming one of the countries with a number not in its register, first 5:")
        lines += [f"  {example}" for example in lead_examples]
    lines.append(f"seconds: {time.time() - started:.0f}")
    with LINKS_TSV.open("w", newline="", encoding="utf-8") as sink:
        writer = csv.writer(sink, delimiter="\t", lineterminator="\n")
        writer.writerow(["owner_country", "owner_number", "owner_name", "owned_country", "owned_number", "owned_name", "stake", "source", "name_agrees", "companies_at_or_below"])
        for link in links:
            writer.writerow([*link["owner"], link["owner_name"], *link["owned"], link["owned_name"], link["stake"], link["source"], str(link["name_agrees"]).lower(),
                             len(reach.get(link["owned"], ())) if link["name_agrees"] else ""])
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
