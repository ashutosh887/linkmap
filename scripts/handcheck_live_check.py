import csv
import hashlib
import html
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SET_PATH = ROOT / "evals" / "handcheck_live_set.csv"
SET_HASH = ROOT / "evals" / "handcheck_live_set.sha256"
CACHE = ROOT / "data" / "work" / "live_psc"
REPORT = ROOT / "results" / "handcheck_live.txt"
URL = "https://find-and-update.company-information.service.gov.uk/company/{number}/persons-with-significant-control"
AGENT = "linkmap-handcheck (hackathon research, 1 request per second)"
PAUSE_SECONDS = 1.0
CHAIN_HOP = re.compile(r"(?:^|\]-> )(.+?) \((.*?)\) -\[(\d+)-(\d+)%, notified (\S+)\]->")
BAND_PATTERN = re.compile(r"ownership-of-shares-(\d+)-to-(\d+)-percent")


def fetch(number):
    target = CACHE / f"{number}.html"
    if target.exists():
        return target.read_text(), False
    request = urllib.request.Request(URL.format(number=number), headers={"User-Agent": AGENT})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            body = response.read().decode("utf-8")
    except urllib.error.HTTPError as error:
        body = f"HTTP {error.code}"
    CACHE.mkdir(parents=True, exist_ok=True)
    target.write_text(body)
    time.sleep(PAUSE_SECONDS)
    return body, True


def text_of(fragment):
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", fragment))).strip()


def field(block, name, index):
    found = re.search(rf'id="psc-{name}-{index}"[^>]*>(.*?)</(?:dd|span)>', block, re.S)
    return text_of(found.group(1)) if found else ""


def parse_pscs(page):
    pscs = []
    for found in re.finditer(r'<div class="appointment-(\d+)">(.*?)(?=<div class="appointment-\d+">|</main>|$)', page, re.S):
        index, block = found.group(1), found.group(2)
        tag = field(block, "status-tag", index)
        ceased_on = field(block, "ceased-on", index)
        nature = re.findall(rf'id="psc-noc-{index}-([a-z0-9-]+)"[^>]*>(.*?)</dd>', block, re.S)
        pscs.append({
            "name": field(block, "name", index),
            "status": "Ceased" if tag == "Ceased" or ceased_on else (tag or "Active"),
            "status_shown": tag or "no tag, listed as current",
            "registration_number": field(block, "registration-number", index),
            "notified_on": field(block, "notified-on", index),
            "ceased_on": ceased_on,
            "natures": [(slug, text_of(label)) for slug, label in nature],
        })
    return pscs


def normal(value):
    return re.sub(r"[^a-z0-9]", "", value.lower())


def matches_blocker(psc, blocker_id, blocker_name):
    if normal(psc["registration_number"]) and normal(psc["registration_number"]) == normal(blocker_id):
        return True
    return normal(psc["name"]) == normal(blocker_name)


def live_share_bands(psc):
    bands = []
    for slug, _label in psc["natures"]:
        found = BAND_PATTERN.search(slug)
        if found:
            bands.append((int(found.group(1)), int(found.group(2))))
    return bands


def judge_link(blocker_id, blocker_name, lo, hi, notified, pscs):
    candidates = [psc for psc in pscs if matches_blocker(psc, blocker_id, blocker_name)]
    if not candidates:
        return False, "no PSC entry for this owner on the live page", None
    active = [psc for psc in candidates if psc["status"] == "Active"]
    describe = lambda psc: f"{psc['name']} [{psc['status_shown']}, notified {psc['notified_on']}" + (f", ceased {psc['ceased_on']}" if psc["ceased_on"] else "") + "] " + "; ".join(label for _s, label in psc["natures"])
    if not active:
        return False, "PSC ceased: " + " | ".join(describe(psc) for psc in candidates), candidates
    for psc in active:
        bands = live_share_bands(psc)
        if (lo, hi) in bands:
            return True, f"active, share band {lo}-{hi}% unchanged: " + describe(psc), [psc]
    psc = active[0]
    return False, f"active, but live share band differs from snapshot {lo}-{hi}%: " + describe(psc), [psc]


def still_blocking(candidates):
    for psc in candidates or []:
        if psc["status"] == "Active" and any(low >= 50 for low, _high in live_share_bands(psc)):
            return True
    return False


def parse_chains(chain_text):
    return [[(m.group(1), m.group(2), int(m.group(3)), int(m.group(4)), m.group(5)) for m in CHAIN_HOP.finditer(chain)]
            for chain in chain_text.split(" || ")]


def check_company(row, today):
    number = row["company_number"]
    fetched = []
    page, fresh = fetch(number)
    fetched.append(fresh)
    lines = [f"{number}  {row['company_name'] or '(name not in snapshot)'}  [{row['selection']}]  snapshot OFAC aggregate {row['ofac_lo_pct']}-{row['ofac_hi_pct']}%",
             f"  live page: {URL.format(number=number)}"]
    if page.startswith("HTTP "):
        lines.append(f"  fetch failed: {page}")
        return False, False, lines
    pscs = parse_pscs(page)
    summary = re.search(r"(\d+)\s+(?:active )?persons? with significant control\s*/\s*(\d+)\s+(?:active )?statement", text_of(page))
    lines.append(f"  live PSC register: {len(pscs)} entries parsed" + (f", header says {summary.group(1)} PSC / {summary.group(2)} statements" if summary else ""))
    standing_all, blocking_all = True, True
    for chain in parse_chains(row["chains"]):
        lines.append("  chain: " + " > ".join(f"{name} ({owner_id})" for owner_id, name, *_ in chain) + f" > {number}")
        for hop_index, (owner_id, owner_name, lo, hi, notified) in enumerate(chain):
            owned_number = chain[hop_index + 1][0] if hop_index + 1 < len(chain) else number
            hop_pscs = pscs if owned_number == number else parse_pscs(fetch(owned_number)[0])
            standing, detail, candidates = judge_link(owner_id, owner_name, lo, hi, notified, hop_pscs)
            blocking = still_blocking(candidates)
            lines.append(f"    link {owner_id} -> {owned_number}: snapshot {lo}-{hi}%, notified {notified}")
            lines.append(f"      {'STANDING' if standing else 'NOT STANDING'}: {detail}")
            standing_all &= standing
            blocking_all &= blocking
    lines.append(f"  overall: {'STANDING' if standing_all else 'NOT STANDING'}" + ("" if standing_all else f" (live PSC still active at 50% or more: {'yes' if blocking_all else 'no'})"))
    return standing_all, blocking_all, lines


def main():
    digest = hashlib.sha256(SET_PATH.read_bytes()).hexdigest()
    if digest != SET_HASH.read_text().split()[0]:
        sys.exit("evals/handcheck_live_set.csv does not match its sha256")
    today = date.today().isoformat()
    with open(SET_PATH, newline="") as handle:
        rows = list(csv.DictReader(handle))
    body, standing, blocking = [], 0, 0
    for row in rows:
        ok, still_blocked, lines = check_company(row, today)
        standing += ok
        blocking += still_blocked
        body += lines + [""]
    header = [f"{standing} of {len(rows)} still standing",
              f"check date: {today}",
              f"frozen set: evals/handcheck_live_set.csv sha256 {digest} (seed 887, produced by scripts/handcheck_live_select.py)",
              f"still standing = every link's PSC is Active on the live register and its share band equals the snapshot band",
              f"looser reading, live PSC Active and at 50% or more on every link: {blocking} of {len(rows)}",
              "scope: ownership links and PSC status only; whether each owner is the same entity as its sanctions-list entry is not tested here (of the nine UK owners spot-checked in the store, only Nord Gold Plc matches by registration number; the rest are name matches)",
              f"source: {URL.format(number='<number>')}, fetched once per page at 1 request per second, cached in data/work/live_psc/",
              ""]
    REPORT.write_text("\n".join(header + body))
    print(header[0], "|", header[4])


if __name__ == "__main__":
    main()
