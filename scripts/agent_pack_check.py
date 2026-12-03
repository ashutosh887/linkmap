import json
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKILL = ROOT / "agent" / "SKILL.md"
REPORT = ROOT / "results" / "agent_pack_check.txt"
TIMEOUT_SECONDS = 900
RECIPE = re.compile(r"^### (\d+)\. (.+)\n```bash\n(.+?)\n```\nRows: (\d+)$", re.MULTILINE)


def run_recipe(command):
    started = time.monotonic()
    result = subprocess.run(command, shell=True, cwd=ROOT, capture_output=True, text=True, timeout=TIMEOUT_SECONDS)
    elapsed = time.monotonic() - started
    if result.returncode != 0:
        return result.returncode, None, elapsed, result.stdout.strip() or result.stderr.strip()
    envelope = json.loads(result.stdout)
    if "error" in envelope:
        return 0, None, elapsed, json.dumps(envelope["error"])
    if envelope.get("truncated"):
        return 0, None, elapsed, "truncated"
    return 0, len(envelope["rows"]), elapsed, ""


def main():
    recipes = RECIPE.findall(SKILL.read_text())
    if not recipes:
        sys.exit("no recipes found in agent/SKILL.md")
    lines = ["Relate by Neo4j Hackathon: LinkMap. Agent pack check", f"source: agent/SKILL.md, store: linkmap.rl, read-only"]
    passed = 0
    for number, title, command, expected in recipes:
        code, rows, elapsed, detail = run_recipe(command)
        ok = code == 0 and rows == int(expected)
        passed += ok
        status = "pass" if ok else "FAIL"
        lines.append(f"{status}  recipe {number}  {title}  exit {code}  rows {rows}  expected {expected}  {elapsed:.1f}s" + (f"  {detail[:200]}" if detail else ""))
    lines.append(f"{passed} of {len(recipes)} passed")
    REPORT.parent.mkdir(exist_ok=True)
    REPORT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    sys.exit(0 if passed == len(recipes) else 1)


if __name__ == "__main__":
    main()
