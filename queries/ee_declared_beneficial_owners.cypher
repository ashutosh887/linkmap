MATCH (p:Person)-[b:BENEFICIAL_OWNER]->(c:Company {number: $number})
RETURN p.name AS beneficial_owner,
       p.nationality AS nationality,
       p.residence AS residence,
       b.method AS how_control_is_held,
       b.registered_on AS since
ORDER BY beneficial_owner
