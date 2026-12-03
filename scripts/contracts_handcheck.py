import argparse
import csv
import html
import re
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
COMPANY_PAGE = "https://find-and-update.company-information.service.gov.uk/company/{}"
OWNERS_PAGE = "https://find-and-update.company-information.service.gov.uk/company/{}/persons-with-significant-control"
USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def page_text(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "en-GB"})
    with urllib.request.urlopen(request, timeout=60) as response:
        raw = response.read().decode("utf-8", "replace")
    raw = re.sub(r"<script.*?</script>|<style.*?</style>", " ", raw, flags=re.S)
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", raw)).split())


def around(text, needle, width=160):
    index = text.lower().find(needle.lower())
    return text[max(0, index - 40): index + width] if index >= 0 else f"[{needle!r} not on page]"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--rows", type=Path, default=RESULTS / "contracts_incomplete.txt")
    parser.add_argument("--numbers", nargs="+", required=True)
    parser.add_argument("--parents", nargs="*", default=[])
    parser.add_argument("--out", type=Path, default=RESULTS / "contracts_handcheck.txt")
    args = parser.parse_args()
    with args.rows.open() as handle:
        rows = list(csv.DictReader((line for line in handle if not line.startswith("#")), delimiter="\t"))
    lines = [f"command: python3 scripts/contracts_handcheck.py --numbers {' '.join(args.numbers)}" + (f" --parents {' '.join(args.parents)}" if args.parents else ""),
             "for each supplier number: its row in the rows file, the text of its newest notice page around the award, "
             "and the Companies House overview and PSC pages around the company status and the first person with significant control"]
    for number in args.numbers:
        picked = [r for r in rows if r["supplier_number"] == number]
        if not picked:
            lines.append(f"{number}: no row in {args.rows.name}")
            continue
        row = picked[0]
        url = row.get("latest_notice_url") or row.get("notice_url")
        owner = row.get("external_owner") or row.get("blockers", "")
        lines.append(f"== {number} {row['store_name']} | {url} | owner in the store: {owner} ({row.get('owner_place', '')}) | chain: {row.get('chain', '')}")
        try:
            notice = page_text(url)
            lines.append(f"  notice: {around(notice, 'Awarded to', 300) if 'awarded to' in notice.lower() else around(notice, row['store_name'].split()[0], 300)}")
            lines.append(f"  notice: number on the page: {around(notice, number.lstrip('0') or number, 80)}")
        except Exception as error:
            lines.append(f"  notice: fetch failed: {error}")
        time.sleep(1.5)
        try:
            company = page_text(COMPANY_PAGE.format(number))
            lines.append(f"  companies house: {around(company, 'Company status', 220)}")
            time.sleep(1.5)
            owners = page_text(OWNERS_PAGE.format(number))
            lines.append(f"  psc: {around(owners, 'active person', 700)}")
        except Exception as error:
            lines.append(f"  companies house: fetch failed: {error}")
        time.sleep(1.5)
    for number in args.parents:
        try:
            owners = page_text(OWNERS_PAGE.format(number))
            lines.append(f"== parent {number} psc: {around(owners, 'active person', 700)}")
        except Exception as error:
            lines.append(f"== parent {number}: fetch failed: {error}")
        time.sleep(1.5)
    args.out.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
