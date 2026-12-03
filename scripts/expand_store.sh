#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
PYTHON="${PYTHON:-python3}"
RELATE="${RELATE:-relate}"
BASE="${1:-data/work/linkmap_pre_expansion_3dec.rl}"
OUT="${2:-linkmap.rl}"
WORK="data/work/expand"
REGIMES="${REGIMES:-eu}"

mkdir -p "$WORK"
rm -f "$WORK/regimes.rl" "$WORK/gleif.rl" "$WORK/compact.rl"
"$PYTHON" scripts/build_eu_un_sanctions.py
"$PYTHON" scripts/write_regime_queries.py
if [ "$REGIMES" = "eu" ]; then COUNTS="results/regime_join_counts.txt"; else COUNTS="results/regime_join_counts_with_un.txt"; fi
"$PYTHON" scripts/add_regimes.py --source "$BASE" --target "$WORK/regimes.rl" --regimes "$REGIMES" --counts-file "$COUNTS"
(cd scripts && "$PYTHON" add_gleif.py --source "../$WORK/regimes.rl" --target "../$WORK/gleif.rl")
"$RELATE" clone "$WORK/gleif.rl" "$WORK/compact.rl"
mv "$WORK/compact.rl" "$OUT"
ls -l "$OUT"
