import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crossborder_web_parity

if __name__ == "__main__":
    crossborder_web_parity.main("ee", "EE", "Estonia", "virmavia", "14720672")
