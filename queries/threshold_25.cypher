MATCH p = (t:Company {number: $number})<-[:OWNS*1..4]-(o)
WHERE NOT EXISTS { (o)<-[:OWNS]-() }
  AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
WITH o,
     reduce(s = 1.0, x IN relationships(p) | s * x.shares_lo / 100.0) * 100 AS chain_lo,
     reduce(s = 1.0, x IN relationships(p) | s * x.shares_hi / 100.0) * 100 AS chain_hi
WITH o, count(*) AS chains, sum(chain_lo) AS raw_lo, sum(chain_hi) AS raw_hi
WITH o, chains,
     CASE WHEN raw_lo > 100 THEN 100.0 ELSE raw_lo END AS eff_lo,
     CASE WHEN raw_hi > 100 THEN 100.0 ELSE raw_hi END AS eff_hi
WHERE eff_hi >= 25
RETURN coalesce(o.key, o.number) AS owner_id,
       o.name AS owner_name,
       chains,
       eff_lo,
       eff_hi,
       CASE WHEN eff_lo >= 25 THEN 'confirmed' ELSE 'possible' END AS verdict
ORDER BY verdict, eff_hi DESC, owner_id
