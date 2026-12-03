import csv
import hashlib
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise, pad_number

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data/work"
EU_XML = ROOT / "data/raw/eu_sanctions/eu_fsf.xml"
UN_XML = ROOT / "data/raw/un_sanctions/consolidated.xml"
EU_URL = "https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw"
UN_URL = "https://scsanctions.un.org/resources/xml/en/consolidated.xml"
COUNTS_PATH = ROOT / "results/eu_un_sanctions_counts.txt"
EU_NS = "{http://eu.europa.ec/fpi/fsd/export}"
EU_KINDS = {"person": "individual", "enterprise": "entity"}
UK_COUNTRY = {"GB", "UK"}
COMPANY_NUMBER = re.compile(r"^(?:[A-Z]{2}\d{6}|\d{6,8})$")
UN_NAME_PARTS = ("FIRST_NAME", "SECOND_NAME", "THIRD_NAME", "FOURTH_NAME")
UN_ISO_DATE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})")
UN_COMPANY_NUMBER = re.compile(r"(?:Companies House|UK company|United Kingdom company|company (?:registration )?number)[^0-9A-Z]{0,20}([A-Z]{2}\d{6}|\d{6,8})", re.I)


def fetch(path, url):
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "linkmap"})
    with urllib.request.urlopen(request, timeout=1800) as response:
        path.write_bytes(response.read())


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def eu_records():
    root = ET.parse(EU_XML).getroot()
    generated = root.get("generationDate")
    records = []
    for entry in root.findall(f"{EU_NS}sanctionEntity"):
        subject = entry.find(f"{EU_NS}subjectType")
        kind = EU_KINDS.get(subject.get("code") if subject is not None else "")
        if kind is None:
            continue
        list_id = entry.get("euReferenceNumber") or f"EU-LOGICAL-{entry.get('logicalId')}"
        names = []
        for alias in entry.findall(f"{EU_NS}nameAlias"):
            text = " ".join((alias.get("wholeName") or "").split())
            if text and text not in names:
                names.append(text)
        if not names:
            continue
        regulations = entry.findall(f"{EU_NS}regulation")
        programmes = sorted({r.get("programme") for r in regulations if r.get("programme")})
        listed_on = min((r.get("publicationDate") for r in regulations if r.get("publicationDate")), default="")
        births = sorted({(int(b.get("year")), int(b.get("monthOfYear") or 0))
                         for b in entry.findall(f"{EU_NS}birthdate") if (b.get("year") or "").isdigit()})
        numbers = []
        if kind == "entity":
            for ident in entry.findall(f"{EU_NS}identification"):
                number = (ident.get("number") or "").strip().upper().replace(" ", "")
                if ident.get("identificationTypeCode") == "regnumber" and ident.get("countryIso2Code") in UK_COUNTRY \
                        and COMPANY_NUMBER.match(number):
                    numbers.append((pad_number(number), f"regnumber {number} ({ident.get('countryDescription')})"))
        countries = sorted({a.get("countryIso2Code") for a in entry.findall(f"{EU_NS}address") if a.get("countryIso2Code") not in (None, "", "00")})
        records.append({"id": list_id, "names": names, "kind": kind, "programme": "|".join(programmes),
                        "listed_on": listed_on, "un_id": entry.get("unitedNationId") or "", "countries": countries,
                        "births": births, "numbers": numbers})
    return generated, records


def un_dates(node):
    found = set()
    for dob in node.findall("INDIVIDUAL_DATE_OF_BIRTH"):
        exact = UN_ISO_DATE.match(dob.findtext("DATE") or "")
        if exact:
            found.add((int(exact.group(1)), int(exact.group(2))))
        for tag in ("YEAR", "FROM_YEAR", "TO_YEAR"):
            year = (dob.findtext(tag) or "").strip()
            if year.isdigit():
                found.add((int(year), 0))
    return sorted(found)


def un_records():
    root = ET.parse(UN_XML).getroot()
    generated = root.get("dateGenerated")
    records = []
    for group, kind, alias_tag in (("INDIVIDUALS", "individual", "INDIVIDUAL_ALIAS"), ("ENTITIES", "entity", "ENTITY_ALIAS")):
        for node in root.find(group):
            list_id = (node.findtext("REFERENCE_NUMBER") or "").strip()
            primary = " ".join(" ".join((node.findtext(tag) or "").split()) for tag in UN_NAME_PARTS).strip()
            primary = " ".join(primary.split())
            names = [primary] if primary else []
            for alias in node.findall(alias_tag):
                text = " ".join((alias.findtext("ALIAS_NAME") or "").split())
                if text and text not in names:
                    names.append(text)
            if not list_id or not names:
                continue
            comments = node.findtext("COMMENTS1") or ""
            numbers = []
            address_tag = "ENTITY_ADDRESS" if kind == "entity" else "INDIVIDUAL_ADDRESS"
            countries = sorted({"GB" if "united kingdom" in text.lower() else text
                                for text in ((a.findtext("COUNTRY") or "").strip() for a in node.findall(address_tag)) if text})
            uk_address = "GB" in countries
            if kind == "entity" and uk_address:
                numbers = [(pad_number(m.group(1).upper()), "COMMENTS1: " + " ".join(m.group(0).split()))
                           for m in UN_COMPANY_NUMBER.finditer(comments)]
            records.append({"id": list_id, "names": names, "kind": kind,
                            "programme": (node.findtext("UN_LIST_TYPE") or "").strip(),
                            "listed_on": (node.findtext("LISTED_ON") or "").strip(), "un_id": list_id, "countries": countries,
                            "births": un_dates(node) if kind == "individual" else [], "numbers": numbers})
    return generated, records


def write(path, header, body):
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(body)


def emit(prefix, records):
    designations = sorted([r["id"], r["names"][0], r["kind"], r["programme"], r["listed_on"], r["un_id"], "|".join(r["countries"])] for r in records)
    names = sorted([r["id"], text, normalise(text, "entity"), r["kind"], f"{prefix.upper()}_PRIMARY" if position == 0 else f"{prefix.upper()}_ALIAS"]
                   for r in records for position, text in enumerate(r["names"]) if normalise(text, "entity"))
    births = sorted([r["id"], year, month] for r in records for year, month in r["births"])
    numbers = sorted({(r["id"], number, evidence) for r in records for number, evidence in r["numbers"]})
    write(WORK / f"{prefix}_designations.csv", ["list_id", "name", "type", "programme", "listed_on", "un_id", "address_countries"], designations)
    write(WORK / f"{prefix}_sanctions.csv", ["list_id", "name", "normalised_name", "type", "source"], names)
    write(WORK / f"{prefix}_births.csv", ["list_id", "birth_year", "birth_month"], births)
    write(WORK / f"{prefix}_sanction_ids.csv", ["list_id", "number", "evidence"], [list(row) for row in numbers])
    return [f"{prefix}_designations_entity={sum(r['kind'] == 'entity' for r in records)}",
            f"{prefix}_designations_individual={sum(r['kind'] == 'individual' for r in records)}",
            f"{prefix}_name_rows={len(names)}",
            f"{prefix}_alias_rows={sum(row[4].endswith('ALIAS') for row in names)}",
            f"{prefix}_individuals_with_birth_year={len({row[0] for row in births})}",
            f"{prefix}_individuals_with_birth_month={len({row[0] for row in births if row[2]})}",
            f"{prefix}_entities_with_uk_company_number={len({row[0] for row in numbers})}",
            f"{prefix}_uk_company_numbers={len(numbers)}",
            f"{prefix}_entities_with_address_outside_uk_only={sum(r['kind'] == 'entity' and bool(r['countries']) and 'GB' not in r['countries'] for r in records)}",
            f"{prefix}_entries_citing_un_reference={sum(bool(r['un_id']) for r in records)}"]


def main():
    fetch(EU_XML, EU_URL)
    fetch(UN_XML, UN_URL)
    WORK.mkdir(parents=True, exist_ok=True)
    eu_generated, eu = eu_records()
    un_generated, un = un_records()
    lines = [f"eu_source={EU_URL}", f"eu_generation_date={eu_generated}", f"eu_sha256={sha256(EU_XML)}",
             f"un_source={UN_URL}", f"un_date_generated={un_generated}", f"un_sha256={sha256(UN_XML)}"]
    lines += emit("eu", eu) + emit("un", un)
    COUNTS_PATH.parent.mkdir(exist_ok=True)
    COUNTS_PATH.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
