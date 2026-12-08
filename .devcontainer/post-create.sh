#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
curl -sSfL https://relatedb.ai/install.sh | bash
relate --version | head -n 1
./setup.sh 13645992 > /tmp/linkmap_first_memo.txt 2>&1 || { cat /tmp/linkmap_first_memo.txt; exit 1; }
head -n 12 /tmp/linkmap_first_memo.txt
