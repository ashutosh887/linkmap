import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crossborder_counts as cc
import ee_import

if __name__ == "__main__":
    registered = set(ee_import.load_register())
    cc.run("ee", "EE", "Estonian", "Estonia", ee_import.NUMBER_PATTERN, registered, cc.ROOT / "results/ee_counts.txt")
