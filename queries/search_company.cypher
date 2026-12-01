MATCH (c:Company)
SEARCH c IN (FULLTEXT INDEX company_name FOR $q LIMIT 10) SCORE AS score
RETURN c.number AS number, c.name AS name, c.status AS status, score
ORDER BY score DESC, number
