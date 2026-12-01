MATCH p = (t:Company {number: $number})<-[:OWNS*1..4]-(o)
WHERE NOT EXISTS { (o)<-[:OWNS]-() }
  AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
WITH o,
     reduce(s = 1.0, x IN relationships(p) | s * x.shares_lo / 100.0) * 100 AS chain_lo,
     reduce(s = 1.0, x IN relationships(p) | s * x.shares_hi / 100.0) * 100 AS chain_hi
WITH o, count(*) AS chains, sum(chain_lo) AS raw_lo, sum(chain_hi) AS raw_hi
RETURN coalesce(o.key, o.number) AS owner_id,
       o.name AS owner_name,
       labels(o)[0] AS owner_type,
       chains,
       CASE WHEN raw_lo > 100 THEN 100.0 ELSE raw_lo END AS eff_lo,
       CASE WHEN raw_hi > 100 THEN 100.0 ELSE raw_hi END AS eff_hi
ORDER BY eff_hi DESC, owner_id
