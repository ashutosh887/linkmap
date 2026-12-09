import argparse
import json
import os
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import facts as facts_module

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "results" / "sync_check.txt"
DOCS = {
    "README.md": ROOT / "README.md",
    **{f"docs/{path.name}": path for path in sorted((ROOT / "docs").glob("*.md"))},
    "submission/devpost.md": ROOT / "submission" / "devpost.md",
    "submission/PROJECT-BODY.md": ROOT / "submission" / "PROJECT-BODY.md",
}
WEB_SOURCES = [ROOT / "web" / "src" / "content", ROOT / "web" / "src" / "components", ROOT / "web" / "src" / "pages", ROOT / "web" / "index.html"]
DIST = ROOT / "web" / "dist"
HEADLINE_PATTERNS = {
    "blocked": r"(\d[\d,]*) UK companies (?:are |were )?(?:confirmed )?blocked under the OFAC 50% rule",
    "no_list": r"(\d[\d,]*) of them are on no list",
}


class Report:
    def __init__(self):
        self.lines, self.failures = [], 0

    def check(self, surface, what, ok, detail=""):
        self.failures += 0 if ok else 1
        self.lines.append(f"{'PASS' if ok else 'FAIL'} | {surface} | {what}{' | ' + detail if detail else ''}")


def files_under(paths):
    for path in paths:
        if path.is_file():
            yield path
        elif path.is_dir():
            yield from (p for p in path.rglob("*") if p.suffix in {".ts", ".tsx", ".html", ".md", ".json"} and p.is_file())


def headline_numbers(text):
    return {key: sorted({int(m.replace(",", "")) for m in re.findall(pattern, text)}) for key, pattern in HEADLINE_PATTERNS.items()}


def check_text(report, surface, text, facts):
    identity = facts["identity"]
    for phrase in identity["forbidden_phrases"]:
        hits = len(re.findall(re.escape(phrase), text, re.IGNORECASE))
        report.check(surface, f"never says '{phrase}'", hits == 0, f"{hits} found" if hits else "")
    for key, found in headline_numbers(text).items():
        if found:
            report.check(surface, f"headline '{key}' equals {facts['headline'][key]}", found == [facts["headline"][key]], f"found {found}")


def run(command):
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
    return result.returncode, (result.stdout + result.stderr).strip().splitlines()


def tail_count(lines, prefix):
    for line in reversed(lines):
        if line.startswith(prefix):
            return int(line.split(":")[1].split()[0])
    return -1


def check_docs(report, facts, private):
    surfaces = {name: path for name, path in DOCS.items() if private or not name.startswith("submission/")}
    for surface, path in surfaces.items():
        check_text(report, surface, path.read_text(), facts)
    code, lines = run([sys.executable, "scripts/readme_numbers.py", "--output", os.devnull])
    report.check("README.md and docs/", "scripts/readme_numbers.py: every checked claim agrees with results/", code == 0, lines[-1] if lines else "")
    for surface in surfaces:
        code, lines = run([sys.executable, "scripts/number_audit.py", surface])
        report.check(surface, "scripts/number_audit.py: every number on a line citing a results file is in that file", code == 0, lines[-1] if lines else "")
    if not private:
        return
    tagline = facts["identity"]["tagline"]
    report.check("submission/devpost.md", "tagline equals facts/identity.json", tagline in DOCS["submission/devpost.md"].read_text())
    report.check("submission/PROJECT-BODY.md", "title carries the tagline", tagline.lower() in DOCS["submission/PROJECT-BODY.md"].read_text().lower())
    code, lines = run([sys.executable, "submission/devpost_check.py"])
    missing = tail_count(lines, "numbers not found")
    report.check("submission/devpost.md", "submission/devpost_check.py: cited files exist and hold each number", code == 0 and missing == 0, f"{missing} numbers not found")


def check_web_sources(report, facts):
    snapshot = facts["dates"]["register_snapshot"]
    typed = [str(p.relative_to(ROOT)) for p in files_under(WEB_SOURCES) if snapshot in p.read_text()]
    report.check("web/src", f"no file types the snapshot date {snapshot} by hand (read it from results/store_info.json)", not typed, ", ".join(typed))
    for path in files_under(WEB_SOURCES):
        text = path.read_text()
        for phrase in facts["identity"]["forbidden_phrases"]:
            if re.search(re.escape(phrase), text, re.IGNORECASE):
                report.check(str(path.relative_to(ROOT)), f"never says '{phrase}'", False)


def check_demo(report, facts):
    demo = facts["identity"]["demo_company"]
    surface = "facts/identity.json demo_company"
    lines = (ROOT / "results" / "four_regime_verdicts.tsv").read_text().splitlines()
    header = lines[0].split("\t")
    rows = {row["number"]: row for row in (dict(zip(header, line.split("\t"))) for line in lines[1:])}
    row = rows.get(demo["number"])
    report.check(surface, f"{demo['number']} has a row in results/four_regime_verdicts.tsv", row is not None)
    if row is None:
        return
    report.check(surface, "name equals results/four_regime_verdicts.tsv", row["name"] == demo["name"], row["name"])
    report.check(surface, "OFAC blocked in results/four_regime_verdicts.tsv (one of the confirmed in results/ofac50_counts.txt)",
                 row["ofac_verdict"] == "blocked", row["ofac_verdict"])
    blocked = sum(1 for other in rows.values() if other["ofac_verdict"] == "blocked")
    report.check(surface, "results/four_regime_verdicts.tsv blocked count equals results/ofac50_counts.txt", blocked == facts["headline"]["blocked"],
                 f"{blocked} in the tsv, {facts['headline']['blocked']} in the counts")
    listed = [key for key in header if key.endswith("_directly_listed") and row[key] == "true"]
    report.check(surface, "on no list itself, so the site's 'blocked, on no list' story holds", not listed, ", ".join(listed))
    status = (ROOT / "results" / "register_status.txt").read_text()
    off_register = re.search(rf"^{re.escape(demo['number'])} \| [^|]+ \| ([^|]+?) \|", status, re.MULTILINE)
    report.check(surface, "on the register (not in results/register_status.txt's off-register table)", off_register is None,
                 off_register[1] if off_register else "")
    for name, path in DOCS.items():
        if not path.exists():
            continue
        others = sorted(set(re.findall(r"\./setup\.sh (\w+)", path.read_text())) - {demo["number"]})
        report.check(name, f"every ./setup.sh example uses the demo company {demo['number']}", not others, ", ".join(others))


def check_dist(report, facts):
    if not DIST.exists():
        report.check("web/dist", "a build exists", False, "run: cd web && npm run build")
        return
    newest_input = max(p.stat().st_mtime for p in files_under([ROOT / "results", ROOT / "web" / "src", ROOT / "facts"]))
    built = (DIST / "index.html").stat().st_mtime
    report.check("web/dist", "built after the last change to results/, web/src and facts/", built >= newest_input,
                 f"build {datetime.fromtimestamp(built):%Y-%m-%d %H:%M}, newest input {datetime.fromtimestamp(newest_input):%Y-%m-%d %H:%M}")
    info = json.loads((DIST / "store-info.json").read_text()) if (DIST / "store-info.json").exists() else {}
    report.check("web/dist/store-info.json", "store sha equals results/store_info.json", info.get("sha256") == facts["store"]["sha256"], str(info.get("sha256", "missing"))[:12])
    for name in ("llms.txt", "llms-full.txt", "index.html"):
        path = DIST / name
        if path.exists():
            check_text(report, f"web/dist/{name}", path.read_text(), facts)
    html = (DIST / "index.html").read_text()
    report.check("web/dist/index.html", "footer names the register snapshot and the live recheck date",
                 facts["dates"]["register_snapshot"] in html and facts["dates"]["live_checked"] in html)


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "linkmap-sync-check"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read(), dict(response.headers)


def check_github(report, facts):
    identity = facts["identity"]
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    command = ["gh", "api", "repos/ashutosh887/linkmap"]
    result = subprocess.run(command, capture_output=True, text=True, env={**os.environ, **({"GH_TOKEN": token} if token else {})})
    if result.returncode != 0:
        report.check("GitHub About", "readable with gh api", False, result.stderr.strip()[:120])
        return
    repo = json.loads(result.stdout)
    report.check("GitHub About", "description equals facts/identity.json", repo.get("description") == identity["github_description"])
    report.check("GitHub About", "homepage equals the live URL", (repo.get("homepage") or "").rstrip("/") == identity["live_url"])
    report.check("GitHub About", "topics equal facts/identity.json", sorted(repo.get("topics", [])) == identity["topics"],
                 f"extra {sorted(set(repo.get('topics', [])) - set(identity['topics']))}, missing {sorted(set(identity['topics']) - set(repo.get('topics', [])))}")
    check_text(report, "GitHub About", repo.get("description") or "", facts)


def check_live(report, facts):
    identity = facts["identity"]
    try:
        body, _ = fetch(f"{identity['live_url']}/store-info.json")
        live = json.loads(body)
        report.check("live site", "store-info.json sha equals results/store_info.json", live.get("sha256") == facts["store"]["sha256"], str(live.get("sha256"))[:12])
    except Exception as error:
        report.check("live site", "store-info.json readable", False, str(error)[:120])
    for name in ("llms.txt", "llms-full.txt"):
        try:
            body, _ = fetch(f"{identity['live_url']}/{name}")
            local = (DIST / name).read_bytes() if (DIST / name).exists() else b""
            report.check("live site", f"/{name} equals the local build", body == local, f"{len(body)} bytes live, {len(local)} local")
            check_text(report, f"live /{name}", body.decode("utf-8", "replace"), facts)
        except Exception as error:
            report.check("live site", f"/{name} readable", False, str(error)[:120])
    try:
        request = urllib.request.Request(identity["store_url"], method="HEAD", headers={"User-Agent": "linkmap-sync-check"})
        with urllib.request.urlopen(request, timeout=30) as response:
            length = int(response.headers.get("Content-Length", "0"))
        report.check("store download", "CloudFront linkmap.rl size equals results/store_info.json", length == facts["store"]["bytes"], f"{length} served, {facts['store']['bytes']} local")
    except Exception as error:
        report.check("store download", "CloudFront linkmap.rl reachable", False, str(error)[:120])


def check_handover(report, facts):
    handover = (ROOT / "planning" / "HANDOVER.md").read_text()
    first = handover.split("## START HERE", 2)[1] if "## START HERE" in handover else ""
    report.check("planning/HANDOVER.md", f"the newest START HERE names today's blocked count {facts['headline']['blocked']}", str(facts["headline"]["blocked"]) in first)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--remote", action="store_true", help="also read GitHub About")
    parser.add_argument("--live", action="store_true", help="also read the live site and the store download")
    parser.add_argument("--source-only", action="store_true", help="skip the local build and the handover note (CI has neither)")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    facts = facts_module.build()
    report = Report()
    committed = json.loads(facts_module.OUTPUT.read_text()) if facts_module.OUTPUT.exists() else None
    report.check("results/facts.json", "equals what scripts/facts.py computes from results/ and facts/identity.json", committed == facts,
                 "" if committed == facts else "run: python3 scripts/facts.py")
    check_docs(report, facts, private=not args.source_only)
    check_web_sources(report, facts)
    check_demo(report, facts)
    if not args.source_only:
        check_dist(report, facts)
        check_handover(report, facts)
    if args.remote:
        check_github(report, facts)
    if args.live:
        check_live(report, facts)
    head = ["SYNC CHECK: every surface against one source (facts/identity.json for who and where, results/ for every number and date)",
            f"run: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')} UTC; scripts/sync_check.py{' --source-only' if args.source_only else ''}{' --remote' if args.remote else ''}{' --live' if args.live else ''}",
            f"headline: {json.dumps(facts['headline'])}; dates: {json.dumps(facts['dates'])}",
            f"checks: {len(report.lines)}, failures: {report.failures}", ""]
    args.output.write_text("\n".join(head + report.lines) + "\n")
    print("\n".join(head + [line for line in report.lines if line.startswith("FAIL")]))
    sys.exit(1 if report.failures else 0)


if __name__ == "__main__":
    main()
