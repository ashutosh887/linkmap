#!/usr/bin/env bash
set -euo pipefail
out="${1:?usage: scripts/relate_fixture.sh <empty directory>}"
mkdir -p "$out"
rm -f "$out/ee.rl"
relate query --database "$out/ee.rl" --mode envelope --max-rows 0 > /dev/null <<'CYPHER'
CREATE (:`Company` {`country`: 'x', `external`: false, `foreign_id`: 'x', `id`: 'x', `jurisdiction`: 'x', `name`: 'x', `number`: 'x', `status`: 'x'});
CREATE (:`EUDesignated` {`address_countries`: 'x', `id`: 'x', `list_id`: 'x', `listed_on`: 'x', `name`: 'x', `programme`: 'x', `type`: 'x', `un_id`: 'x'});
CREATE (:`Person` {`id`: 'x', `key`: 'x', `name`: 'x', `nationality`: 'x', `residence`: 'x'});
CREATE (:`Sanctioned` {`id`: 'x', `name`: 'x', `programs`: 'x', `sdn_id`: 'x', `type`: 'x'});
CREATE (:`UKDesignated` {`designation_source`: 'x', `id`: 'x', `name`: 'x', `regime`: 'x', `sanctions_imposed`: 'x', `type`: 'x', `uk_id`: 'x'});
MATCH (a:`Person`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`BENEFICIAL_OWNER` {`method`: 'x', `registered_on`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNS` {`basis`: 'x', `notified_on`: 'x', `pct`: 0.5, `shares_hi`: 0, `shares_lo`: 0}]->(b);
MATCH (a:`Person`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNS` {`basis`: 'x', `notified_on`: 'x', `pct`: 0.5, `shares_hi`: 0, `shares_lo`: 0}]->(b);
MATCH (a:`Company`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
CREATE INDEX `Company_number` IF NOT EXISTS FOR (n:`Company`) ON (n.`number`);
CREATE INDEX `EUDesignated_list_id` IF NOT EXISTS FOR (n:`EUDesignated`) ON (n.`list_id`);
CREATE INDEX `Flag_type` IF NOT EXISTS FOR (n:`Flag`) ON (n.`type`);
CREATE INDEX `Person_key` IF NOT EXISTS FOR (n:`Person`) ON (n.`key`);
CREATE FULLTEXT INDEX `company_name` IF NOT EXISTS FOR (n:`Company`) ON EACH [n.`name`] OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-folding'}};
CREATE INDEX `import_Company_id` IF NOT EXISTS FOR (n:`Company`) ON (n.`id`);
CREATE INDEX `import_EUDesignated_id` IF NOT EXISTS FOR (n:`EUDesignated`) ON (n.`id`);
CREATE INDEX `import_Person_id` IF NOT EXISTS FOR (n:`Person`) ON (n.`id`);
CREATE INDEX `import_Sanctioned_id` IF NOT EXISTS FOR (n:`Sanctioned`) ON (n.`id`);
CREATE INDEX `import_UKDesignated_id` IF NOT EXISTS FOR (n:`UKDesignated`) ON (n.`id`);
CYPHER
echo "fixture ee: $out/ee.rl"
rm -f "$out/global.rl"
relate query --database "$out/global.rl" --mode envelope --max-rows 0 > /dev/null <<'CYPHER'
CREATE (:`EUDesignated` {`id`: 'x', `list_id`: 'x', `listed_on`: 'x', `name`: 'x', `programme`: 'x', `type`: 'x'});
CREATE (:`Entity` {`category`: 'x', `city`: 'x', `country`: 'x', `direct_parent_exception`: 'x', `entity_status`: 'x', `jurisdiction`: 'x', `legal_form`: 'x', `lei`: 'x', `name`: 'x', `other_names`: ['x'], `ra`: 'x', `ra_entity_id`: 'x', `registration_status`: 'x', `ultimate_parent_exception`: 'x'});
CREATE (:`Sanctioned` {`id`: 'x', `list_id`: 0, `name`: 'x', `programme`: 'x', `type`: 'x'});
CREATE (:`UKDesignated` {`id`: 'x', `list_id`: 'x', `name`: 'x', `programme`: 'x', `type`: 'x'});
MATCH (a:`Entity`) MATCH (b:`Entity`) WITH a, b LIMIT 1 CREATE (a)-[:`CONSOLIDATES` {`accounting_standard`: 'x', `kind`: 'x', `registration_status`: 'x', `relationship_status`: 'x', `start_date`: 'x'}]->(b);
MATCH (a:`Entity`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `country_conflict`: false, `exact_id`: false, `lei_candidates`: 0, `list_countries`: 'x', `match_strength`: 'x', `method`: 'x', `name_field`: 'x', `normalised_name`: 'x', `strong`: false}]->(b);
MATCH (a:`Entity`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `country_conflict`: false, `exact_id`: false, `lei_candidates`: 0, `list_countries`: 'x', `match_strength`: 'x', `method`: 'x', `name_field`: 'x', `normalised_name`: 'x', `strong`: false}]->(b);
MATCH (a:`Entity`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `country_conflict`: false, `exact_id`: false, `lei_candidates`: 0, `list_countries`: 'x', `match_strength`: 'x', `method`: 'x', `name_field`: 'x', `normalised_name`: 'x', `strong`: false}]->(b);
CREATE INDEX `Entity_country` IF NOT EXISTS FOR (n:`Entity`) ON (n.`country`);
CREATE INDEX `import_EUDesignated_id` IF NOT EXISTS FOR (n:`EUDesignated`) ON (n.`id`);
CREATE INDEX `import_Entity_lei` IF NOT EXISTS FOR (n:`Entity`) ON (n.`lei`);
CREATE INDEX `import_Sanctioned_id` IF NOT EXISTS FOR (n:`Sanctioned`) ON (n.`id`);
CREATE INDEX `import_UKDesignated_id` IF NOT EXISTS FOR (n:`UKDesignated`) ON (n.`id`);
CYPHER
echo "fixture global: $out/global.rl"
rm -f "$out/lv.rl"
relate query --database "$out/lv.rl" --mode envelope --max-rows 0 > /dev/null <<'CYPHER'
CREATE (:`Company` {`external`: false, `id`: 'x', `jurisdiction`: 'x', `name`: 'x', `number`: 'x', `status`: 'x'});
CREATE (:`EUDesignated` {`address_countries`: 'x', `id`: 'x', `list_id`: 'x', `listed_on`: 'x', `name`: 'x', `programme`: 'x', `type`: 'x', `un_id`: 'x'});
CREATE (:`Person` {`birth_month`: 0, `birth_year`: 0, `id`: 'x', `key`: 'x', `name`: 'x', `nationality`: 'x', `residence`: 'x'});
CREATE (:`Sanctioned` {`id`: 'x', `name`: 'x', `programs`: 'x', `sdn_id`: 'x', `type`: 'x'});
CREATE (:`UKDesignated` {`designation_source`: 'x', `id`: 'x', `name`: 'x', `regime`: 'x', `sanctions_imposed`: 'x', `type`: 'x', `uk_id`: 'x'});
MATCH (a:`Person`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`BENEFICIAL_OWNER` {`registered_on`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNS` {`basis`: 'x', `notified_on`: 'x', `pct`: 0.5, `shares_hi`: 0, `shares_lo`: 0}]->(b);
MATCH (a:`Person`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNS` {`basis`: 'x', `notified_on`: 'x', `pct`: 0.5, `shares_hi`: 0, `shares_lo`: 0}]->(b);
MATCH (a:`Company`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
CREATE INDEX `Company_number` IF NOT EXISTS FOR (n:`Company`) ON (n.`number`);
CREATE INDEX `EUDesignated_list_id` IF NOT EXISTS FOR (n:`EUDesignated`) ON (n.`list_id`);
CREATE INDEX `Flag_type` IF NOT EXISTS FOR (n:`Flag`) ON (n.`type`);
CREATE INDEX `Person_key` IF NOT EXISTS FOR (n:`Person`) ON (n.`key`);
CREATE FULLTEXT INDEX `company_name` IF NOT EXISTS FOR (n:`Company`) ON EACH [n.`name`] OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-folding'}};
CREATE INDEX `import_Company_id` IF NOT EXISTS FOR (n:`Company`) ON (n.`id`);
CREATE INDEX `import_EUDesignated_id` IF NOT EXISTS FOR (n:`EUDesignated`) ON (n.`id`);
CREATE INDEX `import_Person_id` IF NOT EXISTS FOR (n:`Person`) ON (n.`id`);
CREATE INDEX `import_Sanctioned_id` IF NOT EXISTS FOR (n:`Sanctioned`) ON (n.`id`);
CREATE INDEX `import_UKDesignated_id` IF NOT EXISTS FOR (n:`UKDesignated`) ON (n.`id`);
CYPHER
echo "fixture lv: $out/lv.rl"
rm -f "$out/sk.rl"
relate query --database "$out/sk.rl" --mode envelope --max-rows 0 > /dev/null <<'CYPHER'
CREATE (:`Company` {`country`: 'x', `external`: false, `foreign_id`: 'x', `id`: 'x', `jurisdiction`: 'x', `name`: 'x', `number`: 'x', `status`: 'x'});
CREATE (:`EUDesignated` {`address_countries`: 'x', `id`: 'x', `list_id`: 'x', `listed_on`: 'x', `name`: 'x', `programme`: 'x', `type`: 'x', `un_id`: 'x'});
CREATE (:`Person` {`id`: 'x', `key`: 'x', `name`: 'x', `residence`: 'x'});
CREATE (:`Sanctioned` {`id`: 'x', `name`: 'x', `programs`: 'x', `sdn_id`: 'x', `type`: 'x'});
CREATE (:`UKDesignated` {`designation_source`: 'x', `id`: 'x', `name`: 'x', `regime`: 'x', `sanctions_imposed`: 'x', `type`: 'x', `uk_id`: 'x'});
MATCH (a:`Company`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNS` {`basis`: 'x', `notified_on`: 'x', `pct`: 0.5, `shares_hi`: 0, `shares_lo`: 0}]->(b);
MATCH (a:`Person`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNS` {`basis`: 'x', `notified_on`: 'x', `pct`: 0.5, `shares_hi`: 0, `shares_lo`: 0}]->(b);
MATCH (a:`Company`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
CREATE INDEX `Company_number` IF NOT EXISTS FOR (n:`Company`) ON (n.`number`);
CREATE INDEX `EUDesignated_list_id` IF NOT EXISTS FOR (n:`EUDesignated`) ON (n.`list_id`);
CREATE INDEX `Flag_type` IF NOT EXISTS FOR (n:`Flag`) ON (n.`type`);
CREATE INDEX `Person_key` IF NOT EXISTS FOR (n:`Person`) ON (n.`key`);
CREATE FULLTEXT INDEX `company_name` IF NOT EXISTS FOR (n:`Company`) ON EACH [n.`name`] OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-folding'}};
CREATE INDEX `import_Company_id` IF NOT EXISTS FOR (n:`Company`) ON (n.`id`);
CREATE INDEX `import_EUDesignated_id` IF NOT EXISTS FOR (n:`EUDesignated`) ON (n.`id`);
CREATE INDEX `import_Person_id` IF NOT EXISTS FOR (n:`Person`) ON (n.`id`);
CREATE INDEX `import_Sanctioned_id` IF NOT EXISTS FOR (n:`Sanctioned`) ON (n.`id`);
CREATE INDEX `import_UKDesignated_id` IF NOT EXISTS FOR (n:`UKDesignated`) ON (n.`id`);
CYPHER
echo "fixture sk: $out/sk.rl"
rm -f "$out/main.rl"
relate query --database "$out/main.rl" --mode envelope --max-rows 0 > /dev/null <<'CYPHER'
CREATE (:`Award` {`amount`: 0.5, `award_date`: 'x', `currency`: 'x', `notice`: 'x', `source`: 'x', `suppliers_on_award`: 0});
CREATE (:`Buyer` {`key`: 0, `name`: 'x'});
CREATE (:`Company` {`external`: false, `id`: 'x', `name`: 'x', `number`: 'x', `status`: 'x'});
CREATE (:`EUDesignated` {`address_countries`: 'x', `id`: 'x', `list_id`: 'x', `listed_on`: 'x', `name`: 'x', `programme`: 'x', `type`: 'x', `un_id`: 'x'});
CREATE (:`Flag` {`category`: 'x', `description`: 'x', `id`: 'x', `type`: 'x'});
CREATE (:`LegalEntity` {`company_number`: 'x', `country`: 'x', `entity_status`: 'x', `jurisdiction`: 'x', `lei`: 'x', `name`: 'x', `ra`: 'x', `ra_entity_id`: 'x', `registration_status`: 'x'});
CREATE (:`ListedName` {`alias_only`: false, `dob_ranges`: 'x', `entry`: 'x', `id`: 'x', `name`: 'x', `normalised`: 'x', `shard`: 0, `vec`: vector([x IN range(1, 128) | 1], 128, INT8)});
CREATE (:`Person` {`birth_month`: 0, `birth_year`: 0, `id`: 'x', `key`: 'x', `name`: 'x', `name_vec`: vector([x IN range(1, 128) | 1], 128, INT8)});
CREATE (:`Sanctioned` {`dob_ranges`: 'x', `id`: 'x', `name`: 'x', `programs`: 'x', `sdn_id`: 'x', `type`: 'x'});
CREATE (:`UKDesignated` {`designated_on`: 'x', `designation_source`: 'x', `dob_ranges`: 'x', `id`: 'x', `name`: 'x', `regime`: 'x', `sanctions_imposed`: 'x', `type`: 'x', `uk_id`: 'x'});
MATCH (a:`Buyer`) MATCH (b:`Award`) WITH a, b LIMIT 1 CREATE (a)-[:`AWARDED` {}]->(b);
MATCH (a:`Award`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`AWARDED_TO` {}]->(b);
MATCH (a:`LegalEntity`) MATCH (b:`LegalEntity`) WITH a, b LIMIT 1 CREATE (a)-[:`CONSOLIDATES` {`in_psc_chain`: 'x', `kind`: 'x', `registration_status`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`CONTROLS` {`appoints`: 0, `influence`: 0, `notified_on`: 'x', `voting_hi`: 0, `voting_lo`: 0}]->(b);
MATCH (a:`Person`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`CONTROLS` {`appoints`: 0, `influence`: 0, `notified_on`: 'x', `voting_hi`: 0, `voting_lo`: 0}]->(b);
MATCH (a:`Company`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Person`) MATCH (b:`EUDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`EU_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `country_conflict`: false, `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`Flag`) WITH a, b LIMIT 1 CREATE (a)-[:`HAS_FLAG` {`since`: 'x', `until`: 'x'}]->(b);
MATCH (a:`Company`) MATCH (b:`LegalEntity`) WITH a, b LIMIT 1 CREATE (a)-[:`HAS_LEI` {}]->(b);
MATCH (a:`Company`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x', `similarity`: 0.5}]->(b);
MATCH (a:`Person`) MATCH (b:`Sanctioned`) WITH a, b LIMIT 1 CREATE (a)-[:`LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x', `similarity`: 0.5}]->(b);
MATCH (a:`Company`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNED` {`appoints`: 0, `ceased_on`: 'x', `influence`: 0, `notified_on`: 'x', `shares_hi`: 0, `shares_lo`: 0, `voting_hi`: 0, `voting_lo`: 0}]->(b);
MATCH (a:`Person`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNED` {`appoints`: 0, `ceased_on`: 'x', `influence`: 0, `notified_on`: 'x', `shares_hi`: 0, `shares_lo`: 0, `voting_hi`: 0, `voting_lo`: 0}]->(b);
MATCH (a:`Company`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNS` {`appoints`: 0, `influence`: 0, `notified_on`: 'x', `shares_hi`: 0, `shares_lo`: 0, `voting_hi`: 0, `voting_lo`: 0}]->(b);
MATCH (a:`Person`) MATCH (b:`Company`) WITH a, b LIMIT 1 CREATE (a)-[:`OWNS` {`appoints`: 0, `influence`: 0, `notified_on`: 'x', `shares_hi`: 0, `shares_lo`: 0, `voting_hi`: 0, `voting_lo`: 0}]->(b);
MATCH (a:`Company`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x', `similarity`: 0.5}]->(b);
MATCH (a:`Person`) MATCH (b:`UKDesignated`) WITH a, b LIMIT 1 CREATE (a)-[:`UK_LISTED_AS` {`alias_only`: false, `candidates`: 0, `confidence`: 'x', `exact_id`: false, `match_strength`: 'x', `method`: 'x', `normalised_name`: 'x', `similarity`: 0.5}]->(b);
CREATE INDEX `Buyer_key` IF NOT EXISTS FOR (n:`Buyer`) ON (n.`key`);
CREATE INDEX `Company_number` IF NOT EXISTS FOR (n:`Company`) ON (n.`number`);
CREATE INDEX `EUDesignated_list_id` IF NOT EXISTS FOR (n:`EUDesignated`) ON (n.`list_id`);
CREATE INDEX `Flag_type` IF NOT EXISTS FOR (n:`Flag`) ON (n.`type`);
CREATE INDEX `LegalEntity_lei` IF NOT EXISTS FOR (n:`LegalEntity`) ON (n.`lei`);
CREATE INDEX `Person_key` IF NOT EXISTS FOR (n:`Person`) ON (n.`key`);
CREATE FULLTEXT INDEX `company_name` IF NOT EXISTS FOR (n:`Company`) ON EACH [n.`name`] OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-folding'}};
CREATE INDEX `import_Company_id` IF NOT EXISTS FOR (n:`Company`) ON (n.`id`);
CREATE INDEX `import_Flag_id` IF NOT EXISTS FOR (n:`Flag`) ON (n.`id`);
CREATE INDEX `import_Person_id` IF NOT EXISTS FOR (n:`Person`) ON (n.`id`);
CREATE INDEX `import_Sanctioned_id` IF NOT EXISTS FOR (n:`Sanctioned`) ON (n.`id`);
CREATE INDEX `import_UKDesignated_id` IF NOT EXISTS FOR (n:`UKDesignated`) ON (n.`id`);
CREATE VECTOR INDEX `listed_name_vec` IF NOT EXISTS FOR (n:`ListedName`) ON (n.`vec`) OPTIONS {indexConfig: {`vector.dimensions`: 128, `vector.similarity_function`: 'cosine'}};
CYPHER
echo "fixture main: $out/main.rl"
