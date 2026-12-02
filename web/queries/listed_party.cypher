MATCH (n)-[l:LISTED_AS]->(s:Sanctioned)
WHERE coalesce(n.key, n.number) = $owner_id
RETURN s.sdn_id AS sdn_id, s.name AS sdn_name, s.programs AS programs,
       l.method AS method, l.confidence AS confidence, l.alias_only AS alias_only,
       coalesce(l.exact_id, false) AS exact_id,
       labels(n)[0] AS kind, l.match_strength AS match_strength
