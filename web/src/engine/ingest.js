const BATCH = 5000;
const OWN_FIELDS = 'shares_lo: r[2], shares_hi: r[3], voting_lo: r[4], voting_hi: r[5], appoints: r[6], influence: r[7], notified_on: r[8]';
const OWNED_FIELDS = `${OWN_FIELDS}, ceased_on: r[9]`;
const LISTED_FIELDS = 'method: r[2], normalised_name: r[3], confidence: r[4], candidates: r[5], alias_only: r[6], exact_id: r[7], match_strength: r[8], name_lead: r[9]';
const EU_LISTED_FIELDS = `${LISTED_FIELDS}, country_conflict: r[10]`;
const ROW_WIDTHS = {
  ukdesignated: 8, eudesignated: 5, legal_entities: 5, eu_listed_person: 11, eu_listed_company: 11, consolidates: 4, owned_person: 10, owned_company: 10,
  listed_person: 11, listed_company: 11, uk_listed_person: 10, uk_listed_company: 10,
};

const NODE_STATEMENTS = [
  ['companies', 'UNWIND $rows AS r CREATE (:Company {number: r[0], name: r[1], external: r[2], status: r[3]})'],
  ['persons', 'UNWIND $rows AS r CREATE (:Person {key: r[0], name: r[1], birth_year: r[2], birth_month: r[3]})'],
  ['sanctioned', 'UNWIND $rows AS r CREATE (:Sanctioned {sdn_id: r[0], name: r[1], type: r[2], programs: r[3]})'],
  ['ukdesignated', 'UNWIND $rows AS r CREATE (:UKDesignated {id: r[0], uk_id: r[1], name: r[2], type: r[3], regime: r[4], designation_source: r[5], sanctions_imposed: r[6], designated_on: r[7]})'],
  ['eudesignated', 'UNWIND $rows AS r CREATE (:EUDesignated {id: r[0], name: r[1], type: r[2], programme: r[3], listed_on: r[4]})'],
  ['flags', 'UNWIND $rows AS r CREATE (:Flag {id: r[0], type: r[1], category: r[2], description: r[3]})'],
  ['legal_entities', 'UNWIND $rows AS r CREATE (:LegalEntity {lei: r[0], name: r[1], country: r[2], ra: r[3], ra_entity_id: r[4]})'],
];

const relationshipStatement = (type, from, fromProperty, to, toProperty, fields) =>
  `UNWIND $rows AS r MATCH (a:${from} {${fromProperty}: r[0]}) MATCH (b:${to} {${toProperty}: r[1]}) CREATE (a)-[:${type} {${fields}}]->(b)`;

const RELATIONSHIP_STATEMENTS = [
  ['owns_person', relationshipStatement('OWNS', 'Person', 'key', 'Company', 'number', OWN_FIELDS)],
  ['owns_company', relationshipStatement('OWNS', 'Company', 'number', 'Company', 'number', OWN_FIELDS)],
  ['owned_person', relationshipStatement('OWNED', 'Person', 'key', 'Company', 'number', OWNED_FIELDS)],
  ['owned_company', relationshipStatement('OWNED', 'Company', 'number', 'Company', 'number', OWNED_FIELDS)],
  ['controls_person', relationshipStatement('CONTROLS', 'Person', 'key', 'Company', 'number', OWN_FIELDS)],
  ['controls_company', relationshipStatement('CONTROLS', 'Company', 'number', 'Company', 'number', OWN_FIELDS)],
  ['listed_person', relationshipStatement('LISTED_AS', 'Person', 'key', 'Sanctioned', 'sdn_id', EU_LISTED_FIELDS)],
  ['listed_company', relationshipStatement('LISTED_AS', 'Company', 'number', 'Sanctioned', 'sdn_id', EU_LISTED_FIELDS)],
  ['uk_listed_person', relationshipStatement('UK_LISTED_AS', 'Person', 'key', 'UKDesignated', 'id', LISTED_FIELDS)],
  ['uk_listed_company', relationshipStatement('UK_LISTED_AS', 'Company', 'number', 'UKDesignated', 'id', LISTED_FIELDS)],
  ['eu_listed_person', relationshipStatement('EU_LISTED_AS', 'Person', 'key', 'EUDesignated', 'id', EU_LISTED_FIELDS)],
  ['eu_listed_company', relationshipStatement('EU_LISTED_AS', 'Company', 'number', 'EUDesignated', 'id', EU_LISTED_FIELDS)],
  ['has_flag', relationshipStatement('HAS_FLAG', 'Company', 'number', 'Flag', 'id', 'since: r[2], until: r[3]')],
  ['has_lei', 'UNWIND $rows AS r MATCH (a:Company {number: r[0]}) MATCH (b:LegalEntity {lei: r[1]}) CREATE (a)-[:HAS_LEI]->(b)'],
  ['consolidates', relationshipStatement('CONSOLIDATES', 'LegalEntity', 'lei', 'LegalEntity', 'lei', 'kind: r[2], in_psc_chain: r[3]')],
];

export function ingest(execute, payload) {
  const run = (name, statement) => {
    const width = ROW_WIDTHS[name];
    const rows = width ? payload[name].map((row) => (row.length >= width ? row : [...row, ...Array(width - row.length).fill(null)])) : payload[name];
    for (let offset = 0; offset < rows.length; offset += BATCH) execute(statement, { rows: rows.slice(offset, offset + BATCH) });
  };
  for (const [name, statement] of NODE_STATEMENTS) run(name, statement);
  for (const [name, statement] of RELATIONSHIP_STATEMENTS) run(name, statement);
}

