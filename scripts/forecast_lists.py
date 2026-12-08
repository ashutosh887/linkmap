import csv
import hashlib
import io
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise, uk_numbers_in_remarks

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "data" / "work" / "forecast_lists"
SOURCES = {
    "ofac_sdn": "https://sanctionslistservice.ofac.treas.gov/api/publicationpreview/exports/sdn.csv",
    "ofac_alt": "https://sanctionslistservice.ofac.treas.gov/api/publicationpreview/exports/alt.csv",
    "uk": "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml",
    "eu": "https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw",
}
EU_NS = "{http://eu.europa.ec/fpi/fsd/export}"
LEI_IN_REMARKS = re.compile(r"Legal Entity Number ([A-Z0-9]{20})")


def download(name, url, day):
    path = CACHE / day / name
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(url, headers={"User-Agent": "linkmap-forecast"})
        with urllib.request.urlopen(request, timeout=300) as response:
            path.write_bytes(response.read())
    return path


def entity_key(name):
    key = normalise(name, "entity")
    return key if len(key.split()) >= 2 else ""


def fetch_lists(day=None):
    day = day or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    paths = {name: download(name, url, day) for name, url in SOURCES.items()}
    ids = defaultdict(set)
    names = defaultdict(set)
    numbers = defaultdict(set)
    leis = defaultdict(set)
    meta = {}

    sdn_text = paths["ofac_sdn"].read_text("utf-8", "replace")
    for row in csv.reader(io.StringIO(sdn_text)):
        if len(row) < 12 or not row[0].strip().isdigit():
            continue
        ent, kind, remarks = row[0].strip(), row[2].strip(), row[11]
        ids["ofac"].add(ent)
        if kind in ("-0-", ""):
            if entity_key(row[1]):
                names[entity_key(row[1])].add(f"ofac:{ent}")
            for number, _label in uk_numbers_in_remarks(remarks):
                numbers[number].add(f"ofac:{ent}")
            for lei in LEI_IN_REMARKS.findall(remarks):
                leis[lei].add(f"ofac:{ent}")
    entity_ids = {i.split(":")[1] for v in names.values() for i in v}
    for row in csv.reader(io.StringIO(paths["ofac_alt"].read_text("utf-8", "replace"))):
        if len(row) >= 4 and row[0].strip() in entity_ids and entity_key(row[3]):
            names[entity_key(row[3])].add(f"ofac:{row[0].strip()}")

    uk_root = ET.parse(paths["uk"]).getroot()
    uk_generated = (uk_root.findtext("DateGenerated") or "").strip()
    for designation in uk_root.iter("Designation"):
        unique = (designation.findtext("UniqueID") or "").strip()
        ids["uk"].add(unique)
        if (designation.findtext("IndividualEntityShip") or "").strip().lower() != "entity":
            continue
        for name in designation.find("Names") or []:
            text = " ".join(p for p in ((name.findtext(f"Name{i}") or "").strip() for i in range(1, 7)) if p)
            if entity_key(text):
                names[entity_key(text)].add(f"uk:{unique}")
        for details in designation.iter("BusinessRegistrationNumber"):
            value = (details.text or "").strip().upper().replace(" ", "")
            if value:
                numbers[value.zfill(8) if value.isdigit() else value].add(f"uk:{unique}")

    eu_root = ET.parse(paths["eu"]).getroot()
    for entry in eu_root.findall(f"{EU_NS}sanctionEntity"):
        list_id = entry.get("euReferenceNumber") or f"EU-LOGICAL-{entry.get('logicalId')}"
        ids["eu"].add(list_id)
        subject = entry.find(f"{EU_NS}subjectType")
        if subject is None or subject.get("code") != "enterprise":
            continue
        for alias in entry.findall(f"{EU_NS}nameAlias"):
            key = entity_key(" ".join((alias.get("wholeName") or "").split()))
            if key:
                names[key].add(f"eu:{list_id}")
        for ident in entry.findall(f"{EU_NS}identification"):
            value = (ident.get("number") or "").strip().upper().replace(" ", "")
            if ident.get("identificationTypeCode") == "regnumber" and value:
                numbers[value.zfill(8) if value.isdigit() else value].add(f"eu:{list_id}")

    for name, path in paths.items():
        meta[name] = {"url": SOURCES[name], "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "downloaded": day}
    meta["uk"]["date_generated"] = uk_generated
    meta["eu"]["generation_date"] = eu_root.get("generationDate")
    meta["entries"] = {k: len(v) for k, v in ids.items()}
    return {"ids": ids, "names": names, "numbers": numbers, "leis": leis, "meta": meta}


def named_in(row, lists, only=None):
    found = set()
    key = entity_key(row["name"])
    if key:
        found |= lists["names"].get(key, set())
    if row["register"] == "UK":
        found |= lists["numbers"].get(row["id"], set())
    if row["register"] == "LEI":
        found |= lists["leis"].get(row["id"], set())
    if only is not None:
        found = {hit for hit in found if hit in only}
    return sorted(found)
