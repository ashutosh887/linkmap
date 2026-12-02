MATCH (blocker)-[l:LISTED_AS]->(:Sanctioned)
WHERE (coalesce(l.exact_id, false) OR (l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2))
WITH DISTINCT blocker
MATCH path = (blocker)-[:OWNS*1..6]->(target:Company {number: $number})
WHERE all(r IN relationships(path) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL)
  AND none(n IN nodes(path)[1..-1] WHERE EXISTS { MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE (coalesce(l.exact_id, false) OR (l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2)) })
WITH target, blocker, path,
     reduce(lo = 1.0, r IN relationships(path) | lo * r.shares_lo / 100.0) AS path_lo,
     reduce(hi = 1.0, r IN relationships(path) | hi * r.shares_hi / 100.0) AS path_hi
WITH target, blocker, count(path) AS chains, sum(path_lo) * 100 AS lo_pct, sum(path_hi) * 100 AS hi_pct,
     collect([n IN nodes(path) | coalesce(n.name, n.number)]) AS paths
WITH target, collect({name: blocker.name, kind: labels(blocker)[0], exact_id: EXISTS { MATCH (blocker)-[x:LISTED_AS]->(:Sanctioned) WHERE coalesce(x.exact_id, false) },
              dob_match: EXISTS { MATCH (blocker)-[x:LISTED_AS]->(:Sanctioned) WHERE x.match_strength = 'dob_match' },
                      chains: chains, lo_pct: lo_pct, hi_pct: hi_pct, paths: paths}) AS blockers,
     sum(lo_pct) AS total_lo, sum(hi_pct) AS total_hi
WITH target, blockers, CASE WHEN total_lo > 100 THEN 100.0 ELSE total_lo END AS lo_pct,
     CASE WHEN total_hi > 100 THEN 100.0 ELSE total_hi END AS hi_pct
OPTIONAL MATCH (target)-[listing:LISTED_AS]->(:Sanctioned)
WHERE (coalesce(listing.exact_id, false) OR (listing.candidates = 1 AND NOT listing.alias_only AND size(split(listing.normalised_name, ' ')) >= 2))
WITH target, lo_pct, hi_pct, blockers, count(listing) > 0 AS directly_listed
RETURN target.number AS number, target.name AS name,
       lo_pct, hi_pct,
       lo_pct >= 50 AS confirmed, hi_pct >= 50 AS possible,
       directly_listed, blockers
