# UK public contracts: who won them, and what the screen can see behind them

LinkMap joins ten years of UK public contract awards to the ownership store by Companies House number and asks two questions:

1. Which awards went to a company that LinkMap finds blocked under the OFAC 50 Percent Rule, owned or controlled under the UK test, or owned or controlled under the EU test, through an ownership chain or directly?
2. Which awards went to a company whose controlling owner is a company registered outside the UK, so the PSC register has nothing above it and LinkMap marks the chain INCOMPLETE?

Every number below is in `results/contracts_counts.txt`, written by `scripts/contracts_join.py`.

## What it found

- **No award went to a company with an OFAC, UK or EU verdict.** Across 702,373 awards (447,094 on Contracts Finder, 255,279 on Find a Tender), 50,950 suppliers carry a Companies House number, 22,791 of them are companies in the store, and none of them is among the 78 companies with a verdict under any regime, settled or possible, with all blockers or with company blockers only. The total value is GBP 0.
- A name check finds nothing the number join missed: no supplier without a usable number has the same name (case, punctuation, LTD/LIMITED, PLC and THE set aside) as a company with a verdict.
- **18,989 awards went to 2,279 companies whose controlling chain ends at a company registered outside the UK.** Every hop of the chain holds more than 50% of the shares, and the top owner is off the Companies House register with no PSC data above it. That is 10.0% of the 22,791 suppliers in the store. The stated values of the single-supplier awards among them, each GBP 100m or less, add up to GBP 29.6bn over 15,875 awards. The median award is GBP 148,168.
- For those 2,279 suppliers the memo says INCOMPLETE where a list lookup would say "not blocked". For 320 of them, the GLEIF layer already in the store names a declared accounting parent, which the memo shows under Declared parents.
- The owners with the most supplier companies below them are Vinci SA (27), Accenture plc (20), Tetra Tech, Inc. (16), Veolia Environnement SA (15), ACS (14), Bouygues SA (14), Cch Sp Jco Limited (14, Jersey) and DCC plc (13). Most of the set is large listed groups. The point is not that they are suspect. A screen that stops at the UK border cannot tell them apart from a company whose foreign parent is listed, and LinkMap says so.

### Two example chains, checked by hand

Both chains were read on Companies House on 3 Dec 2026 (`results/contracts_handcheck.txt`).

- CNA INSURANCE COMPANY LIMITED (00000950) won three insurance contracts from Hampshire County Council in March 2025, for example [this notice](https://www.contractsfinder.service.gov.uk/Notice/9ae62567-7996-4d3b-bf90-2a6c126acf34) (GBP 69,552; the notice gives Companies House number 00000950). Chain: CNA INSURANCE COMPANY LIMITED, 75% or more held by CNA EUROPE HOLDINGS LIMITED (03526047), 75% or more held by CNA Financial Corporation (Delaware, registration number 662910). Nothing above CNA Financial Corporation is on the UK register.
- CARE LINE HOMECARE LIMITED (03571286) won 239 care contracts, for example [this one](https://www.contractsfinder.service.gov.uk/Notice/a9fca594-2f0c-40a4-8ea7-345699d7b9f7) (GBP 47,742.24). Chain, six hops, each 75% or more: CITY AND COUNTY HEALTHCARE GROUP LIMITED, C&C BIDCO, C&C HOLDCO, C&C MIDCO, C&C TOPCO, then Cch Sp Jco Limited (Jersey, 132681). The PSC page of C&C TOPCO shows Cch Sp Jco Limited as its only active owner since 23 November 2020. Jersey is outside the PSC regime, so the chain stops there.

## Sources and licences

| Source | URL | Licence, as quoted |
|---|---|---|
| Contracts Finder OCDS API | https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search | Each response carries `"license": "http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"`. Site footer: "All content is available under the Open Government Licence v3.0 except where otherwise stated." |
| Find a Tender OCDS API | https://www.find-tender.service.gov.uk/Developer/Documentation | "The UK is committed to open contracting. Notice data is available under the Open Government Licence." |
| Contracts Finder bulk, OCP Data Registry | https://data.open-contracting.org/en/publication/128 | "Publisher's license: Open Government Licence v3.0". Collected from the API above; last retrieved 4 Nov 2026. |
| Find a Tender bulk, OCP Data Registry | https://data.open-contracting.org/en/publication/41 | "Publisher's license: Open Government Licence v3.0". Collected from the API above; last retrieved 28 Nov 2026. |

Contains public sector information licensed under the Open Government Licence v3.0.

### Why the bulk files

The Contracts Finder search API returns at most 100 releases a page and stops after 12 pages (1,200 releases) for any one date window, with no `next` link. It answers HTTP 429 with `Retry-After: 120` after about a dozen requests a minute. One award day is about one page, so the API gives roughly a year of awards per hour. The Open Contracting Partnership publishes the same OCDS data as yearly compiled-release files under the same licence. `scripts/contracts_bulk_download.py` takes Contracts Finder 2016 to 2026 and Find a Tender 2021 to 2026 from the registry (604 MB in about five minutes). `scripts/contracts_download.py` then takes the days after the registry's last retrieval from the APIs themselves, in one-day windows with a pause between pages, retrying on 403 and 429 and splitting any window that reaches the 12-page cap (none did). Raw files are under `data/raw/contracts/` (git-ignored).

## Do suppliers carry a Companies House number?

Yes, as an OCDS party identifier with scheme `GB-COH`, for example `{"legalName": "Ipsos (Market Research) Limited", "scheme": "GB-COH", "id": "00948470"}`, and on Find a Tender sometimes in `additionalIdentifiers` beside a `GB-PPON` number. The share of award-supplier rows with a usable number:

| Award year | Contracts Finder | Find a Tender |
|---|---|---|
| 2018 | 20% | 3% |
| 2020 | 27% | 2% |
| 2022 | 30% | 8% |
| 2024 | 30% | 13% |
| 2025 | 32% | 30% |
| 2026 | 34% | 46% |
| all years | 24.7% | 21.9% |

Find a Tender's share rose after the Procurement Act 2023 notices began in February 2025. The other suppliers carry only a portal id (`GB-CFS-…`, `GB-FTS-…`), a PPON, a charity number or no identifier, so they cannot be joined by number.

## Method

1. `scripts/contracts_extract.py` reads every release and writes one row per award and supplier to `data/work/contracts/award_suppliers.csv`. It keeps awards with status `active` (Find a Tender's pending, unsuccessful and cancelled awards are counted and left out) and keeps the newest release of each (ocid, award id).
2. Numbers are normalised: spaces, dots, dashes and slashes removed, upper case, a `GB-COH-` prefix dropped. Digits only are padded to 8 (`948470` becomes `00948470`). A letter prefix keeps its letters and the digits are padded to 8 characters (`SC12345` becomes `SC012345`, `FC16134` becomes `FC016134`). Anything else (`TBC`, `None`, `IP22981R`) is not a usable number.
3. Value is `award.value`, else the sum of `contracts[].value` with that award id. Each award counts once however many of its suppliers match. Only GBP is summed; 1,371 Find a Tender awards in other currencies are counted, not converted, and 34,201 have no value.
4. `scripts/contracts_join.py` opens `linkmap.rl` read-only. It runs the store's own verdict statements through `scripts/four_regimes.py` (`queries/ofac_50_blockers_all.cypher`, `queries/uk_owned_or_controlled_all.cypher`, `queries/eu_owned_or_controlled_all.cypher`, `queries/un_owned_or_controlled_all.cypher`), in the all-blockers and company-blockers-only scopes. For each supplier in the store it runs the memo's `queries/incomplete_branches.cypher` and `queries/contracts_incomplete_controlling.cypher`, which walks only OWNS edges of more than 50% (`shares_lo >= 50`) up to 6 hops to an external company with no incoming OWNS edge.
5. `scripts/contracts_owner_countries.py` reads `country_registered` (else `place_registered`, else `legal_authority`) from every corporate PSC record in the 1 Dec snapshot, so an external owner is called "registered outside the UK" only when the register itself says so.

Run it:

```bash
python3 scripts/contracts_bulk_download.py
python3 scripts/contracts_download.py --source cf --first 2026-10-25 --last 2026-12-03 --workers 1 --pause 4
python3 scripts/contracts_download.py --source fts --first 2026-11-18 --last 2026-12-03 --workers 1 --pause 5
python3 scripts/contracts_extract.py
python3 scripts/contracts_owner_countries.py
/tmp/lmvenv/bin/python scripts/contracts_join.py
python3 scripts/contracts_handcheck.py --numbers 00000950 02579852 05115229 03571286 00093792 02295904 --parents 03526047 04051772 03365601 07832198 08794967 02339826
```

## Results files

- `results/contracts_counts.txt`: every count above, per source and combined.
- `results/contracts_matches.txt`: one row per award to a company with a verdict, with notice id and URL. It holds only the header, because there are none.
- `results/contracts_incomplete.txt`: one row per supplier whose controlling chain ends at an external company: awards, single-supplier value, newest notice URL, owner, where the owner is registered, and the chain. `owner_kind` is `outside_uk` (the headline set), `uk` or `placeholder`. The per-award rows are in `data/work/contracts/contracts_incomplete_awards.tsv`.
- `results/contracts_handcheck.txt`: six suppliers, their notice pages and Companies House pages.
- `results/contracts_import.txt`, `results/contracts_import_slim.txt`, `results/contracts_import_since_2023.txt`, `results/contracts_import_since_2024.txt`: the graph import tested on copies of the store.

## Hand checks

Six suppliers from the INCOMPLETE set, read on 3 Dec 2026 (`results/contracts_handcheck.txt`):

| Supplier | Notice | Notice names the supplier and number | Companies House chain matches the store |
|---|---|---|---|
| CNA INSURANCE COMPANY LIMITED, 00000950 | Contracts Finder, GBP 69,552 | Yes | Yes, to CNA Financial Corporation, Delaware |
| INSIGHT DIRECT (UK) LTD, 02579852 | Find a Tender 105971-2026, GBP 14,741.47 | Yes, with PPON PVDG-2635-GTLY | Yes, to Insight Enterprises Inc, Delaware |
| ALLEN LANE LIMITED, 05115229 | Contracts Finder, GBP 150,000 | Yes | Yes, four hops to Cpl Resources Limited, Ireland |
| CARE LINE HOMECARE LIMITED, 03571286 | Contracts Finder, GBP 47,742.24 | Yes | Yes, six hops to Cch Sp Jco Limited, Jersey |
| VINCI CONSTRUCTION UK LIMITED, 02295904 | Find a Tender 077068-2026, GBP 10,187.59 | Yes, with PPON PBXL-9667-CZWP | Yes, to Vinci SA, France |
| INTACT INSURANCE UK LIMITED, 00093792 | Contracts Finder, GBP 17,344.88 | **No.** The page today names only Ecclesiastical Insurance Office Plc (00024869). The OCDS record holds two awards on that notice, the first to "Royal and Sun Alliance" with number 00093792 | Yes, three hops to 2283485 Alberta Ltd, Canada |

The Intact case shows a limit of the data: an amended Contracts Finder notice can keep an earlier award in the OCDS record that the page no longer shows. 3,620 of 438,095 Contracts Finder notices (0.8%) carry more than one award id.

## Limits

- **Three suppliers in four cannot be joined.** 23.5% of award-supplier rows carry a usable Companies House number. A blocked company that won a contract under a notice with no number is found only by the name check, which is exact.
- **The store holds companies with a corporate owner or a corporate subsidiary.** 28,159 numbered suppliers are not in it: their owners, if any, are individuals, so no company chain reaches them, and a listed individual owning one directly is outside the store.
- **Stated values are not money paid.** A framework states its ceiling once for all its suppliers, and some notices state values that cannot be right (two awards of GBP 1 trillion). The counts file gives the sum of stated values, the sum over single-supplier awards, the sum over single-supplier awards of GBP 100m or less, the median, and the three largest values with their URLs.
- **Contracts Finder and Find a Tender overlap.** 1,334 awards appear on both with the same supplier number, amount and award date. Per-source counts are exact; combined counts include those twins, and the counts file states them.
- **"External" is broader than "foreign".** 278 suppliers' controlling chains end at a UK-registered owner whose number is not in the 1 Dec register snapshot. Mitie Group plc is one: its PSC records give `SC19230`, the store keys it unpadded, so it does not meet the register's `SC019230`. Those are reported apart from the headline. 148 more suppliers' chains end only at an owner whose registration number is a placeholder (`N/A`, `00000000`; `owner_kind` placeholder in `results/contracts_incomplete.txt`), which the current store merges into one node per placeholder (`results/placeholder_owners.txt`).
- The store pads every all-digit registration number to 8 characters, foreign ones included, so CNA Financial Corporation's `662910` reads `00662910`.

## Adding contracts to the store

Model (`queries/contracts_import.cypher`, run by `scripts/contracts_import.py` with batched parameters):

```
(:Buyer {key, name})-[:AWARDED]->(:Award {source, notice, title, award_date, amount, currency, suppliers_on_award})-[:AWARDED_TO {name_on_notice}]->(:Company)
```

`notice` is the URL path (`Notice/9ae62567-…` or `Notice/105971-2026`); `queries/contracts_for_company.cypher` rebuilds the full URL from `source`. Only awards with at least one supplier in the store are loaded, since the others have nothing to screen. `queries/contracts_for_company.cypher` lists one company's awards for the memo; `queries/contracts_awards_downstream.cypher` lists the awards won by everything a company owns or controls within 6 hops.

Tested on copies under `data/work/contracts/`, never on `linkmap.rl`:

| Variant | Awards | Buyers | AWARDED_TO | Store after `relate clone` | Increase |
|---|---|---|---|---|---|
| All years, titles and names on notice | 121,991 | 8,855 | 154,968 | 114,491,392 bytes | 20,434,944 (21.7%) |
| All years, no titles, no names on notice | 121,991 | 8,855 | 154,968 | 107,606,016 bytes | 13,549,568 (14.4%) |
| From 2023, no titles, no names | 75,922 | 6,442 | 100,611 | 103,026,688 bytes | 8,970,240 (9.5%) |
| From 2024, no titles, no names | 60,179 | 5,406 | 81,168 | 101,556,224 bytes | 7,499,776 (8.0%) |

GitHub refuses files over 100 MiB (104,857,600 bytes). Only the two "from" variants fit, with 1.8 MB and 3.3 MB to spare. `contracts_for_company.cypher` answers in a median of 0.1 ms on the full variant.
