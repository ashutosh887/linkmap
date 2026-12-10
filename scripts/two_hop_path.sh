#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
query="MATCH p = (c:Company {number: '11305710'})<-[:OWNS*1..4]-(o:Person)-[:UK_LISTED_AS]->(d:UKDesignated) RETURN [n IN reverse(nodes(p))[1..] | n.name] AS chain, [r IN reverse(relationships(p))[1..] | toString(r.shares_lo) + '-' + toString(r.shares_hi) + '%'] AS stakes, d.name AS uk_list_entry"
{
  echo "relate $(relate --version 2>&1 | grep -o '[0-9][0-9.]*' | head -1), $(date -u +%Y-%m-%d), scripts/two_hop_path.sh"
  echo "\$ relate --database ./linkmap.rl --read-only --mode table \"$query\""
  relate --database ./linkmap.rl --read-only --mode table "$query"
} > results/two_hop_path.txt
cat results/two_hop_path.txt
