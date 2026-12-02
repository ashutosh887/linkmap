import csv
import hashlib
import random
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import handcheck_live_check as live

ROOT = Path(__file__).resolve().parent.parent
RINGS = ROOT / "results" / "ownership_rings.tsv"
SET_PATH = ROOT / "evals" / "rings_live_set.csv"
SET_HASH = ROOT / "evals" / "rings_live_set.sha256"
REPORT = ROOT / "results" / "rings_handcheck_live.txt"
CACHE = ROOT / "data" / "work" / "live_rings"
SEED = 887
SAMPLE_SIZE = 5
FIELDS = ["rank", "size", "numbers", "names", "bands"]


def freeze_set():
    with open(RINGS, newline="") as handle:
        cases = list(csv.DictReader(handle, delimiter="\t"))
    chosen = sorted(random.Random(SEED).sample(cases, SAMPLE_SIZE), key=lambda case: int(case["rank"]))
    with open(SET_PATH, "w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS, extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        writer.writerows(chosen)
    SET_HASH.write_text(f"{hashlib.sha256(SET_PATH.read_bytes()).hexdigest()}  evals/rings_live_set.csv\n")


def check_loop(row):
    numbers = row["numbers"].split(";")
    names = row["names"].split(" | ")
    bands = [tuple(int(part) for part in band.strip().rstrip("%").split("-")) for band in row["bands"].split(" > ")]
    lines = [f"loop rank {row['rank']}, {row['size']} companies: {' > '.join(f'{name} ({number})' for number, name in zip(numbers, names))} > {names[0]}",
             f"  snapshot links: {row['bands']}"]
    standing_all = True
    for position, owner in enumerate(numbers):
        owned = numbers[(position + 1) % len(numbers)]
        lo, hi = bands[position]
        page, _ = live.fetch(owned)
        lines.append(f"  link {owner} ({names[position]}) -> {owned} ({names[(position + 1) % len(numbers)]}): snapshot {lo}-{hi}%")
        lines.append(f"    live page: {live.URL.format(number=owned)}")
        if page.startswith("HTTP "):
            lines.append(f"    fetch failed: {page}")
            standing_all = False
            continue
        standing, detail, _ = live.judge_link(owner, names[position], lo, hi, "", live.parse_pscs(page))
        lines.append(f"    {'STANDING' if standing else 'NOT STANDING'}: {detail}")
        standing_all &= standing
    lines.append(f"  overall: {'STANDING' if standing_all else 'NOT STANDING'}")
    return standing_all, lines


def main():
    if not SET_PATH.exists():
        freeze_set()
    digest = hashlib.sha256(SET_PATH.read_bytes()).hexdigest()
    if digest != SET_HASH.read_text().split()[0]:
        sys.exit("evals/rings_live_set.csv does not match its sha256")
    live.CACHE = CACHE
    with open(SET_PATH, newline="") as handle:
        rows = list(csv.DictReader(handle))
    standing, body = 0, []
    for row in rows:
        ok, lines = check_loop(row)
        standing += ok
        body += lines + [""]
    header = [f"{standing} of {len(rows)} ownership loops still standing on the live Companies House pages",
              f"check date: {date.today().isoformat()}",
              f"frozen set: evals/rings_live_set.csv sha256 {digest} (seed {SEED}, drawn from results/ownership_rings.tsv by scripts/rings_handcheck_live.py)",
              "still standing = for every link round the loop, the owned company's PSC page lists the owner as an Active PSC with the share band equal to the snapshot band",
              "scope: confirms that the register still shows each link. It does not say whether the loop is an error or a legitimate structure",
              f"source: {live.URL.format(number='<number>')}, one request per second, cached in data/work/live_rings/",
              ""]
    REPORT.write_text("\n".join(header + body))
    print(header[0])


if __name__ == "__main__":
    main()
