import argparse
import csv
import gzip
import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "contracts"
WORK = ROOT / "data" / "work" / "contracts"
NOTICE_URL = {"cf": "https://www.contractsfinder.service.gov.uk/Notice/{}", "fts": "https://www.find-tender.service.gov.uk/Notice/{}"}
PROCUREMENT_URL = "https://www.find-tender.service.gov.uk/Procurement/{}"
COH_SCHEMES = {"GB-COH"}
KEPT_STATUSES = {"active"}
FIELDS = ["source", "via", "ocid", "award_id", "release_id", "release_date", "award_date", "notice_url", "buyer_id", "buyer", "title",
          "amount", "currency", "value_from", "suppliers_on_award", "supplier_party_id", "supplier_name", "scheme", "raw_number", "number"]


def utc(text):
    try:
        moment = datetime.fromisoformat(str(text).replace("Z", "+00:00"))
    except ValueError:
        return ""
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc).isoformat()


def normalise_number(raw):
    value = re.sub(r"[\s.\-/]", "", str(raw or "")).upper()
    if value.startswith("GBCOH"):
        value = value[5:]
    if not value:
        return ""
    if value.isdigit():
        value = value.lstrip("0")
        if not value:
            return ""
        return value.zfill(8) if len(value) <= 8 else ""
    match = re.match(r"^([A-Z]{1,2})([0-9]+)$", value)
    if not match:
        return ""
    prefix, digits = match.groups()
    if len(prefix) + len(digits) > 8:
        return ""
    return prefix + digits.zfill(8 - len(prefix))


def company_number(party):
    candidates = []
    identifier = party.get("identifier") or {}
    if identifier.get("scheme") in COH_SCHEMES:
        candidates.append(("identifier", identifier.get("id")))
    for extra in party.get("additionalIdentifiers") or []:
        if extra.get("scheme") in COH_SCHEMES:
            candidates.append(("additionalIdentifiers", extra.get("id")))
    party_id = str(party.get("id") or "")
    if party_id.startswith("GB-COH-"):
        candidates.append(("party id", party_id[len("GB-COH-"):]))
    for where, raw in candidates:
        number = normalise_number(raw)
        if number:
            return where, str(raw), number
    return (candidates[0][0], str(candidates[0][1]), "") if candidates else ("", "", "")


def notice_url(source, release, award):
    for document in award.get("documents") or []:
        if document.get("documentType") == "awardNotice" and document.get("url"):
            return document["url"]
    for contract in release.get("contracts") or []:
        if contract.get("awardID") == award.get("id"):
            for document in contract.get("documents") or []:
                if "/Notice/" in str(document.get("url") or ""):
                    return document["url"]
    if source == "fts":
        match = re.match(r"^(\d{6}-\d{4})", str(award.get("id") or "")) or re.match(r"^(\d{6}-\d{4})", str(release.get("id") or ""))
        return NOTICE_URL["fts"].format(match.group(1)) if match else PROCUREMENT_URL.format(release["ocid"])
    return NOTICE_URL["cf"].format(release["ocid"].split("ocds-b5fd17-", 1)[-1])


def award_value(release, award):
    value = award.get("value") or {}
    if value.get("amount") is not None:
        return value.get("amount"), value.get("currency") or "", "award"
    contracts = [c for c in release.get("contracts") or [] if c.get("awardID") == award.get("id") and (c.get("value") or {}).get("amount") is not None]
    if contracts:
        currencies = {c["value"].get("currency") or "" for c in contracts}
        return sum(c["value"]["amount"] for c in contracts), "/".join(sorted(currencies)), "contracts"
    return None, "", "none"


def award_date(release, award):
    signed = [c.get("dateSigned") for c in release.get("contracts") or [] if c.get("awardID") == award.get("id") and c.get("dateSigned")]
    return award.get("date") or award.get("datePublished") or (min(signed) if signed else "") or release.get("date") or ""


def releases(source):
    for path in sorted((RAW / "bulk").glob(f"{source}_*.jsonl.gz")):
        with gzip.open(path, "rt") as handle:
            for line in handle:
                yield "bulk", json.loads(line)
    for path in sorted((RAW / source).glob("*/*.json.gz")):
        with gzip.open(path, "rt") as handle:
            package = json.load(handle)
        for release in package.get("releases") or []:
            yield "api", release


def extract(source, stats):
    latest = {}
    for via, release in releases(source):
        stats[f"{source} {via} releases read"] += 1
        parties = {}
        for party in release.get("parties") or []:
            parties.setdefault(party.get("id"), party)
        for award in release.get("awards") or []:
            status = award.get("status") or "active"
            if status not in KEPT_STATUSES:
                stats[f"{source} awards skipped, status {status}"] += 1
                continue
            key = (release["ocid"], award.get("id"))
            moment = utc(release.get("date"))
            if key in latest and latest[key][0] >= moment:
                continue
            amount, currency, value_from = award_value(release, award)
            suppliers = {s.get("id"): s for s in award.get("suppliers") or []}
            rows = []
            for supplier_id, supplier in suppliers.items():
                party = parties.get(supplier_id) or {"id": supplier_id, "name": supplier.get("name")}
                scheme = (party.get("identifier") or {}).get("scheme") or ""
                where, raw, number = company_number(party)
                rows.append({"source": source, "via": via, "ocid": release["ocid"], "award_id": award.get("id"), "release_id": release.get("id"),
                             "release_date": release.get("date", ""), "award_date": award_date(release, award),
                             "notice_url": notice_url(source, release, award), "buyer_id": (release.get("buyer") or {}).get("id") or "",
                             "buyer": (release.get("buyer") or {}).get("name") or "",
                             "title": award.get("title") or (release.get("tender") or {}).get("title") or "",
                             "amount": "" if amount is None else amount, "currency": currency, "value_from": value_from,
                             "suppliers_on_award": len(suppliers), "supplier_party_id": supplier_id or "",
                             "supplier_name": supplier.get("name") or party.get("name") or "", "scheme": scheme if not where else f"{scheme}|{where}",
                             "raw_number": raw, "number": number})
            latest[key] = (moment, rows)
    return [row for _, rows in latest.values() for row in rows]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=WORK / "award_suppliers.csv")
    args = parser.parse_args()
    stats = Counter()
    rows = []
    for source in ("cf", "fts"):
        rows += extract(source, stats)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    for key, value in sorted(stats.items()):
        print(f"{key}: {value}")
    print(f"award-supplier rows: {len(rows)} -> {args.out}")


if __name__ == "__main__":
    main()
