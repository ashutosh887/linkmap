MATCH path = (t:Company {number: $number})<-[:OWNS*1..6]-(o)
WHERE o <> t
  AND NOT EXISTS { MATCH (t)-[d:LISTED_AS]->(:Sanctioned) WHERE (coalesce(d.exact_id, false) OR (d.candidates = 1 AND NOT d.alias_only AND size(split(d.normalised_name, ' ')) >= 2)) }
  AND all(r IN relationships(path) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL)
  AND none(n IN nodes(path)[1..] WHERE EXISTS { MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE (coalesce(l.exact_id, false) OR (l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2)) })
WITH o, sum(reduce(lo = 1.0, r IN relationships(path) | lo * r.shares_lo / 100.0)) * 100 AS lo_pct
WHERE lo_pct >= 50
RETURN coalesce(o.key, o.number) AS party_id,
       o.name AS party_name,
       labels(o)[0] AS party_kind,
       CASE WHEN lo_pct > 100 THEN 100.0 ELSE lo_pct END AS lo_pct
ORDER BY lo_pct DESC, party_id
LIMIT 5
