MATCH (f:Company {jurisdiction: 'foreign'})-[r:OWNS]->(c:Company {number: $number})
RETURN f.name AS owner,
       f.country AS country,
       f.foreign_id AS registration_code,
       r.pct AS pct,
       r.basis AS basis,
       r.notified_on AS since
ORDER BY pct DESC, owner
