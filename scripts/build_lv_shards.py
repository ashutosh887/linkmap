import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_shards

ROOT = Path(__file__).resolve().parent.parent
LV_STORE = ROOT / "data/work/linkmap-lv.rl"
DEFAULT_OUT = ROOT / "web/public/lv"
STATS_FILE = ROOT / "results/lv_shard_stats.txt"
EXTRA_BUDGET_BYTES = 30 * 1024 * 1024
VERCEL_SOURCE_CAP_BYTES = 100 * 1024 * 1024


def upload_set_bytes(exclude_lv):
    skipped_dirs = {"node_modules", "dist", "relate"}
    skipped_files = {"linkmap-web.rl", "linkmap-web.json.gz"}
    total = 0
    for folder, dirs, files in os.walk(ROOT / "web"):
        dirs[:] = [name for name in dirs if name not in skipped_dirs and not (exclude_lv and Path(folder, name) == ROOT / "web/public/lv")]
        total += sum((Path(folder) / name).stat().st_size for name in files if name not in skipped_files)
    for line in (ROOT / ".vercelignore").read_text().splitlines():
        if line.startswith("!results/") and (ROOT / line[1:]).exists():
            total += (ROOT / line[1:]).stat().st_size
    total += sum(path.stat().st_size for path in (ROOT / "queries").glob("*.cypher"))
    total += sum((ROOT / name).stat().st_size for name in ("vercel.json", "package.json", "package-lock.json") if (ROOT / name).exists())
    return total


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    parser.add_argument("--shard-companies", type=int, default=5000)
    args = parser.parse_args()
    build_shards.FULL_STORE = LV_STORE
    stats = build_shards.build(Path(args.out), True, args.shard_companies)
    stats["files_total"] = stats["shard_files"] + stats["name_files"]
    stats["bytes_total"] = stats["shard_bytes_total"] + stats["name_bytes"]
    stats["extra_budget_bytes"] = EXTRA_BUDGET_BYTES
    stats["fits_extra_budget"] = stats["bytes_total"] <= EXTRA_BUDGET_BYTES
    stats["upload_set_bytes_without_lv"] = upload_set_bytes(exclude_lv=True)
    stats["upload_set_bytes_with_lv"] = upload_set_bytes(exclude_lv=False)
    stats["vercel_cli_source_cap_bytes"] = VERCEL_SOURCE_CAP_BYTES
    stats["fits_vercel_cli_source_cap"] = stats["upload_set_bytes_with_lv"] <= VERCEL_SOURCE_CAP_BYTES
    lines = [f"{key}: {value}" for key, value in stats.items()]
    STATS_FILE.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
