#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.."
out=results/ci_gate_example.txt
{
  echo "LinkMap CI gate example: scripts/ci_gate.py on two committed CSVs against linkmap.rl, read-only"
  echo "command: bash scripts/ci_gate_example.sh"
  echo "exit codes: 0 clear (or not blocked, INCOMPLETE); 3 at least one blocked or listed (OFAC, UK or EU); 4 none blocked, at least one to review or not in the store; 2 usage; 1 store or relate failure"
  echo "verdicts: queries/ofac_50.cypher, uk_owned_or_controlled.cypher, eu_owned_or_controlled.cypher through scripts/sanctions_verdicts.py, the views the memo and the Portfolio page use; result labels as web/src/portfolio/report.ts riskOf"
  for csv in examples/ci_gate_companies.csv examples/ci_gate_clean.csv; do
    echo
    echo "\$ python3 scripts/ci_gate.py $csv"
    python3 scripts/ci_gate.py "$csv" 2>&1
    code=$?
    echo "\$ echo \$?"
    echo "$code"
  done
  echo
  echo "\$ python3 scripts/ci_gate.py examples/missing.csv"
  python3 scripts/ci_gate.py examples/missing.csv 2>&1
  code=$?
  echo "\$ echo \$?"
  echo "$code"
} > "$out"
cat "$out"
