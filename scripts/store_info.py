import argparse
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
SUBSET_STORE = ROOT / "web" / "public" / "linkmap-web.rl"
SNAPSHOT_SOURCE = ROOT / "data" / "work" / "company_names.source"
DEFAULT_OUT = ROOT / "web" / "public" / "store-info.json"
FULL_STORE_COMMAND = "python3 scripts/store_info.py --database linkmap.rl"
FULL_STORE = ROOT / "linkmap.rl"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
DATE_PATTERN = re.compile(r"\d{4}-\d{2}-\d{2}")


def file_sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def snapshot_date():
    match = DATE_PATTERN.search(SNAPSHOT_SOURCE.read_text())
    if not match:
        raise RuntimeError(f"no date found in {SNAPSHOT_SOURCE}")
    return match.group(0)


def display_path(path):
    resolved = Path(path).resolve()
    try:
        return "./" + resolved.relative_to(ROOT).as_posix()
    except ValueError:
        return str(resolved)


def company_count(database):
    result = subprocess.run(
        [RELATE, "--database", str(database), "--read-only", "--csv", "--noheader", "MATCH (c:Company) RETURN count(c)"],
        check=True, capture_output=True, text=True)
    return int(result.stdout.strip().strip('"'))


def store_info(database):
    path = Path(database).resolve()
    subset = path == SUBSET_STORE.resolve()
    info = {
        "label": "subset store (capped, the file the web page opens)" if subset else "full store",
        "path": display_path(path),
        "sha256": file_sha256(path),
        "bytes": path.stat().st_size,
        "snapshot_date": snapshot_date(),
        "subset": subset,
        "note": (
            f"This is the subset store. For the full store run `{FULL_STORE_COMMAND}` and use `./linkmap.rl` as the database in the command below."
            if subset else "This is the full store."
        ),
    }
    return info


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", default=str(SUBSET_STORE))
    parser.add_argument("--out")
    args = parser.parse_args()
    info = store_info(args.database)
    if info["subset"]:
        info["companies_in_subset"] = company_count(args.database)
        info["companies_in_full_store"] = company_count(FULL_STORE)
    text = json.dumps(info, indent=2) + "\n"
    if args.out:
        Path(args.out).write_text(text)
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
