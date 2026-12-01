MATCH p = (t:Company {number: $number})<-[:OWNS*1..4]-(o)
WHERE NOT EXISTS { (o)<-[:OWNS]-() }
  AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
UNWIND relationships(p) AS r
WITH DISTINCT r
RETURN id(r) AS rel_id,
       coalesce(startNode(r).key, startNode(r).number) AS from_id,
       coalesce(startNode(r).name, startNode(r).number) AS from_name,
       labels(startNode(r))[0] AS from_type,
       coalesce(endNode(r).key, endNode(r).number) AS to_id,
       coalesce(endNode(r).name, endNode(r).number) AS to_name,
       labels(endNode(r))[0] AS to_type,
       r.shares_lo AS shares_lo,
       r.shares_hi AS shares_hi
