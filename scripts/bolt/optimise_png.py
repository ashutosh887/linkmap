import sys
from pathlib import Path

from PIL import Image

for path in map(Path, sys.argv[1:]):
    before = path.stat().st_size
    Image.open(path).convert("RGB").quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)
    print(f"{path.name}: {before // 1024} KB -> {path.stat().st_size // 1024} KB")
