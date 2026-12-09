import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parent
sys.path.insert(0, str(SCRIPTS))
os.environ.setdefault("RELATE_MAX_ROWS", "0")

import ofac50
import schema_counts
import support_set

RESULTS = ROOT / "results"
OUTPUT = RESULTS / "verify.txt"
IDENTITY = json.loads((ROOT / "facts" / "identity.json").read_text())
DEMO = IDENTITY["demo_company"]
LIVE_PAGES = ("", "judges", "results", "llms.txt")
OFF_REGISTER = "MATCH (c:Company) WHERE c.on_register = false RETURN c.number AS number"
DEMO_FACTS = ("MATCH (c:Company {number: $demo})\n"
              "OPTIONAL MATCH (c)-[l]->() WHERE type(l) IN ['LISTED_AS', 'UK_LISTED_AS', 'EU_LISTED_AS']\n"
              "RETURN c.name AS name, c.on_register AS on_register, count(l) AS listings")
HEADLINE_KEYS = {"blocked": "all-blockers confirmed (lo>=50)",
                 "listed": "all-blockers confirmed and directly listed",
                 "no_list": "all-blockers confirmed, blocked but on no list"}


def relate_binary():
    found = os.environ.get("RELATE") or shutil.which("relate")
    fallback = Path.home() / ".local" / "bin" / "relate"
    return found or str(fallback)


RELATE = relate_binary()


class Report:
    def __init__(self):
        self.lines = []
        self.held = 0
        self.total = 0

    def check(self, claim, holds, detail=""):
        self.total += 1
        self.held += bool(holds)
        line = f"{'PASS' if holds else 'FAIL'} {claim}" + (f": {detail}" if detail else "")
        self.lines.append(line)
        print(line, flush=True)

    def note(self, text):
        self.lines.append(text)
        print(text, flush=True)


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def store_batch(database, statements):
    script = "".join(statement.strip().rstrip(";") + ";\n" for _, statement in statements)
    command = [RELATE, "query", "--database", str(database), "--read-only", "--mode", "envelope",
               "--max-rows", "0", "--timeout", "600000", "--param", f"demo={json.dumps(DEMO['number'])}"]
    result = subprocess.run(command, input=script, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"relate exit {result.returncode}: {result.stderr.strip()[-400:]}")
    envelopes = [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]
    if len(envelopes) != len(statements):
        raise RuntimeError(f"relate returned {len(envelopes)} results for {len(statements)} statements")
    return {name: envelope["rows"] for (name, _), envelope in zip(statements, envelopes)}


def check_store_file(report, database):
    info = json.loads((RESULTS / "store_info.json").read_text())
    got = sha256(database)
    report.check("store sha256 equals results/store_info.json", got == info["sha256"], got[:16])
    size = database.stat().st_size
    report.check("store size equals results/store_info.json", size == info["bytes"], f"{size:,} bytes")


def check_schema(report, rows):
    want = json.loads((RESULTS / "schema_counts.json").read_text())
    for kind in ("nodes", "relationships"):
        got = {row["name"]: row["count"] for row in rows[kind]}
        differ = sorted(name for name in set(got) | set(want[kind]) if got.get(name) != want[kind].get(name))
        total = sum(got.values())
        report.check(f"{kind} by label equal results/schema_counts.json", not differ,
                     f"{len(got)} labels, {total:,} {kind}" if not differ else "differ on " + ", ".join(differ))


def check_headline(report, rows):
    off_register = {row["number"] for row in rows["off_register"]}
    lines = ofac50.summarise("all-blockers", rows["screen"], off_register)
    saved = set((RESULTS / "ofac50_counts.txt").read_text().splitlines())
    missing = [line for line in lines if line not in saved]
    report.check("OFAC 50% screen (queries/ofac_50_all.cypher) reproduces every all-blockers line of results/ofac50_counts.txt",
                 not missing, f"{len(lines)} of {len(lines)} lines" if not missing else "differs: " + "; ".join(missing[:3]))
    headline = json.loads((RESULTS / "facts.json").read_text())["headline"]
    values = {key: int(line.rsplit(": ", 1)[1]) for line in lines for key, prefix in HEADLINE_KEYS.items() if line.startswith(prefix + ":")}
    for key in HEADLINE_KEYS:
        report.check(f"headline {key} recomputed equals results/facts.json", values.get(key) == headline[key],
                     f"{values.get(key)} recomputed, {headline[key]} in facts.json")
    return values


def check_demo(report, rows):
    number = DEMO["number"]
    verdict = next((row for row in rows["screen"] if row["number"] == number), None)
    report.check(f"demo company {number} ({DEMO['name']}) is blocked (aggregate lower bound >= 50%)",
                 bool(verdict and verdict["confirmed"]),
                 f"{verdict['lo_pct']:.2f}% to {verdict['hi_pct']:.2f}%" if verdict else "no verdict")
    facts = rows["demo"][0] if rows["demo"] else None
    report.check(f"demo company {number} has no OFAC, UK or EU list match of its own", bool(facts) and facts["listings"] == 0,
                 f"{facts['listings']} list matches" if facts else "not in the store")
    report.check(f"demo company {number} is still on the register", bool(facts) and facts["on_register"] is not False,
                 "not marked dissolved" if facts else "not in the store")


def saved_support_block(number):
    text = (RESULTS / "support_set.txt").read_text()
    match = re.search(rf"^\d+\. [^\n]*\({re.escape(number)}\): aggregate[^\n]*\n(.*?)\n\n", text, re.MULTILINE | re.DOTALL)
    if not match:
        return None
    return sorted(line.strip()[2:] for line in match.group(1).splitlines() if line.strip().startswith("- "))


def check_support_set(report, rows):
    listings, edges = rows["listings"], rows["edges"]
    verdicts, _, _, _ = support_set.screen(listings, edges)
    number_of = {edge["owned"]: edge["owned_number"] for edge in edges}
    recomputed = {number_of[node]: row for node, row in verdicts.items()}
    stored = {row["number"]: row for row in rows["screen"]}
    same = set(recomputed) == set(stored) and all(recomputed[n]["confirmed"] == stored[n]["confirmed"] for n in stored)
    report.check("plain-Python walk (scripts/support_set.py) gives the same verdicts as the Cypher screen", same,
                 f"{sum(r['confirmed'] for r in recomputed.values())} blocked in Python, {sum(r['confirmed'] for r in stored.values())} in Cypher")
    target = next((node for node, number in number_of.items() if number == DEMO["number"]), None)
    edges_by_rel = {edge["rel"]: edge for edge in edges}
    listings_by_rel = {row["rel"]: row for row in listings}
    critical = []
    if target is not None:
        facts = [("owns", edge["rel"]) for edge in edges] + [("listing", row["rel"]) for row in listings]
        for fact in facts:
            after, _, _, _ = support_set.screen([row for row in listings if ("listing", row["rel"]) != fact],
                                                [edge for edge in edges if ("owns", edge["rel"]) != fact])
            if not after.get(target, {}).get("confirmed", False):
                critical.append(support_set.describe(fact, edges_by_rel, listings_by_rel))
    saved = saved_support_block(DEMO["number"])
    report.check(f"set-aside: the records that alone unblock {DEMO['number']} equal results/support_set.txt",
                 saved is not None and sorted(critical) == saved, f"{len(critical)} records, each removed alone and the walk rerun")


def disagreement_lines(text):
    return [line for line in text.splitlines() if "disagreements with the sources" in line and not line.startswith("previous")]


def check_fixture(report, label, fixture, saved_file):
    with tempfile.TemporaryDirectory() as work:
        output = Path(work) / "check.txt"
        command = [sys.executable, str(SCRIPTS / "rule_fixture_check.py"), "--fixture", str(fixture),
                   "--store", str(Path(work) / "fixture.rl"), "--previous", "", "--output", str(output)]
        result = subprocess.run(command, capture_output=True, text=True, env=dict(os.environ, RELATE=RELATE), cwd=SCRIPTS)
        text = output.read_text() if output.exists() else ""
    tallies = disagreement_lines(text)
    saved = disagreement_lines(saved_file.read_text())
    cases = re.search(r"cases: (\d+); expected verdicts: (\d+)", text)
    holds = result.returncode == 0 and tallies == saved and all(line.endswith(": 0") for line in tallies)
    detail = (f"{cases.group(1)} cases, {cases.group(2)} expected verdicts, 0 disagreements in Python, Cypher and store-wide Cypher"
              if holds and cases else (result.stderr.strip()[-200:] or "; ".join(tallies)))
    report.check(f"{label}: tests rerun into a fresh fixture store agree with {saved_file.relative_to(ROOT)}", holds, detail)


def check_readme_numbers(report):
    with tempfile.TemporaryDirectory() as work:
        result = subprocess.run([sys.executable, str(SCRIPTS / "readme_numbers.py"), "--output", str(Path(work) / "readme_numbers.json")],
                                capture_output=True, text=True, cwd=ROOT)
    tail = [line for line in result.stdout.splitlines() if line.strip()]
    report.check("every README number matches its results/ file (scripts/readme_numbers.py)", result.returncode == 0 and tail[-1:] == ["0 disagreements"],
                 ", ".join(tail[-2:]))


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "linkmap-verify"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read().decode("utf-8", "replace")


def check_live(report, values):
    site = IDENTITY["live_url"].rstrip("/")
    try:
        info = json.loads(fetch(f"{site}/store-info.json"))
        want = json.loads((RESULTS / "store_info.json").read_text())["sha256"]
        report.check(f"live {site}/store-info.json names the same store", info.get("sha256") == want, str(info.get("sha256"))[:16])
    except Exception as error:
        report.check(f"live {site}/store-info.json names the same store", False, str(error)[:120])
    for page in LIVE_PAGES:
        url = f"{site}/{page}"
        try:
            text = fetch(url)
        except Exception as error:
            report.check(f"live {url} shows the recomputed headline and the demo company", False, str(error)[:120])
            continue
        numbers = set(re.findall(r"(?<![\d.,])\d+(?![\d.,]\d)", re.sub(r"<[^>]+>", " ", text)))
        missing = [str(values.get(key)) for key in ("blocked", "no_list", "listed") if str(values.get(key)) not in numbers]
        demo_shown = DEMO["number"] in text
        report.check(f"live {url} shows the recomputed headline and the demo company", not missing and demo_shown,
                     f"{values.get('blocked')} blocked, {values.get('no_list')} on no list, {values.get('listed')} listed, {DEMO['number']}"
                     if not missing and demo_shown else f"missing {', '.join(missing + ([] if demo_shown else [DEMO['number']]))}")


def main():
    parser = argparse.ArgumentParser(description="Rerun LinkMap's cheap checks against the local store and results/.")
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--live", action="store_true", help="also read the live site over plain HTTP")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    started = time.perf_counter()
    report = Report()
    version = subprocess.run([RELATE, "--version"], capture_output=True, text=True).stdout.splitlines()
    report.note(f"verify: {datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}, {version[0] if version else 'relate not found'}, "
                f"store {args.database.name}{', with --live' if args.live else ''}")
    if not args.database.exists():
        report.check(f"{args.database.name} present", False, "run ./setup.sh first")
    else:
        check_store_file(report, args.database)
        statements = [("nodes", schema_counts.STATEMENTS["nodes"]), ("relationships", schema_counts.STATEMENTS["relationships"]),
                      ("off_register", OFF_REGISTER), ("screen", (ROOT / "queries" / "ofac_50_all.cypher").read_text()),
                      ("demo", DEMO_FACTS), ("listings", support_set.LISTINGS), ("edges", support_set.EDGES)]
        queried = time.perf_counter()
        try:
            rows = store_batch(args.database, statements)
        except RuntimeError as error:
            report.check("store answers the checks' statements read-only", False, str(error)[:200])
            rows = None
        if rows is not None:
            report.note(f"store read: {len(statements)} statements in one read-only relate process, {time.perf_counter() - queried:.1f} s")
            check_schema(report, rows)
            values = check_headline(report, rows)
            check_demo(report, rows)
            check_support_set(report, rows)
            if args.live:
                check_live(report, values)
    check_fixture(report, "blind fixture (tests/blind/cases.json, written from the official texts by a separate agent)",
                  ROOT / "tests" / "blind" / "cases.json", RESULTS / "blind_check.txt")
    check_fixture(report, "OFAC FAQ 398/399/401, OFSI and EU worked examples (tests/ofac_faq401_fixture)",
                  ROOT / "tests" / "ofac_faq401_fixture" / "cases.json", RESULTS / "ofac_faq401_check.txt")
    check_readme_numbers(report)
    report.note(f"took {time.perf_counter() - started:.1f} s")
    report.note(f"{report.held} of {report.total} checks hold")
    args.output.write_text("\n".join(report.lines) + "\n")
    sys.exit(0 if report.held == report.total else 1)


if __name__ == "__main__":
    main()
