#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
PYTHON="${PYTHON:-python3}"
RELATE="${RELATE:-relate}"
export RELATE="$(command -v "$RELATE")"
export RELATE_MAX_ROWS=0
OUT="${1:-data/work/rebuild/linkmap.rl}"
STAGE="${STAGE:-data/work/rebuild}"
CONTRACTS_SINCE="${CONTRACTS_SINCE:-2024-01-01}"
FALLBACK_SINCE="${FALLBACK_SINCE:-2025-01-01}"
PARTS_DIR="${PARTS_DIR:-data/work/psc_1201}"
GITHUB_FILE_LIMIT=104857600
LOG="$STAGE/rebuild_store.log"

mkdir -p "$(dirname "$OUT")"
OUT_ABS="$(cd "$(dirname "$OUT")" && pwd)/$(basename "$OUT")"
for committed in linkmap.rl linkmap-global.rl linkmap-lv.rl; do
  if [ "$OUT_ABS" = "$ROOT/$committed" ]; then
    echo "refusing to write to the committed store $committed; build to a copy and swap it by hand" >&2
    exit 1
  fi
done

mkdir -p "$STAGE"
step() { echo "== $1 $(date -u +%FT%TZ)" | tee -a "$LOG"; }
need() {
  for path in "$@"; do
    [ -s "$path" ] || { echo "missing $path" >&2; return 1; }
  done
}

step "inputs"
ls "$PARTS_DIR"/psc_[0-9]*.tsv >/dev/null 2>&1 || { echo "no $PARTS_DIR/psc_N.tsv; extract the 33 snapshot parts with scripts/extract_psc.py <zip> <psc_N.tsv> <psc_stm_N.csv>" >&2; exit 1; }
ls "$PARTS_DIR"/psc_stm_*.csv >/dev/null 2>&1 || { echo "no $PARTS_DIR/psc_stm_N.csv; build_graph.py reads PSC statements from the folder of the parts" >&2; exit 1; }
ls data/work/psc_ceased_[0-9]*.tsv >/dev/null 2>&1 || { echo "no data/work/psc_ceased_N.tsv; run scripts/extract_psc.py on each snapshot part with a ceased target" >&2; exit 1; }
need data/work/company_names.csv || { echo "run scripts/fetch_company_names.sh" >&2; exit 1; }
[ -s data/work/sanctions.csv ] && [ -s data/work/sanction_ids.csv ] || "$PYTHON" scripts/build_sanctions.py
[ -s data/work/uk_sanctions.csv ] && [ -s data/work/uk_designations.csv ] || "$PYTHON" scripts/build_uk_sanctions.py
[ -s data/work/owner_countries.tsv ] || "$PYTHON" scripts/extract_owner_countries.py
need data/work/gleif/entities.tsv data/work/gleif/relationships.tsv || { echo "run scripts/gleif_join.py --rebuild to extract the GLEIF golden copy" >&2; exit 1; }
need data/work/contracts/award_suppliers.csv || { echo "run scripts/contracts_bulk_download.py, scripts/contracts_download.py and scripts/contracts_extract.py" >&2; exit 1; }

step "base: PSC graph, ceased stakes, indexes, person matching"
rm -f "$STAGE/base.rl"
"$PYTHON" scripts/build_graph.py --parts "$PARTS_DIR"/psc_[0-9]*.tsv --database "$STAGE/base.rl" --csv-dir "$STAGE/csv" --counts-file results/graph_counts.txt 2>&1 | grep -v '^{"progress' | tee -a "$LOG"

step "expand: EU list and GLEIF parents, then relate clone"
PYTHON="$PYTHON" RELATE="$RELATE" scripts/expand_store.sh "$STAGE/base.rl" "$STAGE/expanded.rl" 2>&1 | tee -a "$LOG"

step "contracts: awards from $CONTRACTS_SINCE without titles or names, then relate clone"
rm -f "$STAGE/contracts.rl"
"$PYTHON" scripts/contracts_import.py --source "$STAGE/expanded.rl" --target "$STAGE/contracts.rl" \
  --since "$CONTRACTS_SINCE" --without-title --without-names --results results/contracts_import_rebuild.txt 2>&1 | tee -a "$LOG"
bytes=$(stat -c %s "$STAGE/contracts.rl" 2>/dev/null || stat -f %z "$STAGE/contracts.rl")
if [ "$bytes" -ge "$GITHUB_FILE_LIMIT" ]; then
  echo "store with contracts from $CONTRACTS_SINCE is $bytes bytes, over $GITHUB_FILE_LIMIT; rebuilding with contracts from $FALLBACK_SINCE" | tee -a "$LOG"
  rm -f "$STAGE/contracts.rl"
  "$PYTHON" scripts/contracts_import.py --source "$STAGE/expanded.rl" --target "$STAGE/contracts.rl" \
    --since "$FALLBACK_SINCE" --without-title --without-names --results results/contracts_import_rebuild.txt 2>&1 | tee -a "$LOG"
  bytes=$(stat -c %s "$STAGE/contracts.rl" 2>/dev/null || stat -f %z "$STAGE/contracts.rl")
  [ "$bytes" -lt "$GITHUB_FILE_LIMIT" ] || { echo "still $bytes bytes, over the limit" >&2; exit 1; }
fi

step "guards: OFAC country conflicts, then common-name birth-month matches"
"$PYTHON" scripts/ofac_country_guard.py --database "$STAGE/contracts.rl" 2>&1 | tee -a "$LOG"
"$PYTHON" scripts/common_name_guard.py --database "$STAGE/contracts.rl" --parts "$PARTS_DIR/psc_[0-9]*.tsv" 2>&1 | tee -a "$LOG"

step "final"
mv "$STAGE/contracts.rl" "$OUT"
ls -l "$OUT" | tee -a "$LOG"
(sha256sum "$OUT" 2>/dev/null || shasum -a 256 "$OUT") | tee -a "$LOG"
