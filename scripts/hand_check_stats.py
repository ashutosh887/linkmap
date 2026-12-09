import csv
import math
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SET = ROOT / "evals" / "person_match_set.csv"
OUTPUT = ROOT / "results" / "hand_check_stats.txt"
Z = 1.959964


def wilson(successes, total):
    share = successes / total
    centre = share + Z * Z / (2 * total)
    spread = Z * math.sqrt(share * (1 - share) / total + Z * Z / (4 * total * total))
    denominator = 1 + Z * Z / total
    return (centre - spread) / denominator, (centre + spread) / denominator


def main():
    with SET.open(newline="") as handle:
        rows = list(csv.DictReader(handle))
    verdicts = Counter(row["check_verdict"] for row in rows)
    names = Counter("same name" if row["check_name"] == "same name" else "partial name" for row in rows)
    births = Counter(row["check_dob"] for row in rows)
    stand = verdicts["match to review"]
    low, high = wilson(stand, len(rows))
    lines = [
        f"hand-check of dob_match person edges: {SET.relative_to(ROOT)} (seed 887), each row read against the list entry's own text",
        "a row stands when the check verdict is 'match to review': the same name and a birth month and year inside the list's date of birth",
        "",
        f"rows checked: {len(rows)}",
        f"birth month and year agree with the list text: {births['month and year agree']}",
        f"same name: {names['same name']}; partial name: {names['partial name']}",
        f"stand as matches to review: {stand} of {len(rows)} ({100 * stand / len(rows):.1f}%)",
        f"95% Wilson interval: {100 * low:.0f}% to {100 * high:.0f}%",
        f"doubtful: {verdicts['doubtful']}",
        "",
        "doubtful rows:",
    ]
    lines += [f"{row['list']} {row['list_id']} {row['list_name']} <- {row['person_name']} ({row['check_name']})"
              for row in rows if row["check_verdict"] != "match to review"]
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
