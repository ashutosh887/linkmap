MATCH (a:Company)-[:OWNS]->(b:Company)
WHERE EXISTS { (b)-[:OWNS]->(:Company) }
MATCH p = (b)-[:OWNS*3..13]->(a)
WHERE all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
  AND all(x IN nodes(p) WHERE x:Company AND a.number <= x.number)
WITH DISTINCT [a] + nodes(p)[..-1] AS members
RETURN size(members) AS size, [m IN members | m.number] AS numbers, [m IN members | coalesce(m.name, '')] AS names
ORDER BY size DESC, numbers
