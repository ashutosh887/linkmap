MATCH (c:Company)
WHERE c.number = $query OR toLower(c.name) CONTAINS toLower($query)
WITH c, EXISTS { (c)<-[:OWNS]-() } AS has_owners
RETURN c.number AS number, c.name AS name, has_owners
ORDER BY has_owners DESC, size(c.name), c.name
LIMIT 25
