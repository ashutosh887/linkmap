import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crossborder_web_parity

if __name__ == "__main__":
    crossborder_web_parity.main("sk", "SK", "Slovakia", "tabak invest", "45946892")
