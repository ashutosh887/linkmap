# Latvia: a second register with real percentages

LinkMap's UK graph reads ownership from the PSC register, which gives bands (25-50%, 50-75%, 75-100%). Latvia's Enterprise Register publishes every SIA (limited company) member with the number of shares and their nominal value. LinkMap turns that into an exact percentage per owner, so the OFAC 50% rule and the EU test run on exact holdings.

## Why Latvia

`scripts/second_register_evaluate.py` probes seven free sources and scores them on licence, freshness, percentages, bulk access and person identifiers. Output: `results/second_register_evaluation.txt`. Latvia scored 46 of 50 and Estonia 42. Denmark needs a registered CVR user. France closed RBE access. Norway's shareholder register is not an open bulk file. Slovakia's RPVS has no percentages.

- **Licence:** CC0 1.0 on data.gov.lv for all three files. Redistribution needs no attribution.
- **Freshness:** the files are regenerated daily. The import used the 2026-12-02 files; their SHA-256 hashes are in `results/lv_import_counts.txt`.
- **Files:** `members.csv` (shareholders of SIAs), `beneficial_owners.csv` (declared beneficial owners, no percentage) and `register.csv` (names and status of every legal entity).

## Build and run

```sh
python scripts/import_lv.py          # downloads to data/raw/lv/ if missing, rebuilds data/work/linkmap-lv.rl
python scripts/lv_counts.py          # writes results/lv_counts.txt, results/lv_four_regime_counts.txt and the verdict TSV
relate --database data/work/linkmap-lv.rl --read-only --param 'number="40103836713"' "$(cat queries/ofac_50.cypher)"
```

The importer deletes and rebuilds the store each run, so a rerun ends in the same state. It needs the list files the UK build already writes (`data/work/sanctions.csv`, `uk_sanctions.csv`, `uk_designations.csv`, `eu_sanctions.csv`, `eu_designations.csv`, `eu_births.csv`) and `data/raw/add.csv`, `sdn.csv`, the UK Sanctions List XML and the EU XML. `lv_counts.py` runs the queries as committed at `HEAD` by default (`--queries-ref worktree` uses the working copy).

## Schema (same labels and properties as the UK store)

- `Company {number, name, status, external, jurisdiction}`. `number` is the 11-digit Latvian code. A foreign corporate shareholder has no Latvian number, so it gets `LVX` plus a hash of its normalised name, `external: true` and `jurisdiction: 'foreign'`.
- `Person {key, name, birth_year, birth_month, nationality, residence}`. The birth day, month and two-digit year come from the masked personal code (`ddmmyy-*****`). The year is set only when `yy` is greater than 26, since the century digit is masked. New-format codes (starting `32`) carry no birth date.
- `OWNS {pct, shares_lo, shares_hi, notified_on, basis}`. `pct` is the owner's nominal capital divided by the company's total, with LVL converted to EUR at the fixed rate 0.702804 when a company mixes currencies. `shares_lo` is the floor and `shares_hi` the ceiling of `pct`, so the UK queries' band arithmetic still works and stays conservative.
- `BENEFICIAL_OWNER {registered_on}`: a declared beneficial owner from `beneficial_owners.csv`. Latvia defines one as an owner of more than 25% or a controller, so these edges never feed a 50% verdict. They are reported as leads.
- `Sanctioned`, `UKDesignated` and `EUDesignated` nodes, with `LISTED_AS`, `UK_LISTED_AS` and `EU_LISTED_AS` edges carrying the UK store's properties (`method, normalised_name, confidence, candidates, alias_only, exact_id, match_strength, country_conflict`).

## Matching

The importer uses the UK build's rules: `normalise()` from `build_sanctions.py`, `person_normalised()` and `person_key()` from `build_graph.py`, and `person_strength()` from `add_regimes.py`. Latvia adds four rules:

- Registration numbers: an 11-digit number followed by `(Latvia)` in OFAC remarks, 11-digit numbers in UK designations that name Latvia, and EU identifications coded `LV`. A number counts only if it is in `register.csv`. OFAC yields 7 numbers, of which 6 are in the register; UK and EU yield none.
- Company names: diacritics are folded on both sides, and Latvian legal forms (SIA, AS, "Sabiedrība ar ierobežotu atbildību", ...) are dropped. The register's name inside the quotes is matched first.
- A name match from a Latvian-registered company is dropped when the list entry's address countries exclude Latvia, or when it has no address and every list name carries a foreign legal form (LLC, OOO, LIMITED, ...). This dropped 117 OFAC, 86 UK and 84 EU edges. Foreign shareholders keep their name matches.
- Person names in `members.csv` are written surname first. The forename-first name comes from the beneficial-owner file for the same company and code (151,426 rows); otherwise the first token is moved to the end. Matching tries both orders. OFAC birth dates come from `DOB` in the SDN remarks and EU dates from `eu_births.csv`. UK person edges are name-only.

## Counts (results/lv_counts.txt)

- 171,791 companies: 167,489 Latvian-registered and 4,302 foreign corporate shareholders. 163,714 persons.
- 184,828 OWNS edges with exact percentages: 168,685 from persons and 16,143 from companies. 140,557 companies have at least one shareholder and 4,950 have a foreign corporate one.
- 14,066 two-hop chains (Person, Company, Company). 201,068 declared beneficial-owner edges.
- Verdicts using every blocker, including name-only person leads: OFAC blocked 8, UK owned or controlled 7, EU owned or controlled 11.
- Company blockers and birth-month-matched persons only: OFAC 2, UK 1, EU 0.
  - SIA "SAHIN" (40103836713) is 100% owned by SIA "FALCON INTERNATIONAL" (45403041088), which OFAC lists by its Latvian registration number.
  - "LEGAL INTELLIGENCE GROUP" SIA (40103486373) is 100% owned by LEGAL INTELLIGENCE GROUP LIMITED, an OFAC name match.
  - SIA "TransBaltic OIL" (40103552058) is 100% owned by BNK (UK) Limited, a UK designation.
- Declared beneficial owners who match OFAC with a birth month:
  - Aivars Lembergs (GLOMAG), beneficial owner of 4 companies.
  - Pjotrs Avens, an alias of Petr Aven (RUSSIA-EO14024), beneficial owner of 5 entities.
  - Neither holds shares in `members.csv`, so no 50% verdict follows.
- 0 of 7 UK verdicts change when exact `pct` replaces the integer bands in the "more than 50%" test.

## Merging with the UK store

The two stores share labels and property names, and their keys cannot collide: Latvian numbers are 11 digits and Companies House numbers are 8 characters. One graph needs three steps:

1. **Key.** Add `jurisdiction: 'GB'` to UK companies. Treat `(jurisdiction, number)` as the key and give Latvian nodes the id prefix `CLV`, so `id:ID(Entity)` stays unique when both CSV sets go into one `relate import`.
2. **Cross-border edges.**
   - 266 foreign shareholders of Latvian companies have a normalised name equal to a Companies House name; 257 of those names belong to exactly one UK company. Those 257 owners hold 316 Latvian companies.
   - Re-pointing those `LVX` nodes to the UK `Company` gives UK-to-Latvia chains, so a designated UK parent's Latvian subsidiaries come out of the same `OWNS*1..6` walk.
   - Name equality is a lead. A production merge should confirm with GLEIF LEIs (already in the UK store as `HAS_LEI` and `CONSOLIDATES`) before adding the edge.
3. **Lists.** The `Sanctioned`, `UKDesignated` and `EUDesignated` nodes are the same list entries in both stores (same `sdn_id`, `uk_id` and `list_id`), so they merge on those keys. The listing edges carry over unchanged.

The queries need no change, because every rule reads `OWNS.shares_lo` and `OWNS.shares_hi`. Latvian edges also keep `pct` for an exact view.

## In the browser

`/lv` takes an 11-digit registration number or part of a name. `/lv/40103836713` opens a memo. The page loads one closure shard from `/lv/shards` (36 files, 9,981,754 bytes) and the name index from `/lv/names` (23 files, 2,275,563 bytes), 12,257,317 bytes in all. Browser and CLI memos agree on 50 of 50 random companies and 26 of 26 companies with a verdict (results/lv_web_parity.txt).

### Build the shards

    python3 scripts/build_lv_shards.py

Reads `data/work/linkmap-lv.rl` (built by `scripts/import_lv.py`), writes `web/public/lv/` (git-ignored, like the UK shards) and `results/lv_shard_stats.txt`.

### Deploy

The shards are git-ignored, so build them before any deploy. The upload set is 101,614,795 bytes without them and 113,873,482 with them, over the 104,857,600-byte limit Vercel sets on source files for a CLI deploy. Build locally and upload the output instead; Vercel documents no size limit on build output:

    python3 scripts/build_global_shards.py
    python3 scripts/build_lv_shards.py
    vercel pull --yes --environment=production
    vercel build --prod
    vercel deploy --prebuilt --prod

### CLI

    relate --database data/work/linkmap-lv.rl --read-only --mode envelope \
      --param number=40103836713 "$(cat queries/ofac_50.cypher)"

### MCP

    relate serve --mcp stdio --database data/work/linkmap-lv.rl --read-only

The store holds Latvian companies, shareholders with percentages and declared beneficial owners without percentages. Beneficial owners never enter the stake sums.
