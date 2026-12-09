#!/usr/bin/env bash
set -euo pipefail
export RELATE_MAX_ROWS=0

cd "$(dirname "$0")"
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

command -v python3 >/dev/null 2>&1 || { echo "python3 is required" >&2; exit 1; }
company_number="${1:-$(python3 -c "import json; print(json.load(open('facts/identity.json'))['demo_company']['number'])")}"

store_url="${LINKMAP_STORE_URL:-https://d1y65om90qxwqj.cloudfront.net/stores/linkmap.rl}"
store_sha=$(python3 -c "import json; print(json.load(open('results/store_info.json'))['sha256'])")
if [ ! -f linkmap.rl ]; then
  echo "downloading linkmap.rl from $store_url"
  curl -fSL --retry 3 -o linkmap.rl.part "$store_url"
  mv linkmap.rl.part linkmap.rl
fi
actual_sha=$( (sha256sum linkmap.rl 2>/dev/null || shasum -a 256 linkmap.rl) | cut -d' ' -f1)
if [ "$actual_sha" != "$store_sha" ]; then
  echo "linkmap.rl sha256 $actual_sha does not match results/store_info.json ($store_sha); delete it and run ./setup.sh again" >&2
  exit 1
fi

echo "relate: $("$relate_home/relate" --version | head -n 1)"
"$relate_home/relate" --database linkmap.rl --read-only --mode envelope \
  "MATCH (c:Company) RETURN count(c) AS companies" | python3 -c "import json,sys; print('companies in store:', json.loads(sys.stdin.readline())['rows'][0]['companies'])"
echo
python3 scripts/memo.py "$company_number"
