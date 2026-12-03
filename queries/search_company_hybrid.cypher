CALL () {
  MATCH (c:Company)
  SEARCH c IN (FULLTEXT INDEX company_name FOR $exact LIMIT 10) SCORE AS score
  RETURN 'exact' AS list, c.number AS number, c.name AS name, c.status AS status, score
  UNION ALL
  MATCH (c:Company)
  SEARCH c IN (FULLTEXT INDEX company_name FOR $prefix LIMIT 10) SCORE AS score
  RETURN 'prefix' AS list, c.number AS number, c.name AS name, c.status AS status, score
  UNION ALL
  MATCH (c:Company)
  SEARCH c IN (FULLTEXT INDEX company_name FOR $fuzzy LIMIT 10) SCORE AS score
  RETURN 'fuzzy' AS list, c.number AS number, c.name AS name, c.status AS status, score
}
RETURN list, number, name, status, score
