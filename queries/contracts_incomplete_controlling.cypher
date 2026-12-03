MATCH p = (t:Company {number: $number})<-[:OWNS*1..6]-(o:Company)
WHERE coalesce(o.external, false)
  AND NOT EXISTS { (o)<-[:OWNS]-() }
  AND all(r IN relationships(p) WHERE r.shares_lo >= 50)
  AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
RETURN o.number AS owner_id,
       o.name AS owner_name,
       min(length(p)) AS hops,
       head(collect([n IN nodes(p) | coalesce(n.name, n.number) + ' (' + n.number + ')'])) AS chain,
       head(collect([r IN relationships(p) | toString(r.shares_lo) + '-' + toString(r.shares_hi)])) AS bands
ORDER BY hops, owner_id
