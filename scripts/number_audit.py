import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CITED = re.compile(r"results/[\w./-]+\.(?:txt|tsv|json)")
NUMBER = re.compile(r"(?<![\w./-])\d[\d,]*(?:\.\d+)?(?![\w/-])")
YEAR = re.compile(r"20\d\d")


def audit(name):
    misses = []
    for line_number, line in enumerate((ROOT / name).read_text().splitlines(), 1):
        files = CITED.findall(line)
        if not files:
            continue
        texts = "".join((ROOT / f).read_text(errors="ignore") for f in files if (ROOT / f).exists())
        flat = texts.replace(",", "")
        misses += [(line_number, f"missing file {f}") for f in files if not (ROOT / f).exists()]
        for number in NUMBER.findall(line):
            plain = number.replace(",", "")
            if len(plain) < 2 or YEAR.fullmatch(plain) or plain in flat or number in texts:
                continue
            misses.append((line_number, f"{number} not in {', '.join(files)}"))
    return misses


def default_names():
    return ["README.md"] + sorted(str(path.relative_to(ROOT)) for path in (ROOT / "docs").glob("*.md"))


def main():
    total = 0
    for name in sys.argv[1:] or default_names():
        for line_number, miss in audit(name):
            print(f"{name}:{line_number} {miss}")
            total += 1
    print(f"unmatched: {total}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
