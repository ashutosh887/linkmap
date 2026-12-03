#!/usr/bin/env bash
set -euo pipefail
export RELATE_MAX_ROWS=0

cd "$(dirname "$0")"
company_number="${1:-00186222}"
relate_home="$HOME/.local/bin"

if ! command -v relate >/dev/null 2>&1 && [ ! -x "$relate_home/relate" ]; then
  echo "relate not found. Install it with:" >&2
  echo "  curl -sSfL https://relatedb.ai/install.sh | bash" >&2
  exit 1
fi

if [ ! -x "$relate_home/relate" ]; then
  mkdir -p "$relate_home"
  ln -s "$(command -v relate)" "$relate_home/relate"
fi

if [ ! -f linkmap.rl ]; then
  echo "linkmap.rl is missing. Clone the full repository, or rebuild it with scripts/build_graph.py." >&2
  exit 1
fi

command -v python3 >/dev/null 2>&1 || { echo "python3 is required" >&2; exit 1; }

echo "relate: $("$relate_home/relate" --version | head -n 1)"
"$relate_home/relate" --database linkmap.rl --read-only --mode envelope \
  "MATCH (c:Company) RETURN count(c) AS companies" | python3 -c "import json,sys; print('companies in store:', json.loads(sys.stdin.readline())['rows'][0]['companies'])"
echo
python3 scripts/memo.py "$company_number"
