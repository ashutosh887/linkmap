import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data" / "work"
RAW = ROOT / "data" / "raw"
PARTS_PATTERNS = ("psc_[0-9]*.tsv", "psc_stm_*.csv")
NAMED = ("company_names.csv", "sanctions.csv", "sanction_ids.csv", "uk_sanctions.csv", "uk_sanction_ids.csv", "uk_designations.csv")


def sources(statements_dir):
    for pattern in PARTS_PATTERNS:
        yield from sorted(statements_dir.glob(pattern))
    yield from sorted(WORK.glob("psc_ceased_*.tsv"))
    for name in NAMED:
        yield WORK / name
    yield RAW / "sdn.csv"
    yield RAW / "uk_sanctions" / "UK-Sanctions-List.xml"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", type=Path, default=WORK / "ext_in")
    parser.add_argument("--statements-dir", type=Path, default=WORK / "psc_1201")
    args = parser.parse_args()
    args.target.mkdir(parents=True, exist_ok=True)
    for link in args.target.iterdir():
        if link.is_symlink():
            link.unlink()
    linked = 0
    for source in sources(args.statements_dir):
        if not source.exists():
            sys.exit(f"missing input {source}")
        (args.target / source.name).symlink_to(source.resolve())
        linked += 1
    print(f"{linked} inputs linked into {args.target}")


if __name__ == "__main__":
    main()
