MATCH (e:Entity {lei: $lei})
MATCH path = (x:Entity)-[:CONSOLIDATES*0..12]->(e)
WITH x, min(length(path)) AS hops
MATCH (x)-[l:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->(d)
RETURN CASE type(l) WHEN 'LISTED_AS' THEN 'OFAC' WHEN 'UK_LISTED_AS' THEN 'UK' ELSE 'EU' END AS regime,
       x.lei AS lei, x.name AS name, x.country AS country, hops,
       d.list_id AS list_id, d.name AS list_name, d.programme AS programme,
       l.method AS method, l.match_strength AS match_strength, l.normalised_name AS normalised_name, l.name_field AS name_field,
       l.candidates AS candidates, l.lei_candidates AS lei_candidates, l.alias_only AS alias_only,
       l.country_conflict AS country_conflict, l.list_countries AS list_countries, l.strong AS strong
ORDER BY regime, hops, strong DESC, list_id, lei
