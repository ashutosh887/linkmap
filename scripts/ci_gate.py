import argparse
import csv
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
import memo
import sanctions_verdicts as sv

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
DEPTH = 4
EXIT_CLEAN, EXIT_ERROR, EXIT_USAGE, EXIT_BLOCKED, EXIT_REVIEW = 0, 1, 2, 3, 4
NUMBER_COLUMNS = ("number", "company_number", "companynumber", "company number", "company_no", "registration_number")
VALID_NUMBER = re.compile(r"^[A-Z0-9]{8}$")
RESULT_WORDS = {"hit": "BLOCKED OR LISTED", "review": "TO REVIEW", "incomplete": "not blocked, INCOMPLETE", "clear": "clear", "missing": "NOT FOUND"}
COMPANY_STATEMENT = "MATCH (c:Company {number: $number}) RETURN c.number AS number, c.name AS name"
STATEMENT_FILES = {
    "ofac_50": ROOT / "queries" / "ofac_50.cypher",
    "uk_owned_or_controlled": ROOT / "queries" / "uk_owned_or_controlled.cypher",
    "eu_owned_or_controlled": ROOT / "queries" / "eu_owned_or_controlled.cypher",
    "regimes_loaded": ROOT / "queries" / "regimes_loaded.cypher",
    "psc_flags": ROOT / "queries" / "psc_flags.cypher",
    "ownership_loops": ROOT / "web" / "queries" / "ownership_loops.cypher",
    "incomplete_branches": ROOT / "queries" / "incomplete_branches.cypher",
    "listed_party": ROOT / "web" / "queries" / "listed_party.cypher",
    "uk_listed_party": ROOT / "web" / "queries" / "uk_listed_party.cypher",
}
DEPTH_STATEMENTS = ("effective_ownership", "control_paths")
USAGE_EXAMPLE = "python3 scripts/ci_gate.py companies.csv"


def normalise_number(text):
    value = re.sub(r"\s+", "", text.strip().upper())
    if re.fullmatch(r"\d{1,8}", value):
        return value.zfill(8)
    prefixed = re.fullmatch(r"([A-Z]{2})(\d{1,6})", value)
    if prefixed:
        return prefixed.group(1) + prefixed.group(2).zfill(6)
    return value


def separator_of(line):
    return "\t" if "\t" in line else ";" if ";" in line and "," not in line else ","


def split_row(line):
    return [cell.strip().strip('"').strip() for cell in next(csv.reader([line], delimiter=separator_of(line)), [])]


def parse_company_list(text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines:
        return [], [], 0
    header = [cell.lower() for cell in split_row(lines[0])]
    column = next((index for index, cell in enumerate(header) if cell in NUMBER_COLUMNS), -1)
    if column >= 0:
        cells = [(split_row(line) + [""] * (column + 1))[column] for line in lines[1:]]
    else:
        cells = [(split_row(line) + [""])[0] for line in lines]
    numbers, skipped, duplicates = [], [], 0
    for cell in cells:
        if not cell:
            continue
        number = normalise_number(cell)
        if not VALID_NUMBER.match(number):
            if column >= 0 or cell.lower() not in ("number", "company_number", "company number"):
                skipped.append(cell)
            continue
        if number in numbers:
            duplicates += 1
        else:
            numbers.append(number)
    return numbers, skipped, duplicates


def statements():
    named = {"company": COMPANY_STATEMENT}
    named.update({name: path.read_text().strip() for name, path in STATEMENT_FILES.items()})
    named.update({name: memo.load_query(name, DEPTH) for name in DEPTH_STATEMENTS})
    return named


def run_all(database, named, number):
    command = [RELATE, "--database", str(database), "--read-only", "--mode", "envelope",
               "--param", f"number={json.dumps(number)}", "--param", f"owner_id={json.dumps(number)}",
               "-c", "; ".join(named.values())]
    completed = subprocess.run(command, capture_output=True, text=True)
    if completed.returncode != 0:
        raise RuntimeError(f"relate exited {completed.returncode}: {(completed.stderr or completed.stdout).strip()[:500]}")
    envelopes = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
    if len(envelopes) != len(named):
        raise RuntimeError(f"relate returned {len(envelopes)} results for {len(named)} statements")
    return {name: envelope["rows"] for name, envelope in zip(named, envelopes)}


def first(rows):
    return rows[0] if rows else None


def screen(database, named, number):
    started = time.monotonic()
    rows = run_all(database, named, number)
    company = first(rows["company"])
    if company is None:
        return {"number": number, "found": False, "name": None, "result": "missing", "seconds": time.monotonic() - started}
    ofac = sv.ofac_view(first(rows["ofac_50"]))
    uk = sv.uk_view(first(rows["uk_owned_or_controlled"]))
    eu_loaded = bool((first(rows["regimes_loaded"]) or {}).get("eu"))
    eu_row = first(rows["eu_owned_or_controlled"])
    eu = sv.regime_view(eu_row) if eu_loaded else None
    listed_ofac = bool(rows["listed_party"])
    listed_uk = bool(rows["uk_listed_party"])
    listed_eu = eu_loaded and bool(eu_row and eu_row.get("directly_listed"))
    flags = [flag["type"] for flag in rows["psc_flags"]]
    incomplete = memo.incomplete_view(rows["incomplete_branches"], bool(rows["effective_ownership"]), flags, bool(rows["control_paths"]))
    verdicts = {
        "ofac": ofac["verdict"] if ofac else "none",
        "uk": uk["verdict"] if uk else "none",
        "eu": (eu["verdict"] if eu else "none") if eu_loaded else "not loaded",
    }
    if verdicts["ofac"] == "blocked" or verdicts["uk"] == "owned or controlled" or verdicts["eu"] == "owned or controlled" or listed_ofac or listed_uk or listed_eu:
        result = "hit"
    elif "possibly" in (verdicts["ofac"] + verdicts["uk"] + verdicts["eu"]) or flags or rows["ownership_loops"]:
        result = "review"
    elif memo.incomplete_count(incomplete) > 0:
        result = "incomplete"
    else:
        result = "clear"
    return {"number": number, "found": True, "name": company["name"], "result": result,
            "ofac": ofac_text(verdicts["ofac"], ofac, listed_ofac), "uk": uk_text(verdicts["uk"], listed_uk),
            "eu": eu_text(verdicts["eu"], eu, listed_eu), "flags": sorted(set(flags)), "loops": len(rows["ownership_loops"]),
            "incomplete": memo.incomplete_count(incomplete) > 0,
            "blockers": sorted({blocker["name"] for view in (ofac, uk, eu) if view for blocker in view["blockers"]}),
            "seconds": time.monotonic() - started}


def ofac_text(verdict, view, listed):
    if verdict == "none":
        return "listed directly" if listed else "not blocked"
    return f"{verdict} ({view['lo_pct']:.2f}-{view['hi_pct']:.2f}%)" + (", listed directly" if listed else "")


def uk_text(verdict, listed):
    if verdict == "none":
        return "designated directly" if listed else "not owned or controlled"
    return verdict + (", designated directly" if listed else "")


def eu_text(verdict, view, listed):
    if verdict == "not loaded":
        return "not loaded"
    if verdict == "none":
        return "listed directly" if listed else "not owned or controlled"
    return f"{verdict} ({view['lo_pct']:.2f}-{view['hi_pct']:.2f}%)" + (", listed directly" if listed else "")


def exit_code(rows):
    if any(row["result"] == "hit" for row in rows):
        return EXIT_BLOCKED
    if any(row["result"] in ("review", "missing") for row in rows):
        return EXIT_REVIEW
    return EXIT_CLEAN


def describe(row):
    if not row["found"]:
        return f"{row['number']}  NOT FOUND  not in the store; not screened"
    line = (f"{row['number']}  {RESULT_WORDS[row['result']]}  {row['name'] or '(no name in the store)'}  "
            f"OFAC: {row['ofac']}; UK: {row['uk']}; EU: {row['eu']}")
    extra = []
    if row["blockers"]:
        extra.append("through " + ", ".join(row["blockers"]))
    if row["flags"]:
        extra.append("register flags " + ", ".join(row["flags"]))
    if row["loops"]:
        extra.append(f"{row['loops']} ownership loop(s)")
    if row["incomplete"]:
        extra.append("INCOMPLETE: an ownership chain stops or its owner is unknown")
    return line + ("; " + "; ".join(extra) if extra else "")


def markdown(rows, code, source):
    lines = [f"### LinkMap sanctions gate: exit {code}", "", f"Screened {len(rows)} companies from `{source}` against `linkmap.rl`.", "",
             "| Company | Name | Result | OFAC | UK | EU |", "|---|---|---|---|---|---|"]
    for row in rows:
        lines.append(f"| {row['number']} | {row['name'] or ''} | {RESULT_WORDS[row['result']]} | {row.get('ofac', '')} | {row.get('uk', '')} | {row.get('eu', '')} |")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(
        description="Screen a CSV of UK company numbers against linkmap.rl and exit non-zero when any is blocked.",
        epilog="exit codes: 0 every company clear (or not blocked, INCOMPLETE); 3 at least one company blocked or listed under OFAC, UK or EU; "
               "4 none blocked, but at least one to review (possibly blocked, register flags, an ownership loop) or not in the store; "
               "2 usage (no file, unreadable file, no valid company number); 1 the store or relate failed")
    parser.add_argument("csv", type=Path, help="CSV, TSV or plain list; a header column named number or company_number is used, otherwise the first column")
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--markdown", type=Path, help="also write a Markdown table here, such as $GITHUB_STEP_SUMMARY")
    parser.add_argument("--json", type=Path, help="also write every row as JSON here")
    try:
        args = parser.parse_args()
    except SystemExit as error:
        sys.exit(EXIT_USAGE if error.code else EXIT_CLEAN)
    try:
        text = args.csv.read_text(encoding="utf-8-sig")
    except OSError as error:
        print(f"usage: cannot read {args.csv}: {error.strerror}. Example: {USAGE_EXAMPLE}", file=sys.stderr)
        sys.exit(EXIT_USAGE)
    numbers, skipped, duplicates = parse_company_list(text)
    if not numbers:
        print(f"usage: no valid company number in {args.csv}. Example: {USAGE_EXAMPLE}", file=sys.stderr)
        sys.exit(EXIT_USAGE)
    if not args.database.exists():
        print(f"error: store {args.database} not found", file=sys.stderr)
        sys.exit(EXIT_ERROR)
    print(f"LinkMap sanctions gate: {len(numbers)} companies from {args.csv}, store {args.database.name}, read-only"
          + (f"; skipped {len(skipped)} invalid: {', '.join(skipped)}" if skipped else "")
          + (f"; {duplicates} duplicates dropped" if duplicates else ""), flush=True)
    named = statements()
    rows = []
    try:
        for number in numbers:
            rows.append(screen(args.database, named, number))
            print(describe(rows[-1]), flush=True)
    except (RuntimeError, OSError) as error:
        print(f"error: {error}", file=sys.stderr)
        sys.exit(EXIT_ERROR)
    code = exit_code(rows)
    counts = {key: sum(row["result"] == key for row in rows) for key in RESULT_WORDS}
    print(f"summary: blocked or listed {counts['hit']}, to review {counts['review']}, not blocked INCOMPLETE {counts['incomplete']}, "
          f"clear {counts['clear']}, not found {counts['missing']}; exit {code}")
    if args.markdown:
        with args.markdown.open("a") as handle:
            handle.write(markdown(rows, code, args.csv))
    if args.json:
        args.json.write_text(json.dumps({"exit": code, "rows": rows}, indent=2, default=str) + "\n")
    sys.exit(code)


if __name__ == "__main__":
    main()
