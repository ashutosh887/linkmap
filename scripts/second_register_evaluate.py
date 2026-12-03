import csv
import json
import re
import subprocess
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "results/second_register_evaluation.txt"
SDN = ROOT / "data/raw/sdn.csv"
UK_XML = ROOT / "data/raw/uk_sanctions/UK-Sanctions-List.xml"
EU_XML = ROOT / "data/raw/eu_sanctions/eu_fsf.xml"
EU_NS = "{http://eu.europa.ec/fpi/fsd/export}"

PROBES = {
    "LV": ["https://data.gov.lv/dati/api/3/action/package_show?id=members",
           "https://data.gov.lv/dati/api/3/action/package_show?id=patiesie-labuma-guveji",
           "https://data.gov.lv/dati/api/3/action/package_show?id=uz"],
    "EE": ["https://avaandmed.ariregister.rik.ee/sites/default/files/avaandmed/ettevotja_rekvisiidid__osanikud.json.zip",
           "https://avaandmed.ariregister.rik.ee/sites/default/files/avaandmed/ettevotja_rekvisiidid__kasusaajad.json.zip"],
    "DK": ["http://distribution.virk.dk/cvr-permanent/virksomhed/_search"],
    "SK": ["https://rpvs.gov.sk/opendatav2/PartneriVerejnehoSektora?$top=1"],
    "NO": ["https://data.brreg.no/enhetsregisteret/api/enheter/lastned"],
    "CZ": ["https://dataor.justice.cz/api/3/action/package_list"],
    "FR": ["https://data.inpi.fr/"],
}

COUNTRY = {"LV": ("Latvia", "LV"), "EE": ("Estonia", "EE"), "DK": ("Denmark", "DK"), "SK": ("Slovakia", "SK"),
           "NO": ("Norway", "NO"), "CZ": ("Czech", "CZ"), "FR": ("France", "FR")}

SOURCES = [
    ("LV", "Latvia Enterprise Register (data.gov.lv): members.csv, beneficial_owners.csv, register.csv",
     "CC0-1.0", 5, "daily", 5, "shares and nominal per member; % = member capital / company capital", 4,
     "186,820 member rows, 201,068 BO rows, all entity types; bulk CSV, no key", 5,
     "masked personal code gives birth day and month; BO file has forename and surname", 4),
    ("EE", "Estonia e-Business Register open data: osanikud (shareholders), kasusaajad (BOs)",
     "CC-BY-4.0", 4, "daily", 5, "osaluse_protsent explicit per shareholder", 5,
     "773 MB JSON shareholders file; bulk, no key", 4,
     "personal codes and birth dates removed (null) in the open file", 2),
    ("DK", "Denmark CVR via Virk system-to-system (Erhvervsstyrelsen)",
     "free reuse, but access needs a registered user and agreement", 2, "live", 5,
     "EJERANDEL_PROCENT in bands (5%, 10%, 15%, 20%, 25%, 33.33%, 50%, 66.67%, 90%, 100%)", 4,
     "Elasticsearch API, credentials required; no anonymous bulk file", 2, "names only", 2),
    ("SK", "Slovakia RPVS (register of public-sector partners)",
     "open data, no explicit licence", 2, "live", 4, "beneficial owners without percentages", 1,
     "only firms contracting with the state (about 40k)", 2, "names, some birth dates", 3),
    ("NO", "Norway: Bronnoysund Enhetsregisteret + Skatteetaten Aksjonaerregisteret",
     "NLOD for Enhetsregisteret; shareholder register not an open bulk download", 1, "yearly (shareholders)", 2,
     "shareholdings exist, but only via Skatteetaten on request or third parties", 2,
     "Enhetsregisteret bulk file has no ownership", 1, "birth year in shareholder register", 3),
    ("CZ", "Czech public register open data (dataor.justice.cz)",
     "open data, no explicit licence", 2, "yearly XML per court", 3,
     "shareholder podil as free text; BO register (ESM) closed to the public since 2022", 2,
     "per-court XML, about 500k companies", 3, "names, birth dates", 3),
    ("FR", "France INPI RBE (registre des beneficiaires effectifs)",
     "restricted to legitimate-interest access since 2024 (CJEU C-37/20)", 0, "live", 4,
     "percentages exist, not public", 0, "no public bulk", 0, "not public", 0),
]
WEIGHTS = (3, 1, 3, 2, 1)


def probe(url):
    request = urllib.request.Request(url, method="HEAD" if url.endswith(".zip") else "GET", headers={"User-Agent": "linkmap"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            body = b"" if request.method == "HEAD" else response.read(2_000_000)
            info = f"{response.status} length={response.headers.get('content-length', len(body))} last_modified={response.headers.get('last-modified', '')}"
            if url.startswith("https://data.gov.lv") and body:
                result = json.loads(body)["result"]
                info += f" licence={result.get('license_id')} modified={result.get('metadata_modified')} resources={[r['name'] for r in result['resources']]}"
            return info
    except Exception as error:
        return f"error {type(error).__name__}: {str(error)[:120]}"


def ofac_mentions():
    counts = {code: [0, 0] for code in COUNTRY}
    with SDN.open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            text = " ".join(row)
            for code, (name, _) in COUNTRY.items():
                if name in text:
                    counts[code][0] += 1
                    counts[code][1] += bool(re.search(rf"Number [0-9A-Z-]+ \({name}", text))
    return counts


def uk_mentions():
    counts = {code: 0 for code in COUNTRY}
    for designation in ET.parse(UK_XML).getroot().iter("Designation"):
        text = " ".join(t for t in designation.itertext())
        for code, (name, _) in COUNTRY.items():
            counts[code] += name in text
    return counts


def eu_mentions():
    counts = {code: [0, 0] for code in COUNTRY}
    for entry in ET.parse(EU_XML).getroot().findall(f"{EU_NS}sanctionEntity"):
        codes = {node.get("countryIso2Code") for node in entry.iter() if node.get("countryIso2Code")}
        regs = {node.get("countryIso2Code") for node in entry.findall(f"{EU_NS}identification") if node.get("identificationTypeCode") == "regnumber"}
        for code, (_, iso) in COUNTRY.items():
            counts[code][0] += iso in codes
            counts[code][1] += iso in regs
    return counts


def main():
    lines = ["Second beneficial-ownership register: evaluation", f"run: {subprocess.run(['date', '-u'], capture_output=True, text=True).stdout.strip()}", ""]
    lines.append("Probes (HTTP status, size, dates as served now):")
    for code, urls in PROBES.items():
        for url in urls:
            lines.append(f"  {code} {url}: {probe(url)}")
    ofac, uk, eu = ofac_mentions(), uk_mentions(), eu_mentions()
    lines += ["", "List exposure (measured from the list files LinkMap already holds):",
              "  code | OFAC SDN rows naming country | OFAC rows with a registration number of that country | UK designations naming country | EU entries with that country code | EU entries with a regnumber of that country"]
    for code in COUNTRY:
        lines.append(f"  {code} | {ofac[code][0]} | {ofac[code][1]} | {uk[code]} | {eu[code][0]} | {eu[code][1]}")
    lines += ["", f"Scores 0-5. Weights: licence {WEIGHTS[0]}, freshness {WEIGHTS[1]}, percentages {WEIGHTS[2]}, bulk size and access {WEIGHTS[3]}, person identifiers {WEIGHTS[4]}. Max {5 * sum(WEIGHTS)}.",
              "code | licence | fresh | pct | bulk | ids | total | source"]
    scored = []
    for code, name, licence, s_lic, fresh, s_fresh, pct, s_pct, bulk, s_bulk, ids, s_ids in SOURCES:
        total = sum(w * s for w, s in zip(WEIGHTS, (s_lic, s_fresh, s_pct, s_bulk, s_ids)))
        scored.append((total, code))
        lines.append(f"{code} | {s_lic} | {s_fresh} | {s_pct} | {s_bulk} | {s_ids} | {total} | {name}")
        lines.append(f"     licence: {licence}; freshness: {fresh}; percentages: {pct}; bulk: {bulk}; persons: {ids}")
    scored.sort(reverse=True)
    lines += ["", f"winner: {scored[0][1]} ({scored[0][0]}), runner-up: {scored[1][1]} ({scored[1][0]})",
              "Reading: LV and EE both publish daily bulk shareholder files under licences that allow redistribution.",
              "LV wins on licence (CC0, no attribution duty) and on person matching (birth day and month from the masked code).",
              "EE has explicit percentages but strips birth dates, so person list matches there could only ever be name-only leads.",
              "EE is the next import; the same importer shape fits its osaluse_protsent field directly."]
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
