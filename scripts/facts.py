import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
IDENTITY = ROOT / "facts" / "identity.json"
OUTPUT = RESULTS / "facts.json"
STRICT = "company-and-dob-matched-person-blockers"
HEADLINE = {
    "blocked": "confirmed (lo>=50)",
    "listed": "confirmed and directly listed",
    "no_list": "confirmed, blocked but on no list",
    "registered": "confirmed and still on the register (not dissolved)",
    "registered_no_list": "confirmed, on the register, blocked but on no list",
    "dissolved": "confirmed but dissolved (on_register = false)",
}


def line_value(text, pattern, source):
    match = re.search(pattern, text, re.MULTILINE)
    if not match:
        raise SystemExit(f"{source} has no line matching {pattern}")
    return match[1]


def build():
    identity = json.loads(IDENTITY.read_text())
    store = json.loads((RESULTS / "store_info.json").read_text())
    ofac = (RESULTS / "ofac50_counts.txt").read_text()
    live = (RESULTS / "live_source_check.txt").read_text()
    headline = {key: int(line_value(ofac, rf"^{STRICT} {re.escape(label)}: (\d+)$", "results/ofac50_counts.txt")) for key, label in HEADLINE.items()}
    return {
        "identity": identity,
        "headline": headline,
        "dates": {
            "register_snapshot": store["snapshot_date"],
            "live_checked": line_value(live, r"^source \d+: OFAC SDN list, .*?fetched (\d{4}-\d{2}-\d{2})", "results/live_source_check.txt"),
        },
        "store": {"sha256": store["sha256"], "bytes": store["bytes"]},
    }


def main():
    facts = build()
    OUTPUT.write_text(json.dumps(facts, indent=2) + "\n")
    print(json.dumps(facts["headline"]), json.dumps(facts["dates"]))


if __name__ == "__main__":
    main()
