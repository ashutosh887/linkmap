import json
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIXTURE = ROOT / "tests" / "ofac_faq401_fixture" / "cases.json"
OUTPUT = ROOT / "results" / "ofac_faq401_text_check.txt"
URL = "https://ofac.treasury.gov/faqs/401"
USER_AGENT = {"User-Agent": "linkmap-faq-check"}


def page_text():
    with urllib.request.urlopen(urllib.request.Request(URL, headers=USER_AGENT), timeout=60) as response:
        html = response.read().decode("utf-8", "replace")
    html = re.sub(r"<[^>]+>", " ", html)
    return re.sub(r"\s+", " ", html.replace("\u2019", "'"))


def examples(text):
    parts = re.split(r"(?=Example \d:)", text)
    found = {}
    for part in parts:
        match = re.match(r"Example (\d):", part)
        if match:
            found[int(match.group(1))] = part
    return found


def stated(example):
    setup = example.split(" This is so because")[0]
    sentences = re.split(r"(?<=\.)\s+", setup)
    setup_sentences = [sentence for sentence in sentences if "percent" in sentence]
    percents = []
    for sentence in setup_sentences:
        copies = 2 if " each own " in sentence else 1
        percents += [int(n) for n in re.findall(r"(\d+) percent", sentence)] * copies
    percents.sort()
    target = re.findall(r"Entity ([A-Z]) is (not )?considered to be blocked", example)[0]
    return percents, target[0], target[1] == ""


def main():
    cases = {case["id"]: case for case in json.loads(FIXTURE.read_text())["cases"]}
    text = page_text()
    found = examples(text)
    lines = [f"source: {URL}", f"fetched: {date.today().isoformat()}", f"examples on the page: {len(found)}"]
    failures = 0
    for number in sorted(found):
        case = cases[f"faq401_ex{number}"]
        percents, target, blocked = stated(found[number])
        fixture_percents = sorted(edge[2] for edge in case["owns"])
        fixture_blocked = case["expected"]["ofac"][target] == "blocked"
        ok = percents == fixture_percents and blocked == fixture_blocked
        failures += not ok
        lines.append(f"example {number}: page stakes {percents}, fixture stakes {fixture_percents}; "
                     f"page says Entity {target} {'blocked' if blocked else 'not blocked'}, fixture says "
                     f"{'blocked' if fixture_blocked else 'not blocked'}: {'match' if ok else 'MISMATCH'}")
    missing = [n for n in range(1, 6) if n not in found]
    failures += len(missing)
    lines.append(f"examples missing from the page: {missing or 'none'}")
    lines.append(f"mismatches: {failures}")
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
