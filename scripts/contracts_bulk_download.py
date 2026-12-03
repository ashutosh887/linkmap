import argparse
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "contracts" / "bulk"
REGISTRY = "https://data.open-contracting.org/en/publication/{}/download?name={}.jsonl.gz"
PUBLICATIONS = {"cf": (128, range(2016, 2027)), "fts": (41, range(2021, 2027))}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sources", nargs="+", default=["cf", "fts"])
    args = parser.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    log = RAW / "download.log"
    for source in args.sources:
        publication, years = PUBLICATIONS[source]
        for year in sorted(years, reverse=True):
            target = RAW / f"{source}_{year}.jsonl.gz"
            done = target.with_name(target.name + ".done")
            if done.exists():
                continue
            url = REGISTRY.format(publication, year)
            started = time.time()
            subprocess.run(["curl", "-sSL", "--retry", "5", "--retry-delay", "10", "-C", "-", "-A", "linkmap-contracts/1.0", "-o", str(target), url], check=True)
            subprocess.run(["gzip", "-t", str(target)], check=True)
            done.write_text(url + "\n")
            with log.open("a") as handle:
                handle.write(f"{time.strftime('%H:%M:%S')} {source} {year}: {target.stat().st_size:,} bytes in {time.time() - started:.0f}s from {url}\n")


if __name__ == "__main__":
    main()
