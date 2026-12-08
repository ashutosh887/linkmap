import argparse
import html
import re
import time
import urllib.request
import csv
import hashlib
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import four_regimes
from forecast_lists import fetch_lists, named_in
from global_memo import GRAPH_STORE, RELATE, query_text

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
REGISTERS = [("UK", "linkmap.rl"), ("Latvia", "linkmap-lv.rl"), ("Estonia", "linkmap-ee.rl"), ("Slovakia", "linkmap-sk.rl")]
REGIMES = ["ofac", "uk", "eu", "un"]
POSITIVE = {"blocked", "owned or controlled"}
STRICT = "company-and-dob-matched-person-blockers"
LISTED_ENTITIES = """MATCH (x:Entity)-[l:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->() WHERE l.strong RETURN DISTINCT x.lei AS lei"""


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def relate_rows(database, statement):
    completed = subprocess.run([RELATE, "--database", str(database), "--read-only", "--mode", "envelope", "-c", statement],
                               capture_output=True, text=True, check=True)
    return json.loads(completed.stdout.splitlines()[0])["rows"]


def register_rows():
    found = []
    for register, store in REGISTERS:
        rows = four_regimes.all_rows(ROOT / store, STRICT)
        _, combined = four_regimes.summary(rows, STRICT)
        for number, views in combined:
            regimes = [p.upper() for p in REGIMES
                       if views[p] and views[p]["verdict"] in POSITIVE and not four_regimes.directly(p, views[p])]
            if regimes:
                name = next((v["name"] for v in views.values() if v and v.get("name")), "") or ""
                if not name and register == "UK":
                    name = companies_house_name(number)
                found.append({"register": register, "id": number, "name": name, "country": "",
                              "regimes": ",".join(regimes), "basis": f"ownership chain, {STRICT}", "store": store})
    return found


def companies_house_name(number):
    url = f"https://find-and-update.company-information.service.gov.uk/company/{number}"
    request = urllib.request.Request(url, headers={"User-Agent": "linkmap-forecast"})
    with urllib.request.urlopen(request, timeout=60) as response:
        page = response.read().decode("utf-8", "replace")
    time.sleep(1)
    found = re.search(r'<h1 class="heading-xlarge"[^>]*>\s*(.*?)\s*</h1>', page, re.S)
    return html.unescape(found.group(1)).strip() if found else ""


def lei_rows():
    listed = {row["lei"] for row in relate_rows(GRAPH_STORE, LISTED_ENTITIES)}
    by_lei = {}
    for row in relate_rows(GRAPH_STORE, query_text("global_listed_parent_counts")):
        if row["lei"] in listed:
            continue
        entry = by_lei.setdefault(row["lei"], {"register": "LEI", "id": row["lei"], "name": row["name"], "country": row["country"] or "",
                                               "regimes": set(), "parents": set(), "store": GRAPH_STORE.name})
        entry["regimes"].update(row["regimes"])
        entry["parents"].add(row["listed_parent"])
    rows = []
    for entry in by_lei.values():
        entry["regimes"] = ",".join(sorted(entry["regimes"]))
        entry["basis"] = "declared GLEIF parent on a list, control indicated, percentage unknown: " + " ".join(sorted(entry.pop("parents")))
        rows.append(entry)
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=ROOT / "forecast" / datetime.now(timezone.utc).strftime("%Y-%m-%d"))
    args = parser.parse_args()
    lists = fetch_lists()
    candidates = register_rows() + lei_rows()
    kept, already = [], []
    for row in candidates:
        hits = named_in(row, lists)
        (already if hits else kept).append((row, hits))
    args.out.mkdir(parents=True, exist_ok=True)
    columns = ["register", "id", "name", "country", "regimes", "basis"]
    forecast_path = args.out / "forecast.tsv"
    clean = lambda value: " ".join(str(value).split())
    lines = ["\t".join(columns)] + ["\t".join(clean(row[c]) for c in columns)
                                     for row, _ in sorted(kept, key=lambda item: (item[0]["register"], item[0]["id"]))]
    forecast_path.write_text("\n".join(lines) + "\n")
    baseline = {name: sorted(entries) for name, entries in lists["ids"].items()}
    (args.out / "list_baseline.json").write_text(json.dumps(baseline, indent=0) + "\n")
    stores = sorted({row["store"] for row in candidates})
    manifest = {
        "claim": ("Each company in forecast.tsv is blocked, or owned or controlled, under the named regimes through its ownership, "
                  "and no OFAC, UK or EU list names it on the date below. Forecast: lists will go on to name some of them. "
                  "scripts/forecast_score.py scores it: a hit is a company here that a list names after this date."),
        "frozen_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
        "lists": lists["meta"],
        "forecast_tsv_sha256": sha256(forecast_path),
        "list_baseline_sha256": sha256(args.out / "list_baseline.json"),
        "stores": {store: sha256(ROOT / store) for store in stores},
                "counts": {"forecast": len(kept), "excluded_already_named": len(already),
                   "by_register": {r: sum(1 for row, _ in kept if row["register"] == r) for r in ["UK", "Latvia", "Estonia", "Slovakia", "LEI"]}},
        "excluded_already_named": [{"register": row["register"], "id": row["id"], "name": row["name"], "named_by": hits} for row, hits in already],
    }
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    print(json.dumps(manifest["counts"], indent=2))


if __name__ == "__main__":
    main()
