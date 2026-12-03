MATCH (c:Company {number: $number})-[:HAS_LEI]->(e:LegalEntity)<-[r:CONSOLIDATES]-(p:LegalEntity)
RETURN e.lei AS lei, r.kind AS kind, p.lei AS parent_lei, p.name AS parent_name, p.country AS country,
       p.ra AS registration_authority, p.ra_entity_id AS registration_id, r.in_psc_chain AS in_psc_chain
ORDER BY kind, parent_name
