MATCH p = (t:Company {number: $number})<-[:OWNS*1..6]-(o:Company)
WHERE (NOT EXISTS { (o)<-[:OWNS]-() } OR length(p) = 6)
  AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
RETURN o.number AS owner_id,
       o.name AS owner_name,
       coalesce(o.external, false) AS external,
       EXISTS { (o)<-[:OWNS]-() } AS beyond_cap,
       [(o)-[:HAS_FLAG]->(f:Flag) | f.type] AS flag_types,
       EXISTS { (o)<-[:CONTROLS]-() } AS controlled,
       count(*) AS chains,
       min(length(p)) AS hops
ORDER BY owner_id
