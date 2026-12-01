MATCH p = (t:Company {number: $number})<-[:OWNS*1..4]-(o)
WHERE NOT EXISTS { (o)<-[:OWNS]-() }
  AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
RETURN coalesce(o.key, o.number) AS owner_id,
       o.name AS owner_name,
       labels(o)[0] AS owner_type,
       length(p) AS hops,
       [x IN reverse(nodes(p)) | coalesce(x.name, x.number)] AS path,
       [x IN reverse(relationships(p)) | x.shares_lo] AS lo_stakes,
       [x IN reverse(relationships(p)) | x.shares_hi] AS hi_stakes,
       reduce(s = 1.0, x IN relationships(p) | s * x.shares_lo / 100.0) * 100 AS chain_lo,
       reduce(s = 1.0, x IN relationships(p) | s * x.shares_hi / 100.0) * 100 AS chain_hi,
       [x IN relationships(p) | elementId(x)] AS rel_ids
ORDER BY owner_id, hops
