MATCH (x:Entity)-[l:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->()
WHERE l.strong
WITH x, collect(DISTINCT CASE type(l) WHEN 'LISTED_AS' THEN 'OFAC' WHEN 'UK_LISTED_AS' THEN 'UK' ELSE 'EU' END) AS regimes
MATCH (x)-[:CONSOLIDATES*1..12]->(e:Entity)
RETURN DISTINCT e.lei AS lei, e.name AS name, e.country AS country, x.lei AS listed_parent, x.name AS listed_parent_name,
       x.country AS listed_parent_country, regimes
ORDER BY lei, listed_parent
