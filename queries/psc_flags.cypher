MATCH (c:Company {number: $number})-[h:HAS_FLAG]->(f:Flag)
RETURN f.type AS type, f.category AS category, f.description AS description, h.since AS since, h.until AS until
ORDER BY category, type
