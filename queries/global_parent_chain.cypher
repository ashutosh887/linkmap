MATCH (e:Entity {lei: $lei})
MATCH path = (p:Entity)-[:CONSOLIDATES*1..12]->(e)
WITH e, p, path, [r IN relationships(path) | r.kind] AS kinds
WITH e, p, min(length(path)) AS hops,
     min(CASE WHEN all(k IN kinds WHERE k = 'direct') THEN length(path) END) AS direct_hops
OPTIONAL MATCH (p)-[d:CONSOLIDATES {kind: 'direct'}]->(e)
OPTIONAL MATCH (p)-[u:CONSOLIDATES {kind: 'ultimate'}]->(e)
RETURN p.lei AS lei, p.name AS name, p.country AS country, p.entity_status AS entity_status,
       p.ra AS registration_authority, p.ra_entity_id AS registration_id, hops, direct_hops,
       d IS NOT NULL AS direct_parent, u IS NOT NULL AS ultimate_parent,
       coalesce(d.accounting_standard, u.accounting_standard) AS accounting_standard,
       coalesce(d.relationship_status, u.relationship_status) AS relationship_status
ORDER BY coalesce(direct_hops, 99), hops, lei
