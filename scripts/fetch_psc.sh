#!/usr/bin/env bash
set -euo pipefail
snapshot_date="${1:?snapshot date, for example 2026-12-01}"
parts="${2:-33}"
root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$root/data/raw" "$root/data/work"
for part in $(seq 1 "$parts"); do
  target="$root/data/work/psc_${part}.tsv"
  statements="$root/data/work/psc_stm_${part}.csv"
  [ -s "$target" ] && [ -s "$statements" ] && continue
  archive="$root/data/raw/psc_${part}.zip"
  curl -sSf --retry 3 -o "$archive" "https://download.companieshouse.gov.uk/psc-snapshot-${snapshot_date}_${part}of${parts}.zip"
  python3 "$root/scripts/extract_psc.py" "$archive" "$target.partial" "$statements.partial"
  mv "$statements.partial" "$statements"
  mv "$target.partial" "$target"
  rm "$archive"
  echo "part $part done"
done
