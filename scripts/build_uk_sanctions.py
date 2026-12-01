import csv
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise, pad_number

ROOT = Path(__file__).resolve().parent.parent
XML_PATH = ROOT / "data/raw/uk_sanctions/UK-Sanctions-List.xml"
OUT_PATH = ROOT / "data/work/uk_sanctions.csv"
IDS_PATH = ROOT / "data/work/uk_sanction_ids.csv"
DESIGNATIONS_PATH = ROOT / "data/work/uk_designations.csv"
COUNTS_PATH = ROOT / "results/uk_sanctions_counts.txt"
NUMBER_TOKEN = re.compile(r"(?<![A-Za-z0-9])(?:[A-Za-z]{2}\d{6}|\d{6,8})(?![A-Za-z0-9])")
UK_WORDING = re.compile(r"\b(?:uk|u\.k\.|united kingdom|companies house|company house|company no|company number)\b", re.I)
NOT_COMPANY_NUMBER = re.compile(r"\bIMO\b")
REGISTERED_NUMBER = re.compile(r"Registered company number:\s*([A-Za-z0-9]+)", re.I)
NAME_PARTS = ("Name1", "Name2", "Name3", "Name4", "Name5", "Name6")
KINDS = {"Entity": "entity", "Individual": "individual"}


def name_type_is_primary(name_type):
    lowered = (name_type or "").strip().lower()
    return lowered.startswith("primary name") and "variation" not in lowered


def designation_names(designation):
    names = []
    for name in designation.find("Names") or []:
        text = " ".join(part for part in ((name.findtext(tag) or "").strip() for tag in NAME_PARTS) if part)
        if text:
            names.append((text, name_type_is_primary(name.findtext("NameType"))))
    return names


def has_uk_address(designation):
    return any((address.findtext("AddressCountry") or "").strip().lower() == "united kingdom"
               for address in designation.iter("Address"))


def registration_numbers(designation):
    found = []
    uk_address = has_uk_address(designation)
    for node in designation.iter("BusinessRegistrationNumber"):
        text = (node.text or "").strip()
        if NOT_COMPANY_NUMBER.search(text) or not (uk_address or UK_WORDING.search(text)):
            continue
        for token in NUMBER_TOKEN.findall(text):
            found.append((pad_number(token), "BusinessRegistrationNumber: " + " ".join(text.split())))
    other = designation.findtext("OtherInformation") or ""
    for match in REGISTERED_NUMBER.finditer(other):
        found.append((pad_number(match.group(1)), "OtherInformation: " + " ".join(match.group(0).split())))
    unique = {}
    for number, evidence in found:
        unique.setdefault(number, evidence)
    return sorted(unique.items())


def main():
    root = ET.parse(XML_PATH).getroot()
    generated = root.findtext("DateGenerated")
    designations = []
    name_rows = []
    id_rows = []
    skipped = defaultdict(int)
    for designation in root.findall("Designation"):
        unique_id = designation.findtext("UniqueID").strip()
        kind = KINDS.get((designation.findtext("IndividualEntityShip") or "").strip())
        if kind is None:
            skipped["ship"] += 1
            continue
        names = designation_names(designation)
        primary = next((text for text, is_primary in names if is_primary), names[0][0] if names else "")
        regime = (designation.findtext("RegimeName") or "").strip()
        source = (designation.findtext("DesignationSource") or "").strip()
        imposed = (designation.findtext("SanctionsImposed") or "").strip()
        designations.append([unique_id, primary, kind, regime, source, imposed])
        for text, is_primary in names:
            normalised = normalise(text, "entity")
            if normalised:
                name_rows.append([unique_id, text, normalised, kind, "UK_PRIMARY" if is_primary else "UK_ALIAS"])
        if kind == "entity":
            id_rows += [[unique_id, number, evidence] for number, evidence in registration_numbers(designation)]
    designations.sort()
    name_rows.sort()
    id_rows.sort()
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    COUNTS_PATH.parent.mkdir(exist_ok=True)
    for path, header, body in (
        (OUT_PATH, ["uk_id", "name", "normalised_name", "type", "source"], name_rows),
        (IDS_PATH, ["uk_id", "number", "evidence"], id_rows),
        (DESIGNATIONS_PATH, ["uk_id", "name", "type", "regime", "designation_source", "sanctions_imposed"], designations),
    ):
        with path.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle)
            writer.writerow(header)
            writer.writerows(body)
    lines = [f"uk_list_date_generated={generated}",
             f"designations_entity={sum(row[2] == 'entity' for row in designations)}",
             f"designations_individual={sum(row[2] == 'individual' for row in designations)}",
             f"designations_ship_skipped={skipped['ship']}",
             f"name_rows={len(name_rows)}",
             f"entities_with_uk_number={len({row[0] for row in id_rows})}",
             f"uk_numbers={len(id_rows)}"]
    COUNTS_PATH.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
