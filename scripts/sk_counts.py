import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crossborder_counts as cc
import sk_import

if __name__ == "__main__":
    with sk_import.REGISTER_TSV.open(encoding="utf-8") as handle:
        registered = {row["number"] for row in csv.DictReader(handle, delimiter="\t")}
    cc.run("sk", "SK", "Slovak", "Slovakia", sk_import.NUMBER_PATTERN, registered, cc.ROOT / "results/sk_counts.txt")
