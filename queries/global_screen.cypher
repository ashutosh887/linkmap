MATCH (e:Entity {lei: $lei})
MATCH path = (x:Entity)-[:CONSOLIDATES*0..12]->(e)
WITH x, min(length(path)) AS hops
OPTIONAL MATCH (x)-[l:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->()
WITH x, hops, CASE type(l) WHEN 'LISTED_AS' THEN 'OFAC' WHEN 'UK_LISTED_AS' THEN 'UK' WHEN 'EU_LISTED_AS' THEN 'EU' END AS listed_under, l.strong AS strong
UNWIND ['EU', 'OFAC', 'UK'] AS regime
WITH regime,
     collect(DISTINCT CASE WHEN listed_under = regime AND strong AND hops = 0 THEN x.lei END) AS self_strong,
     collect(DISTINCT CASE WHEN listed_under = regime AND strong AND hops > 0 THEN x.lei END) AS parents_strong,
     collect(DISTINCT CASE WHEN listed_under = regime AND NOT strong THEN x.lei END) AS leads
RETURN regime,
       CASE WHEN size(self_strong) > 0 THEN 'LISTED'
            WHEN size(parents_strong) > 0 THEN 'CONTROL INDICATED, PERCENTAGE UNKNOWN'
            WHEN size(leads) > 0 THEN 'LEAD ONLY'
            ELSE 'NO LISTING FOUND' END AS verdict,
       size(self_strong) > 0 AS self_listed, size(parents_strong) AS listed_parents, size(leads) AS lead_entities
ORDER BY regime
