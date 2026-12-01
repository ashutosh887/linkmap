#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
base="https://download.companieshouse.gov.uk"
target="$root/data/work/company_names.csv"
mkdir -p "$root/data/raw" "$root/data/work"
[ -s "$target" ] && { echo "exists: $target"; exit 0; }

link="${1:-}"
if [ -z "$link" ]; then
  link="$(curl -sSL --retry 3 "$base/en_output.html" | grep -o 'BasicCompanyDataAsOneFile-[0-9-]*\.zip' | sort -u | tail -1 || true)"
fi
if [ -z "$link" ]; then
  for back in 0 1 2 3 4 5 6; do
    candidate="BasicCompanyDataAsOneFile-$(date -v-"${back}"m +%Y-%m-01 2>/dev/null || date -d "-${back} month" +%Y-%m-01).zip"
    if curl -sSfI "$base/$candidate" >/dev/null 2>&1; then link="$candidate"; break; fi
  done
fi
[ -n "$link" ] || { echo "no BasicCompanyData link found at $base/en_output.html" >&2; exit 1; }

archive="$root/data/raw/$link"
echo "downloading $base/$link"
curl -sSf --retry 3 -o "$archive" "$base/$link"
python3 "$root/scripts/extract_company_names.py" "$archive" "$target.partial"
mv "$target.partial" "$target"
rm "$archive"
echo "$link" > "$root/data/work/company_names.source"
