MATCH (n)-[l:UK_LISTED_AS]->(u:UKDesignated)
WHERE coalesce(n.key, n.number) = $owner_id
RETURN u.uk_id AS uk_id, u.name AS uk_name, u.regime AS regime,
       l.method AS method, l.confidence AS confidence, l.alias_only AS alias_only,
       coalesce(l.exact_id, false) AS exact_id,
       labels(n)[0] AS kind, l.match_strength AS match_strength
