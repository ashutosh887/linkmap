# Reproduce LinkMap

Time to the first result: about 2 minutes. Time to the full default check: about 5 minutes.

## 1. Install Relate

```
curl -sSfL https://relatedb.ai/install.sh | bash
relate --version
```

The installer puts `relate` in `~/.local/bin`. Add that folder to `PATH` if the shell does not find it. Tested with Relate v1.5.0.

## 2. Clone and query the store

```
git clone https://github.com/ashutosh887/linkmap.git
cd linkmap
relate --database ./linkmap.rl --read-only --mode envelope "MATCH (n:Company) RETURN count(n) AS companies"
```

The store is the single file `linkmap.rl` at the repo root. The query returns `1011235` companies. The store opens read-only, so nothing is changed.

Node and edge counts by label and type:

```
relate --database ./linkmap.rl --read-only --mode jsonl "MATCH (n) RETURN labels(n)[0] AS l, count(n) AS n ORDER BY l"
relate --database ./linkmap.rl --read-only --mode jsonl "MATCH ()-[r]->() RETURN type(r) AS t, count(r) AS n ORDER BY t"
```

## Rebuild the EU and GLEIF layers

`linkmap.rl` is the PSC build (`scripts/build_graph.py`) plus one step that adds the EU sanctions list and the GLEIF parents to a copy and compacts it:

```
PYTHON=python3 scripts/expand_store.sh linkmap.rl linkmap.rl
```

It needs the `relate-db` Python driver, the EU XML (downloaded on first run), the UN XML, and the GLEIF files in `data/work/gleif/` (see `scripts/gleif_join.py`). It takes about a minute. Counts go to `results/eu_un_sanctions_counts.txt`, `results/regime_join_counts.txt` and `results/gleif_layer_counts.txt`. `REGIMES=eu,un` adds the UN list to a local store; the committed store leaves it out because of the UN terms of use (`data/LICENCES.md`).

## 3. Run every cheap check

```
PYTHON=python3 scripts/verify_all.sh
```

Needs Node 20 or later, `curl` and Python 3. The script installs the web dependencies with `npm ci` if they are missing. It prints one PASS, FAIL or SKIP line per step and writes the same lines to `results/verify_all.txt`. It exits non-zero if any step fails.

Steps, in order:

1. relate is installed
2. store opens read-only
3. store sha256 matches `results/store_info.json`
4. node and edge counts match the expected numbers
5. `scripts/ofac50.py --all` reproduces `results/ofac50_counts.txt`
6. `scripts/what_if_check.py` agrees on 8 of 8 parties with a clean rollback
7. `scripts/ownership_rings.py` reproduces the ownership loop counts
8. `scripts/four_regimes.py` reproduces `results/four_regime_counts.txt` and `results/four_regime_verdicts.tsv`
9. the store holds 3,108 UK LEIs with a GLEIF parent absent from the PSC chain
10. `scripts/independent_walk.py` finds 0 disagreements (skipped when `data/raw/psc_snapshot_2026-12-01` is absent, because the raw data is not in git)
11. web typecheck with `npx tsc -b --noEmit`
12. web link check
13. a local dev server on port 5311, then `badge_check` and `interaction_check` against it

The server is stopped when the script exits.

Slow steps (`scripts/web_store_parity.py`, about 15 minutes) run only with:

```
PYTHON=python3 scripts/verify_all.sh --full
```

The scripts need Python 3 only to call the `relate` binary and to read files. If a script cannot import the `relate` driver, point `PYTHON` at an environment that has it.

## 4. Run the web app locally

```
cd web
npm ci
node scripts/dev_raw_gz.mjs 5311
```

Open http://127.0.0.1:5311/ and try company `01544410`.
