import csv
import json
import re
import sys
import zipfile
from pathlib import Path

BAND = re.compile(r"^(ownership-of-shares|voting-rights)-(\d+)-to-(\d+)-percent$")
KINDS = {
    "individual-person-with-significant-control": "I",
    "corporate-entity-person-with-significant-control": "C",
    "legal-person-person-with-significant-control": "L",
}
COLUMNS = [
    "company_number", "kind", "name", "birth_year", "birth_month", "registration_number",
    "shares_lo", "shares_hi", "voting_lo", "voting_hi", "appoints", "influence", "notified_on",
]
CEASED_COLUMNS = COLUMNS + ["ceased_on"]


def bands(natures):
    found = {"ownership-of-shares": ("", ""), "voting-rights": ("", "")}
    for nature in natures:
        match = BAND.match(nature)
        if match:
            found[match.group(1)] = (match.group(2), match.group(3))
    appoints = any(n.startswith("right-to-appoint-and-remove") for n in natures)
    influence = any(n.startswith("significant-influence-or-control") for n in natures)
    return found["ownership-of-shares"], found["voting-rights"], int(appoints), int(influence)


SUPER_SECURE_KINDS = {"super-secure-person-with-significant-control", "super-secure-beneficial-owner"}
STATEMENT_KIND = "persons-with-significant-control-statement"


def statement_row(record):
    data = record["data"]
    kind = data.get("kind")
    number = record["company_number"]
    if kind == STATEMENT_KIND:
        state = "ceased" if data.get("ceased_on") else "current"
        return ["statement", number, data.get("statement", ""), state, data.get("notified_on", ""), data.get("ceased_on", "")]
    if kind in SUPER_SECURE_KINDS:
        return [kind, number, "", "ceased" if data.get("ceased") else "current", "", ""]
    if kind == "exemptions":
        return ["exemptions", number, json.dumps(data.get("exemptions", {})), "current", "", ""]
    return None


def extract_statements(zip_path, out_path):
    kept = 0
    with zipfile.ZipFile(zip_path) as archive, open(out_path, "w", newline="") as sink:
        writer = csv.writer(sink)
        for member in archive.namelist():
            with archive.open(member) as handle:
                for line in handle:
                    row = statement_row(json.loads(line))
                    if row:
                        writer.writerow(row)
                        kept += 1
    return kept


def record_row(record, kind, data):
    shares, voting, appoints, influence = bands(data.get("natures_of_control", []))
    birth = data.get("date_of_birth") or {}
    registration = (data.get("identification") or {}).get("registration_number", "")
    return [
        record["company_number"], kind, data.get("name", "").replace("\t", " "),
        birth.get("year", ""), birth.get("month", ""), registration,
        shares[0], shares[1], voting[0], voting[1], appoints, influence,
        data.get("notified_on", ""),
    ]


def extract(zip_path, out_path, ceased_path=None):
    kept = 0
    ceased = 0
    with zipfile.ZipFile(zip_path) as archive, open(out_path, "w", newline="") as sink:
        writer = csv.writer(sink, delimiter="\t", quoting=csv.QUOTE_MINIMAL)
        writer.writerow(COLUMNS)
        ceased_sink = open(ceased_path, "w", newline="") if ceased_path else None
        ceased_writer = None
        if ceased_sink:
            ceased_writer = csv.writer(ceased_sink, delimiter="\t", quoting=csv.QUOTE_MINIMAL)
            ceased_writer.writerow(CEASED_COLUMNS)
        try:
            for member in archive.namelist():
                with archive.open(member) as handle:
                    for line in handle:
                        record = json.loads(line)
                        data = record["data"]
                        kind = KINDS.get(data.get("kind"))
                        if kind is None:
                            continue
                        if "ceased_on" in data:
                            if ceased_writer:
                                ceased_writer.writerow(record_row(record, kind, data) + [data["ceased_on"]])
                                ceased += 1
                            continue
                        writer.writerow(record_row(record, kind, data))
                        kept += 1
        finally:
            if ceased_sink:
                ceased_sink.close()
    return kept, ceased


if __name__ == "__main__":
    ceased_target = Path(sys.argv[4]) if len(sys.argv) > 4 else None
    active_count, ceased_count = extract(Path(sys.argv[1]), Path(sys.argv[2]), ceased_target)
    print(active_count)
    if len(sys.argv) > 3:
        print(extract_statements(Path(sys.argv[1]), Path(sys.argv[3])))
    if ceased_target:
        print(ceased_count)
