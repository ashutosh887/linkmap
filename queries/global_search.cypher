MATCH (e:Entity)
WHERE e.lei = toUpper($text) OR toUpper(e.name) STARTS WITH toUpper($text)
   OR any(n IN coalesce(e.other_names, []) WHERE toUpper(n) STARTS WITH toUpper($text))
RETURN e.lei AS lei, e.name AS name, e.country AS country, e.entity_status AS entity_status
ORDER BY CASE WHEN e.lei = toUpper($text) THEN 0 ELSE 1 END, size(e.name), e.name
LIMIT 20
