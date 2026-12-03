import base64
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import nbformat
from nbclient import NotebookClient

ROOT = Path(__file__).resolve().parents[1]
NOTEBOOK = ROOT / "notebooks" / "linkmap_tour.ipynb"
SHOTS = ROOT / "assets" / "notebook"
OUT = ROOT / "results" / "notebook_check.txt"
NAMES = ["robinbest-ofac-path", "dental-care-chain", "clarion-14-company-loop"]
SHOOT = """
const { chromium } = require(process.env.PLAYWRIGHT);
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 580 }, deviceScaleFactor: 1 });
  for (const [html, png] of JSON.parse(process.env.JOBS)) {
    await page.goto('file://' + html);
    await page.waitForTimeout(4000);
    await page.screenshot({ path: png });
  }
  await browser.close();
})();
"""
EXPECTED = [
    ("label counts", 1, "Company"),
    ("OFAC verdict on 02873779", 3, "THE WILLETT HOTEL LIMITED"),
    ("dental chain size", 6, "behind 32 Dental Care"),
    ("SCC finds every Cypher loop company", 8, "all found: True"),
    ("largest loop", 9, "CLARION EVENTS LIMITED"),
    ("what-if rolls back", 11, "screening after rollback equals screening before: True"),
]


def text_of(cell):
    parts = []
    for output in cell.get("outputs", []):
        parts.append(output.get("text", ""))
        parts.append(output.get("data", {}).get("text/plain", ""))
        parts.append(output.get("data", {}).get("text/html", "")[:20000])
    return "".join(parts)


def main():
    notebook = nbformat.read(NOTEBOOK, as_version=4)
    started = time.time()
    NotebookClient(notebook, timeout=1800, kernel_name="python3", resources={"metadata": {"path": str(NOTEBOOK.parent)}}).execute()
    seconds = time.time() - started
    lines = [f"notebook: {NOTEBOOK.relative_to(ROOT)}", f"executed with nbclient in {seconds:.0f} s, {len(notebook.cells)} cells", ""]
    failed = 0
    for name, index, needle in EXPECTED:
        ok = needle in text_of(notebook.cells[index])
        failed += not ok
        lines.append(f"{'PASS' if ok else 'FAIL'} {name}: cell {index} contains {needle!r}")
    for cell in notebook.cells:
        for output in cell.get("outputs", []):
            text = output.get("text", "")
            if text:
                lines.append("  | " + text.strip().replace("\n", "\n  | "))

    SHOTS.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="linkmap-nb-"))
    jobs, renders = [], []
    for cell in notebook.cells:
        for output in cell.get("outputs", []):
            html = output.get("data", {}).get("text/html", "")
            if "NVL" in html or "nvl" in html:
                renders.append(output)
    for name, output in zip(NAMES, renders):
        page = work / f"{name}.html"
        page.write_text("<!doctype html><html><body style='margin:0;background:#fff'>" + output["data"]["text/html"] + "</body></html>")
        jobs.append([str(page), str(SHOTS / f"{name}.png")])
    env = {**os.environ, "JOBS": json.dumps(jobs), "PLAYWRIGHT": str(ROOT / "web" / "node_modules" / "playwright")}
    subprocess.run(["node", "-e", SHOOT], env=env, check=True)
    subprocess.run([sys.executable, str(ROOT / "scripts" / "bolt" / "optimise_png.py"), *[png for _, png in jobs]], check=False)
    for (_, png), output in zip(jobs, renders):
        relative = Path(png).relative_to(ROOT)
        output["data"] = {"image/png": base64.b64encode(Path(png).read_bytes()).decode(),
                          "text/plain": f"neo4j-viz render saved as {relative}; run the notebook to pan and zoom"}
        output["metadata"] = {}
    lines.append("")
    lines.append(f"neo4j-viz renders: {len(renders)}, saved as pictures: " + ", ".join(str(Path(png).relative_to(ROOT)) for _, png in jobs))
    lines.append("the committed notebook keeps the pictures, not the interactive NVL bundle (neo4j-viz is GPLv3; run the notebook to get the live view)")
    lines.append(f"checks: {len(EXPECTED) - failed} of {len(EXPECTED)} passed")
    nbformat.write(notebook, NOTEBOOK)
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
