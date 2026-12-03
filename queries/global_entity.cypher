MATCH (e:Entity {lei: $lei})
RETURN e.lei AS lei, e.name AS name, e.country AS country, e.jurisdiction AS jurisdiction, e.city AS city,
       e.category AS category, e.legal_form AS legal_form, e.entity_status AS entity_status,
       e.registration_status AS registration_status, e.ra AS registration_authority, e.ra_entity_id AS registration_id,
       e.direct_parent_exception AS direct_parent_exception, e.ultimate_parent_exception AS ultimate_parent_exception
