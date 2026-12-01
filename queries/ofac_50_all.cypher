MATCH (blocker)-[l:LISTED_AS]->(:Sanctioned)
WHERE (coalesce(l.exact_id, false) OR (l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2))
WITH DISTINCT blocker
MATCH path = (blocker)-[:OWNS*1..6]->(target:Company)
WHERE all(r IN relationships(path) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL)
  AND none(n IN nodes(path)[1..-1] WHERE EXISTS { MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE (coalesce(l.exact_id, false) OR (l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2)) })
WITH target,
     reduce(lo = 1.0, r IN relationships(path) | lo * r.shares_lo / 100.0) AS path_lo,
     reduce(hi = 1.0, r IN relationships(path) | hi * r.shares_hi / 100.0) AS path_hi
WITH target, CASE WHEN sum(path_lo) * 100 > 100 THEN 100.0 ELSE sum(path_lo) * 100 END AS lo_pct,
     CASE WHEN sum(path_hi) * 100 > 100 THEN 100.0 ELSE sum(path_hi) * 100 END AS hi_pct
WHERE hi_pct >= 50
OPTIONAL MATCH (target)-[listing:LISTED_AS]->(:Sanctioned)
WHERE (coalesce(listing.exact_id, false) OR (listing.candidates = 1 AND NOT listing.alias_only AND size(split(listing.normalised_name, ' ')) >= 2))
WITH target, lo_pct, hi_pct, count(listing) > 0 AS directly_listed
RETURN target.number AS number, target.name AS name, lo_pct, hi_pct,
       lo_pct >= 50 AS confirmed, directly_listed
ORDER BY confirmed DESC, lo_pct DESC
