import argparse
import csv
import html
import re
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common_name_guard import relate, replace_with_compact

ROOT = Path(__file__).resolve().parent.parent
VERDICTS = ROOT / "results" / "four_regime_verdicts.tsv"
CACHE = ROOT / "data" / "work" / "ch_pages"
OUTPUT = ROOT / "results" / "register_status.txt"
PAGE = "https://find-and-update.company-information.service.gov.uk/company/{}"
PAUSE_SECONDS = 1.2
RETRIES = 3
RULE = ("register rule: a company with a verdict that is not in the Companies House register file the store was built from "
        "(BasicCompanyDataAsOneFile, live companies only) gets on_register = false and its name and status from its Companies House page; "
        "every count that says 'on the register' leaves it out")


def page_text(number, fetched):
    cached = CACHE / f"{number}.html"
    if not cached.exists():
        request = urllib.request.Request(PAGE.format(number), headers={"User-Agent": "Mozilla/5.0 (LinkMap register check)"})
        for attempt in range(RETRIES):
            try:
                body = urllib.request.urlopen(request, timeout=30).read().decode("utf-8", "replace")
                cached.write_text(body)
                fetched.append(number)
                break
            except urllib.error.HTTPError:
                return None
            except (ConnectionError, TimeoutError, urllib.error.URLError):
                time.sleep(PAUSE_SECONDS * 5 * (attempt + 1))
        else:
            return None
        time.sleep(PAUSE_SECONDS)
    text = re.sub(r"<[^>]+>", " ", cached.read_text())
    return re.sub(r"\s+", " ", html.unescape(text))


def parse(text):
    name = re.search(r"^\s*(.+?) overview - Find and update company information", text)
    status = re.search(r"Company status (.+?) (?:Dissolved on (\d{1,2} \w+ \d{4}) )?Company type", text)
    if not name or not status:
        return None
    dissolved = datetime.strptime(status[2], "%d %B %Y").date().isoformat() if status[2] else None
    label = f"{status[1]} on {status[2]}" if status[2] else status[1]
    return {"name": name[1].strip(), "status": label, "dissolved_on": dissolved}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    with open(VERDICTS, newline="") as handle:
        verdicts = {row["number"]: row for row in csv.DictReader(handle, delimiter="\t")}
    stored = relate(args.database, "MATCH (c:Company) WHERE c.number IN $numbers "
                                   "RETURN c.number AS number, c.status AS status", {"numbers": sorted(verdicts)})
    off_register = sorted(row["number"] for row in stored if not row["status"] or row["status"].endswith("(Companies House page)"))
    fetched, pages, unread = [], {}, []
    for number in off_register:
        text = page_text(number, fetched)
        found = parse(text) if text else None
        if found:
            pages[number] = found
        else:
            unread.append(number)
    rows = [{"number": n, "name": p["name"], "status": f"{p['status']} (Companies House page)", "dissolved_on": p["dissolved_on"]}
            for n, p in pages.items()]
    work = Path(tempfile.mkdtemp(dir=ROOT / "data" / "work"))
    copy = work / "register.rl"
    shutil.copyfile(args.database, copy)
    relate(copy, "UNWIND $rows AS row MATCH (c:Company {number: row.number}) "
                 "SET c.name = coalesce(c.name, row.name), c.status = row.status, c.dissolved_on = row.dissolved_on, c.on_register = false",
           {"rows": rows}, write=True)
    marked = relate(copy, "MATCH (c:Company) WHERE c.on_register = false RETURN count(c) AS n")[0]["n"]
    replace_with_compact(copy, args.database, work)
    statuses = Counter(p["status"].split(" on ")[0] for p in pages.values())
    years = Counter(p["dissolved_on"][:4] for p in pages.values() if p["dissolved_on"])
    blocked = [n for n, v in verdicts.items() if v["ofac_verdict"] == "blocked"]
    lines = [f"command: python3 scripts/register_status.py --database {args.database.name}",
             RULE,
             f"source: {PAGE.format('<number>')}, read {datetime.now(timezone.utc):%Y-%m-%d}; pages cached in data/work/ch_pages ({len(fetched)} fetched this run)",
             f"companies with a verdict in results/four_regime_verdicts.tsv: {len(verdicts)}",
             f"of them not in the register file: {len(off_register)}; page read: {len(pages)}; page unreadable: {len(unread)}"
             + (f" ({', '.join(unread)})" if unread else ""),
             f"store companies now on_register = false: {marked}",
             "status on the page: " + ", ".join(f"{k} {v}" for k, v in statuses.most_common()),
             "year dissolved: " + ", ".join(f"{k} {v}" for k, v in sorted(years.items())),
             f"OFAC blocked in results/four_regime_verdicts.tsv: {len(blocked)}; of them off the register: {sum(n in pages for n in blocked)}",
             "",
             "number | name | status on the Companies House page | verdicts"]
    for number in sorted(pages):
        v = verdicts[number]
        held = "; ".join(f"{regime} {v[f'{regime.lower()}_verdict']}" for regime in ("OFAC", "UK", "EU", "UN")
                         if not v[f"{regime.lower()}_verdict"].startswith("not "))
        lines.append(f"{number} | {pages[number]['name']} | {pages[number]['status']} | {held}")
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:9]))


if __name__ == "__main__":
    main()
