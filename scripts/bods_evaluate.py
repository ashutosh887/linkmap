import csv
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "results/bods_evaluation.txt"
INDEX = "https://bods-data.openownership.org/"
BUCKET = "https://oo-bodsdata.s3.amazonaws.com/data/"
DATASETTE = "https://bods-data-datasette.openownership.org/uk_version_0_4.json"
REGISTRY = ROOT / "data/work/company_names.csv"
PSC_PARTS = ROOT / "data/work"


def fetch(url, method="GET"):
    request = urllib.request.Request(url, method=method, headers={"User-Agent": "linkmap"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.headers, response.read() if method == "GET" else b""


def sql(statement):
    _, body = fetch(DATASETTE + "?" + urllib.parse.urlencode({"sql": statement}))
    return json.loads(body)["rows"]


def main():
    _, page = fetch(INDEX)
    html = page.decode("utf-8")
    sources = sorted(set(re.findall(r'href="/source/([^/"]+)/"', html)))
    lines = ["Open Ownership BODS bulk data: what it would add to LinkMap",
             f"index: {INDEX}",
             f"sources published: {len(sources)}: {', '.join(sources)}",
             "licence on the index page for every source: " + ("CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/)" if "publicdomain/zero/1.0" in html else "not stated")]
    for source in sources:
        for fmt in ("csv.zip", "parquet.zip", "sqlite.zip"):
            headers, _ = fetch(f"{BUCKET}{source}/{fmt}", "HEAD")
            lines.append(f"    {source}/{fmt}: {int(headers['Content-Length']):,} bytes, last modified {headers['Last-Modified']}")
    _, body = fetch(DATASETTE)
    counts = {table["name"].split("_")[0]: table["count"] for table in json.loads(body)["tables"] if table["name"].endswith("_statement")}
    lines.append(f"uk_version_0_4 statements: entity {counts['entity']:,}, person {counts['person']:,}, relationship {counts['relationship']:,}")
    schemes = sql("select scheme, count(*) as n from entity_recordDetails_identifiers group by scheme order by n desc limit 6")
    lines.append("uk_version_0_4 entity identifiers by scheme, top 6: " + ", ".join(f"{s or '(none)'} {n:,}" for s, n in schemes))
    oe_bods = sql("select count(distinct _link_entity_statement) from entity_recordDetails_identifiers where id like 'OE%'")[0][0]
    lines.append(f"uk_version_0_4 entity statements with a Register of Overseas Entities number (OE...): {oe_bods:,}")
    with REGISTRY.open(newline="") as handle:
        oe_registry = sum(1 for row in csv.DictReader(handle) if row["number"].startswith("OE"))
    oe_psc = set()
    for part in sorted(PSC_PARTS.glob("psc_*.tsv")):
        if part.stem.split("_")[1].isdigit():
            with part.open(newline="") as handle:
                oe_psc |= {row["company_number"] for row in csv.DictReader(handle, delimiter="\t") if row["company_number"].startswith("OE")}
    lines += [f"OE numbers in Companies House BasicCompanyData 2026-12-01 (data/work/company_names.csv): {oe_registry:,}",
              f"OE numbers with a beneficial-owner row in LinkMap's PSC extract (data/work/psc_*.tsv): {len(oe_psc):,}",
              "",
              "Reading:",
              "- Open Ownership's bulk site publishes two BODS sources, GLEIF and the UK PSC register with the Register of Overseas Entities. No other national register is on it.",
              "- LinkMap already reads both at source, and fresher: the PSC snapshot of 2026-12-01 and the GLEIF Golden Copy of 2026-12-02. The BODS copies are dated 2025-03-11.",
              "- The one register the BODS UK source carries that LinkMap's PSC snapshot barely does is the Register of Overseas Entities. Its BODS copy is 21 months old.",
              "- Decision: no BODS import. A national register outside the UK needs a source that is not on this site."]
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
