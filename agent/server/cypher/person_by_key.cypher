MATCH (p:Person {key: $key})
RETURN id(p) AS id, p.key AS key, p.name AS name
