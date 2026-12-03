
## OFAC Specially Designated Nationals (SDN) list

US Treasury OFAC SDN data is a US government work in the public domain.
Source: https://sanctionslistservice.ofac.treas.gov/ (sdn.csv, alt.csv exports; add.csv, the address file, for the list countries in the global store).

## Companies House BasicCompanyData

Company names, numbers and status come from the Companies House free company data product (BasicCompanyDataAsOneFile).
Source: https://download.companieshouse.gov.uk/en_output.html
Licence: Open Government Licence v3.0, https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/
Contains public sector information licensed under the Open Government Licence v3.0.

## UK Sanctions List (FCDO)

The UK Sanctions List is the only source for UK sanctions designations since the OFSI Consolidated List closed on 28 January 2026.
Source: https://www.gov.uk/government/publications/the-uk-sanctions-list (XML download, DateGenerated 01/12/2026).
Licence: the gov.uk page footer says "All content is available under the Open Government Licence v3.0, except where otherwise stated". The page gives no separate licence for the data files, so Open Government Licence v3.0 is assumed, https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/. This is an assumption, not a statement from the publisher.
Contains public sector information licensed under the Open Government Licence v3.0.

## OFSI financial sanctions general guidance

The UK test in queries/uk_owned_or_controlled.cypher implements, and results/sanctions_verdict_counts.txt quotes, section 4 "Ownership and control" of https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance, licensed under the Open Government Licence v3.0.

## Companies House PSC snapshot (statements, super-secure records, exemptions)

The statement, super-secure and exemption records come from the same PSC snapshot as the ownership edges (https://download.companieshouse.gov.uk/en_pscdata.html, 2026-12-01).
Licence: Open Government Licence v3.0. Contains public sector information licensed under the Open Government Licence v3.0.

## EU Consolidated Financial Sanctions File 1.1

Source: https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw (generationDate 2026-11-27, SHA-256 in `results/eu_un_sanctions_counts.txt`), listed on data.europa.eu as "Consolidated list of persons, groups and entities subject to EU financial sanctions".
Licence: the data.europa.eu record gives the European Commission reuse notice, Commission Decision 2011/833/EU (http://data.europa.eu/eli/dec/2011/833/oj), which allows reuse with acknowledgement of the source.
Source: European Commission, Financial Sanctions Files.

The EU ownership test in `queries/eu_owned_or_controlled.cypher` implements paragraphs 63 and 64 of the EU Best Practices for the effective implementation of restrictive measures, Council document 11623/24 of 3 July 2024 (https://data.consilium.europa.eu/doc/document/ST-11623-2024-INIT/en/pdf).

## UN Security Council Consolidated List

Source: https://scsanctions.un.org/resources/xml/en/consolidated.xml (dateGenerated 2026-12-03).
Terms: the UN website terms of use (https://www.un.org/en/about-us/terms-of-use) allow download and copy "for the User's personal, non-commercial use, without any right to resell or redistribute them or to compile or create derivative works therefrom". The committed `linkmap.rl` therefore does not contain the UN list. `REGIMES=eu,un scripts/expand_store.sh` adds it to a local store; `results/regime_join_counts_with_un.txt` and `results/four_regime_counts_with_un.txt` are the counts from such a local build. Most UN listings are also carried by the EU and UK lists, which are in the store.

## GLEIF Golden Copy (LEI Level 1 and Level 2)

Source: https://goldencopy.gleif.org/ (publish date 2026-12-02 16:00 UTC; file URLs in `results/gleif_layer_counts.txt`).
Licence: CC0 1.0. GLEIF's open data page (https://www.gleif.org/en/about/open-data) says "The data on GLEIF's website is provided under a Creative Commons (CC0) license."
The global store `linkmap-global.rl` (docs/GLOBAL.md) uses the full Level 1 file, the Level 2 relationship file and the Level 2 reporting exceptions file of the same publish date (URLs in `results/global_build.txt`). Name search on `/entity` calls the public GLEIF API (https://api.gleif.org), same licence.

## Open Ownership BODS bulk data (evaluated, not used)

Source: https://bods-data.openownership.org/. Licence: CC0 1.0 for both sources it publishes. Sizes, dates and the reason it is not imported are in `results/bods_evaluation.txt`.

## Latvia Enterprise Register open data (Uzņēmumu reģistrs)

Shareholders of limited companies (`members.csv`), declared beneficial owners (`beneficial_owners.csv`) and the register of legal entities (`register.csv`), from data.gov.lv datasets `members`, `patiesie-labuma-guveji` and `uz` (files of 2026-12-02, SHA-256 in `results/lv_import_counts.txt`).
Licence: CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/ (the `license_id` on each data.gov.lv dataset). Used only for the separate store `data/work/linkmap-lv.rl` (docs/LV.md).
