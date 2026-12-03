# Global entity screening: any LEI, any country

The UK store reads ownership from the Companies House PSC register. This layer covers companies outside the UK. It takes every legal entity in the GLEIF Golden Copy (3,514,651 LEIs, 235 legal-address countries, 3,279,320 outside GB) and their declared accounting-consolidation parents. It then checks every entity in each parent chain against OFAC SDN, the UK Sanctions List and the EU financial sanctions list.

## What it found

- **101 LEI entities have a listed parent somewhere in their GLEIF chain**, and 100 of them are outside the UK. The listed parents' regimes break down as OFAC 92, UK 17 and EU 9 (an entity can count under more than one). There are 39 distinct listed parents (`results/global_listed_parent_counts.txt`).
- Entities with a listed parent, by country: RU 47, CY 8, VG 5, NL 5, SG 4, CH 4, KY 3, AE 3, LU 3, then 16 more countries (`results/global_top_countries.txt`).
- The parents with the most entities below them are PJSC Lukoil (17), VTB Bank (14), AFK Sistema (9), Swiru Holding AG (8) and Gazprombank (6).
- Examples with memos on `/entity`:
  - LUKOIL INTERNATIONAL GmbH (Austria, `5299007PQV6X4DPL9Y20`). OFAC: control indicated, percentage unknown. The SDN entry for Lukoil quotes Lukoil's LEI.
  - NAYARA ENERGY SINGAPORE PTE. LIMITED (`2549002AK79F82L58C28`). The Indian parent is on the UK and EU lists and not on OFAC, so UK and EU say control indicated and OFAC finds nothing.
  - Banco VTB Africa S.A. (Angola, `254900F23AOTVJF93825`). It is listed by OFAC itself, and its parent VTB Bank is listed too.
  - GPB (Schweiz) AG (`52990002BY85ORK97W78`). Consolidated by Gazprombank, which is on OFAC.
- Entity counts by legal-address country: IN 416,042, US 366,694, IT 265,057, DE 261,309, GB 235,331, NL 202,604 (`results/global_entities_per_country.txt`).

## The OFAC 50% test on GLEIF data

GLEIF Level 2 says who consolidates whom in its financial statements. It never gives a shareholding percentage. A listed consolidating parent indicates control, but the OFAC 50 Percent Rule needs aggregate ownership of 50% or more. So the memo's OFAC verdict for a listed parent reads **CONTROL INDICATED, PERCENTAGE UNKNOWN**, never BLOCKED. The UK and EU owned-or-controlled tests also count control, so the same parent is evidence for them. It still has to be confirmed against ownership records.

## Matching and its guards

The matching uses the same rules as the UK pipeline: exact normalised names (`build_sanctions.normalise`), entity list entries only, and a primary name rather than alias only. A name match counts as strong (MATCH) when:

- one list entry carries the name,
- it has 2 or more tokens,
- there is no country conflict (the list entry's address countries exclude the LEI's legal-address country),
- and exactly one LEI carries the name. This guard is new for the global layer, because 3.5M names collide more than 1M UK ones.

A valid LEI quoted in the list entry is an identifier match. The quote can be in SDN remarks, UK "Legal Entity Identifier" text or EU identification numbers, and it must pass the ISO 17442 checksum. OFAC entries quote 174 LEIs, the UK list 5 and the EU list 3.

Anything weaker stays a LEAD. The store holds 854 OFAC, 571 UK and 642 EU edges. Of those, 309, 60 and 55 are MATCH strength (`results/global_list_matches.txt`).

Recall is the cost of these guards. VTB Bank's UK entry stays a LEAD because two LEIs share the name "VTB BANK PUBLIC JOINT STOCK COMPANY". Gazprombank misses the UK list because the UK spells it as one token. Accept a LEAD only after checking the entity.

## Stores and size limits

| Store | Contents | Size | Committed |
|---|---|---|---|
| `linkmap-global.rl` | The screening graph: 186,774 LEIs that have a parent, a child or a list edge, with 261,903 CONSOLIDATES edges, list nodes and list edges | 20,492,288 bytes | yes |
| `data/work/linkmap-global-full.rl` | All 3,514,651 LEIs, the same edges | 267,739,136 bytes | no (over GitHub's 100 MB file limit) |

An LEI outside the screening graph has no parent, no child and no list edge in the Golden Copy, so its memo is its own record and three NO LISTING FOUND verdicts. `results/global_build.txt` has the sources, hashes and counts.

The browser uses 32 LEI-sorted shards plus a manifest, 9,618,346 bytes in total (`results/global_shard_stats.txt`). Each shard carries its entities, their parent edges and their list edges. The page follows the parents across shards, loads the closure into Relate's WASM engine and runs the same four `queries/global_*.cypher` files as the CLI. Vercel Hobby caps a CLI deploy's source at 100 MB, so `web/public/relate` (7 MB, recreated by `npm ci`) is excluded from the upload to make room.

## Run it

```sh
python3 scripts/global_extract.py       # Level 1 and Level 2 golden copy -> data/work/gleif/global/*.tsv
python3 scripts/build_global.py         # list matching, linkmap-global.rl and the full store
python3 scripts/global_counts.py        # results/global_entities_per_country.txt, global_listed_parent_counts.txt, global_top_countries.txt
python3 scripts/global_memo.py 5299007PQV6X4DPL9Y20
python3 scripts/global_memo.py "nayara energy singapore"
python3 scripts/build_global_shards.py  # web/public/global/shards
python3 scripts/global_parity.py        # CLI vs browser, results/global_parity.txt
relate --database linkmap-global.rl --read-only --param lei='"2549002AK79F82L58C28"' -c "$(cat queries/global_screen.cypher)"
```

The scripts need the relate Python driver (`relate-db`) and the list files the UK build writes in `data/work`.

## Parity

`scripts/global_parity.py` compares every column of the entity, parent-chain, listings and ruling statements. It covers 100 random LEIs from the store, 20 random LEIs with a MATCH-strength listing, the 5 page examples and 10 random LEIs outside the screening graph. All 135 of 135 are equal, and the run had no page errors (`results/global_parity.txt`).

## Limits

- GLEIF covers firms that need an LEI (traded, regulated or financially active), and its parent data is self-reported. Many private groups file a reporting exception (`NATURAL_PERSONS`, `NON_CONSOLIDATING`, `NON_PUBLIC`), and the memo shows that reason when no parent is reported.
- A consolidation chain is no shareholding record, so a minority stake of 50% or more held by a listed party stays unseen.
- Name search calls the public GLEIF API. The screening itself runs on the Golden Copy of 2026-12-02 in the committed store or shards.
