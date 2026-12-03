MATCH (c:Company {number: $number})
RETURN c.number AS number, c.name AS name, c.status AS status, c.external AS external
