#!/usr/bin/env bash
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PYTHON="${PYTHON:-python3}"
RELATE="${RELATE:-relate}"
export RELATE
PORT=5311
FULL=0
REPORT="$ROOT/results/verify_all.txt"
WORK="$(mktemp -d)"
SERVER_PID=""
FAILED=0
PASSED=0
SKIPPED=0

for argument in "$@"; do
  case "$argument" in
    --full) FULL=1 ;;
    *) echo "usage: scripts/verify_all.sh [--full]" >&2; exit 2 ;;
  esac
done

cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null
    wait "$SERVER_PID" 2>/dev/null
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT

: > "$REPORT"
emit() {
  echo "$1" | sed -e "s#$ROOT/##g" -e "s#$HOME#~#g" | tee -a "$REPORT"
}

step() {
  local name="$1"
  shift
  local log="$WORK/$(echo "$name" | tr -c 'A-Za-z0-9\n' '_').log"
  local started=$SECONDS
  "$@" > "$log" 2>&1
  local code=$?
  local took=$((SECONDS - started))
  if [ "$code" -eq 0 ]; then
    PASSED=$((PASSED + 1))
    emit "PASS $name (${took}s)"
  else
    FAILED=$((FAILED + 1))
    emit "FAIL $name (${took}s, exit $code)"
    tail -n 15 "$log" | sed -e 's/^/     /' -e "s#$ROOT/##g" -e "s#$HOME#~#g" | tee -a "$REPORT"
  fi
}

skip() {
  SKIPPED=$((SKIPPED + 1))
  emit "SKIP $1 ($2)"
}

query() {
  "$RELATE" --database "$ROOT/linkmap.rl" --read-only --mode jsonl --timeout 600000 "$1"
}

check_store_opens() {
  query "RETURN 1 AS ok" | grep -q '"ok":1'
}

check_expected_counts() {
  local nodes edges
  nodes="$(query "MATCH (n) RETURN labels(n)[0] AS l, count(n) AS n ORDER BY l" | tr -d '\n')"
  edges="$(query "MATCH ()-[r]->() RETURN type(r) AS t, count(r) AS n ORDER BY t" | tr -d '\n')"
  local expected_nodes='{"l":"Award","n":60180}{"l":"Buyer","n":5405}{"l":"Company","n":1013613}{"l":"EUDesignated","n":6303}{"l":"Flag","n":28}{"l":"LegalEntity","n":11282}{"l":"ListedName","n":25931}{"l":"Person","n":328182}{"l":"Sanctioned","n":17717}{"l":"UKDesignated","n":5764}'
  local expected_edges='{"t":"AWARDED","n":60180}{"t":"AWARDED_TO","n":81176}{"t":"CONSOLIDATES","n":14671}{"t":"CONTROLS","n":175471}{"t":"EU_LISTED_AS","n":60}{"t":"HAS_FLAG","n":23636}{"t":"HAS_LEI","n":9180}{"t":"LISTED_AS","n":138}{"t":"OWNED","n":652}{"t":"OWNS","n":1028623}{"t":"UK_LISTED_AS","n":77}'
  [ "$nodes" = "$expected_nodes" ] || { echo "nodes differ: $nodes"; return 1; }
  [ "$edges" = "$expected_edges" ] || { echo "edges differ: $edges"; return 1; }
}

check_store_hash() {
  local expected actual
  expected="$("$PYTHON" -c "import json;print(json.load(open('results/store_info.json'))['sha256'])")"
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum linkmap.rl | cut -d' ' -f1)"
  else
    actual="$(shasum -a 256 linkmap.rl | cut -d' ' -f1)"
  fi
  [ "$expected" = "$actual" ] || { echo "expected $expected, got $actual"; return 1; }
}

check_ofac50() {
  "$PYTHON" scripts/ofac50.py --all --counts-file "$WORK/ofac50_counts.txt" --weak-file "$WORK/sanctions_weak_matches.txt" >/dev/null &&
    diff "$ROOT/results/ofac50_counts.txt" "$WORK/ofac50_counts.txt" &&
    diff "$ROOT/results/sanctions_weak_matches.txt" "$WORK/sanctions_weak_matches.txt"
}

check_what_if() {
  cp results/what_if_check.txt "$WORK/what_if_before.txt"
  "$PYTHON" scripts/what_if_check.py > "$WORK/what_if_out.txt" &&
    grep -q "agree with a clean rollback: 8 of 8" "$WORK/what_if_out.txt" &&
    diff "$WORK/what_if_before.txt" results/what_if_check.txt
}

has_modules() {
  "$PYTHON" -c "import $1" > /dev/null 2>&1
}

check_saved_queries() {
  "$PYTHON" scripts/bolt/saved_queries_check.py > /dev/null &&
    grep -Eq "^passed: ([0-9]+) of \1 runnable queries$" results/saved_queries_check.txt &&
    ! grep -q "^FAIL" results/saved_queries_check.txt
}

check_notebook() {
  "$PYTHON" scripts/notebook_check.py > /dev/null &&
    grep -Eq "^checks: ([0-9]+) of \1 passed$" results/notebook_check.txt
}

check_graph_algorithms() {
  cp results/graph_algorithms.txt "$WORK/graph_algorithms_before.txt"
  cp results/graph_algorithms_groups.tsv "$WORK/graph_algorithms_groups_before.tsv"
  "$PYTHON" scripts/graph_algorithms.py > /dev/null &&
    diff <(grep -Ev "time:| in [0-9.]+ s$" "$WORK/graph_algorithms_before.txt") <(grep -Ev "time:| in [0-9.]+ s$" results/graph_algorithms.txt) &&
    diff "$WORK/graph_algorithms_groups_before.tsv" results/graph_algorithms_groups.tsv
  local code=$?
  cp "$WORK/graph_algorithms_before.txt" results/graph_algorithms.txt
  return $code
}

check_ownership_rings() {
  cp results/ownership_rings.txt "$WORK/rings_before.txt"
  cp results/ownership_rings.tsv "$WORK/rings_before.tsv"
  "$PYTHON" scripts/ownership_rings.py > /dev/null &&
    grep -q "^loops in all: 389, on 759 distinct companies" results/ownership_rings.txt &&
    diff "$WORK/rings_before.txt" results/ownership_rings.txt &&
    diff "$WORK/rings_before.tsv" results/ownership_rings.tsv
}

check_four_regimes() {
  (cd scripts && "$PYTHON" four_regimes.py --counts-file "$WORK/four_regime_counts.txt" --tsv-file "$WORK/four_regime_verdicts.tsv" > /dev/null) &&
    diff <(grep -v '^seconds:' "$ROOT/results/four_regime_counts.txt") <(grep -v '^seconds:' "$WORK/four_regime_counts.txt") &&
    diff "$ROOT/results/four_regime_verdicts.tsv" "$WORK/four_regime_verdicts.tsv"
}

check_gleif_layer() {
  query "MATCH (:LegalEntity)-[r:CONSOLIDATES {in_psc_chain: 'absent'}]->(e:LegalEntity)<-[:HAS_LEI]-(:Company) RETURN count(DISTINCT e) AS n" | grep -q '"n":3101'
}

check_independent_walk() {
  "$PYTHON" scripts/independent_walk.py --output "$WORK/independent_walk.txt" > /dev/null &&
    grep -q "disagreements: 0 in the" "$WORK/independent_walk.txt"
}

install_web() {
  [ -d web/node_modules ] || (cd web && npm ci)
}

check_typecheck() {
  (cd web && npx tsc -b --noEmit)
}

check_links() {
  cp results/web_link_check.txt "$WORK/link_before.txt" 2>/dev/null
  node web/scripts/link_check.mjs
}

start_dev_server() {
  node web/scripts/dev_raw_gz.mjs "$PORT" > "$WORK/dev_server.log" 2>&1 &
  SERVER_PID=$!
  for _ in $(seq 1 60); do
    if curl -sf "http://127.0.0.1:$PORT/" > /dev/null; then return 0; fi
    kill -0 "$SERVER_PID" 2>/dev/null || { cat "$WORK/dev_server.log"; return 1; }
    sleep 1
  done
  cat "$WORK/dev_server.log"
  return 1
}

check_badges() {
  (cd web && node scripts/badge_check.mjs "http://127.0.0.1:$PORT/") && ! grep -q "^FAIL" "$ROOT/results/badge_check.txt"
}

check_rule_fixture() {
  (cd scripts && "$PYTHON" rule_fixture_check.py --output "$WORK/ofac_faq401_check.txt" > /dev/null) &&
    diff "$ROOT/results/ofac_faq401_check.txt" "$WORK/ofac_faq401_check.txt"
}

check_cypher_gate() {
  "$PYTHON" scripts/cypher_gate.py >/dev/null &&
    grep -Eq "^([0-9]+) of \1 passed$" results/cypher_gate.txt &&
    grep -q "^negative controls: 3 of 3 rejected$" results/cypher_gate.txt
}

check_interactions() {
  (cd web && LINKMAP_URL="http://127.0.0.1:$PORT/" node scripts/interaction_check.mjs)
}

emit "verify_all: LinkMap, $(date -u +%Y-%m-%dT%H:%M:%SZ), python=$PYTHON, relate=$("$RELATE" --version 2>&1 | head -1), full=$FULL"

check_explain_gate() {
  bash scripts/relate_fixture.sh "$WORK/fixture" > /dev/null &&
    "$PYTHON" scripts/explain_gate.py --fixture "$WORK/fixture" --output "$WORK/explain_gate.txt"
}

check_country_stores() {
  local store expected got
  for pair in lv:171791 ee:331367 sk:411651; do
    store="${pair%%:*}"; expected="${pair##*:}"
    got="$("$RELATE" --database "$ROOT/linkmap-$store.rl" --read-only --mode jsonl "MATCH (n:Company) RETURN count(n) AS n" | tr -d '\n')"
    [ "$got" = "{\"n\":$expected}" ] || { echo "linkmap-$store.rl: $got, expected $expected"; return 1; }
  done
}

check_agent_tools() {
  "$AGENT_PYTHON" scripts/agent_ab_mcp_check.py > /dev/null &&
    grep -Eq "failures:? 0" results/agent_ab_mcp_check.txt
}

check_agent_oracle() {
  "$AGENT_PYTHON" scripts/agent_ab_run.py --dry-run --python "$AGENT_PYTHON" > /dev/null &&
    grep -q "60 of 60" results/agent_ab_dryrun.txt
}

step "relate installed" command -v "$RELATE"
step "store opens read-only" check_store_opens
step "store sha256 matches results/store_info.json" check_store_hash
step "expected node and edge counts" check_expected_counts
step "ofac50 counts reproduce results/ofac50_counts.txt" check_ofac50
step "cypher_gate: every query and recipe parses, reads only, is bounded" check_cypher_gate
step "rule fixture: OFAC FAQ 398/399/401, OFSI 4.1 and EU para 63 cases agree in Python and Cypher" check_rule_fixture
if has_modules relate; then
  step "what_if_check: 8 of 8 agree, clean rollback" check_what_if
else
  skip "what_if_check" "the relate Python driver is not installed for $PYTHON; pip install relate-db, or set PYTHON"
fi
step "ownership_rings counts reproduce" check_ownership_rings
step "four_regimes counts reproduce results/four_regime_counts.txt" check_four_regimes
step "GLEIF layer: 3101 UK LEIs with a declared parent absent from the PSC chain" check_gleif_layer
step "saved Neo4j Browser queries all run read-only" check_saved_queries
step "EXPLAIN gate on schema fixtures: every statement plans read-only, negative controls rejected" check_explain_gate
step "Latvia, Estonia and Slovakia stores open with their company counts" check_country_stores


if [ -d data/raw/psc_snapshot_2026-12-01 ]; then
  step "independent_walk: 0 disagreements" check_independent_walk
else
  skip "independent_walk" "needs data/raw/psc_snapshot_2026-12-01, which is not in git"
fi

step "web install" install_web
step "web typecheck (tsc -b --noEmit)" check_typecheck
step "web link check" check_links

if [ -d web/node_modules/playwright ]; then
  step "dev server on port $PORT" start_dev_server
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    step "badge_check" check_badges
    step "interaction_check" check_interactions
  else
    skip "badge_check" "dev server did not start"
    skip "interaction_check" "dev server did not start"
  fi
else
  skip "badge_check and interaction_check" "playwright not installed in web/node_modules"
fi

if [ "$FULL" -eq 1 ]; then
  if has_modules "relate, nbformat, nbclient, neo4j_viz"; then
    step "notebook_check: the relate-db notebook runs and every expected output appears (rewrites the notebook and its pictures)" check_notebook
  else
    skip "notebook_check" "needs relate-db, nbclient and neo4j-viz for $PYTHON (pip install -r notebooks/requirements.txt)"
  fi
  AGENT_PYTHON="${AGENT_PYTHON:-$PYTHON}"
  if "$AGENT_PYTHON" -c "import mcp, relate" > /dev/null 2>&1; then
    step "agent tools: MCP handshake and one call to each of the 10 tools" check_agent_tools
    step "agent A/B oracle: the graph tools answer 60 of 60 against the raw-file key" check_agent_oracle
  else
    skip "agent tools" "needs Python 3.10+ with agent/server/requirements.txt; set AGENT_PYTHON"
  fi
  if has_modules "relate, networkx"; then
    step "graph_algorithms reproduce results/graph_algorithms.txt" check_graph_algorithms
  else
    skip "graph_algorithms" "needs relate-db and networkx for $PYTHON"
  fi
else
  skip "full-only steps" "run with --full"
fi

emit "passed $PASSED, failed $FAILED, skipped $SKIPPED"
[ "$FAILED" -eq 0 ]
