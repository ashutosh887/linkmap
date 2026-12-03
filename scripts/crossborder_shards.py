import argparse
import os
import sys
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_shards

ROOT = Path(__file__).resolve().parent.parent


def main(code):
    parser = argparse.ArgumentParser()
    parser.add_argument("--store", default=str(ROOT / f"data/work/linkmap-{code}.rl"))
    parser.add_argument("--out", default=str(ROOT / f"data/work/web_{code}"), help=f"web/public/{code} when wiring the site")
    parser.add_argument("--shard-companies", type=int, default=5000)
    args = parser.parse_args()
    build_shards.FULL_STORE = Path(args.store)
    stats = build_shards.build(Path(args.out), True, args.shard_companies)
    stats["files_total"] = stats["shard_files"] + stats["name_files"]
    stats["bytes_total"] = stats["shard_bytes_total"] + stats["name_bytes"]
    lines = [f"command: python3 scripts/{code}_build_shards.py --out {Path(args.out).resolve().relative_to(ROOT)}", f"store: {Path(args.store).resolve().relative_to(ROOT)}"] + [f"{key}: {value}" for key, value in stats.items()]
    (ROOT / f"results/{code}_shard_stats.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
