#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
curl -sSfL https://relatedb.ai/install.sh | bash
relate --version | head -n 1
demo_company=$(python3 -c "import json; print(json.load(open('facts/identity.json'))['demo_company']['number'])")
./setup.sh "$demo_company" > /tmp/linkmap_first_memo.txt 2>&1 || { cat /tmp/linkmap_first_memo.txt; exit 1; }
head -n 12 /tmp/linkmap_first_memo.txt
