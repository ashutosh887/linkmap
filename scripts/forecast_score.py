import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from forecast_lists import fetch_lists, named_in

ROOT = Path(__file__).resolve().parent.parent
LIST_NAMES = {"ofac": "OFAC SDN", "uk": "UK Sanctions List", "eu": "EU consolidated list"}


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_forecast(path):
    lines = path.read_text().splitlines()
    columns = lines[0].split("\t")
    return [dict(zip(columns, line.split("\t"))) for line in lines[1:]]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("forecast_dir", type=Path, nargs="?", default=ROOT / "forecast" / "2026-12-08")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "forecast_score.txt")
    args = parser.parse_args()
    manifest = json.loads((args.forecast_dir / "manifest.json").read_text())
    tsv, baseline_path = args.forecast_dir / "forecast.tsv", args.forecast_dir / "list_baseline.json"
    intact = sha256(tsv) == manifest["forecast_tsv_sha256"] and sha256(baseline_path) == manifest["list_baseline_sha256"]
    baseline = {name: set(ids) for name, ids in json.loads(baseline_path.read_text()).items()}
    rows = read_forecast(tsv)
    lists = fetch_lists()
    added = {name: lists["ids"][name] - baseline.get(name, set()) for name in LIST_NAMES}
    removed = {name: baseline.get(name, set()) - lists["ids"][name] for name in LIST_NAMES}
    new_entries = {f"{name}:{entry}" for name, entries in added.items() for entry in entries}
    hits = [(row, found) for row in rows if (found := named_in(row, lists, only=new_entries))]
    scored_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    lines = [
        f"forecast: {args.forecast_dir.relative_to(ROOT)}, frozen {manifest['frozen_at_utc']} UTC, {len(rows)} companies",
        f"files intact (sha256 against manifest.json): {'yes' if intact else 'NO'}",
        f"scored: {scored_at}; lists now: UK generated {lists['meta']['uk']['date_generated']}, EU generated {lists['meta']['eu']['generation_date']}",
        "claim: " + manifest["claim"],
        "",
    ]
    for name, label in LIST_NAMES.items():
        lines.append(f"{label}: {len(added[name])} entries added since the freeze, {len(removed[name])} removed")
    lines += ["", f"hits: {len(hits)} of {len(rows)} forecast companies named by a list entry added after the freeze"]
    for row, found in hits:
        lines.append(f"    {row['register']} {row['id']} {row['name']}: {', '.join(found)}")
    by_register = {}
    for row in rows:
        by_register.setdefault(row["register"], [0, 0])[0] += 1
    for row, _ in hits:
        by_register[row["register"]][1] += 1
    lines += ["", "by register (forecast, hits): " + ", ".join(f"{k} {v[0]}, {v[1]}" for k, v in sorted(by_register.items()))]
    lines.append("a hit is a match on a list entry added after the freeze: exact normalised entity name (2 or more tokens), "
                 "a UK company number in the entry, or an LEI quoted in an OFAC entry")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    return 0 if intact else 1


if __name__ == "__main__":
    sys.exit(main())
