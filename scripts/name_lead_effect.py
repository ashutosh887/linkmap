import argparse
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
SCOPES = ("all-blockers", "company-and-dob-matched-person-blockers")
LABELS = ("confirmed (lo>=50)", "confirmed and directly listed", "confirmed, blocked but on no list", "possible only (lo<50, hi>=50)")


def counts(database):
    with tempfile.TemporaryDirectory() as folder:
        counts_file, weak_file = Path(folder) / "counts.txt", Path(folder) / "weak.txt"
        subprocess.run([sys.executable, str(ROOT / "scripts" / "ofac50.py"), "--all", "--database", str(database),
                        "--counts-file", str(counts_file), "--weak-file", str(weak_file)], check=True, capture_output=True)
        text = counts_file.read_text()
    found = {}
    for scope in SCOPES:
        for label in LABELS:
            match = re.search(rf"^{re.escape(scope)} {re.escape(label)}: (\d+)$", text, re.MULTILINE)
            found[(scope, label)] = int(match[1]) if match else None
    return found


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--before", type=Path, default=ROOT / "data" / "work" / "linkmap_rebuild2_unguarded.rl")
    parser.add_argument("--name-guarded", type=Path, default=ROOT / "data" / "work" / "linkmap_pre_nationality_8dec.rl")
    parser.add_argument("--nationality-guarded", type=Path, default=ROOT / "data" / "work" / "linkmap_pre_middle_9dec.rl")
    parser.add_argument("--middle-name", type=Path, default=ROOT / "data" / "work" / "linkmap_pre_unnumbered_9dec.rl")
    parser.add_argument("--after", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "name_lead_effect.txt")
    args = parser.parse_args()
    stages = [counts(args.before), counts(args.name_guarded), counts(args.nationality_guarded), counts(args.middle_name), counts(args.after)]
    lines = ["command: python3 scripts/name_lead_effect.py",
             "what changed: scripts/common_name_guard.py sets name_lead = true on every person list match without birth month and year agreement; "
             "scripts/nationality_check.py then turns a dob_match whose register nationality and residence share no country with the list entry "
             "into match_strength 'nationality_conflict' with name_lead = true; every sanctions statement leaves a name lead out of the listed parties; "
             "scripts/middle_name_match.py then adds a match where the register name is the first and last name of a longer listed name and the "
             "list's precise birth date agrees, under the same two guards; scripts/unnumbered_owner_match.py last adds a corporate or legal-person owner "
             "filed with no registration number whose name is a listed entity's primary name",
             f"stores: before = {args.before.name} (no name_lead); name rule = {args.name_guarded.name}; nationality rule = {args.nationality_guarded.name}; "
             f"middle-name rule = {args.middle_name.name}; after = {args.after.name} (all four)",
             "statement: scripts/ofac50.py --all on each store, the same code",
             "",
             "scope | count | before | name rule | nationality rule | middle-name rule | unnumbered owners"]
    for scope in SCOPES:
        for label in LABELS:
            lines.append(f"{scope} | {label} | " + " | ".join(str(stage[(scope, label)]) for stage in stages))
    confirmed = [stage[(SCOPES[0], LABELS[0])] for stage in stages]
    lines += ["",
              f"UK companies confirmed blocked only through a person matched by name alone, no longer given a verdict: {confirmed[0] - confirmed[1]}",
              f"UK companies confirmed blocked only through a person whose nationality and residence differ from the list, no longer given a verdict: {confirmed[1] - confirmed[2]}",
              f"UK companies newly confirmed blocked through a middle-name match with an agreeing birth date: {confirmed[3] - confirmed[2]}",
              f"UK companies newly confirmed blocked through a listed owner filed with no registration number: {confirmed[4] - confirmed[3]}",
              f"all-blockers equals the strict scope after all four rules: {stages[4][(SCOPES[0], LABELS[0])] == stages[4][(SCOPES[1], LABELS[0])]}"]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
