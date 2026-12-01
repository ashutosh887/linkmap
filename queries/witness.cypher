CALL {
  MATCH ()-[r:OWNS|CONTROLS]->()
  RETURN count(r) AS n
}
MATCH p = (t:Company {number: $number})<-[:OWNS*1..4]-(o)
WHERE NOT EXISTS { (o)<-[:OWNS]-() }
  AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
WITH n, o, [x IN relationships(p) | elementId(x)] AS rel_ids
UNWIND rel_ids AS rid
WITH n, o, count(DISTINCT rid) AS k
RETURN coalesce(o.key, o.number) AS owner_id, k, n, toString(k) + ' of ' + toString(n) AS witness
ORDER BY owner_id
