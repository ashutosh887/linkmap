MATCH (blocker)-[l:EU_LISTED_AS]->(:EUDesignated)
WHERE coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2)
WITH DISTINCT blocker
MATCH (blocker)-[:OWNS|CONTROLS*1..6]->(target:Company)
WITH DISTINCT blocker, target
OPTIONAL MATCH path = (blocker)-[:OWNS*1..6]->(target)
WHERE all(r IN relationships(path) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL)
  AND none(n IN nodes(path)[1..-1] WHERE EXISTS { MATCH (n)-[x:EU_LISTED_AS]->(:EUDesignated) WHERE coalesce(x.exact_id, false) OR (NOT coalesce(x.country_conflict, false) AND x.candidates = 1 AND NOT x.alias_only AND size(split(x.normalised_name, ' ')) >= 2) })
WITH blocker, target, collect(path) AS paths
OPTIONAL MATCH (blocker)-[c:OWNS|CONTROLS]->(target)
WHERE c.appoints = 1 OR c.influence = 1 OR c.voting_lo >= 50
WITH blocker, target, paths, collect(c) AS control_edges
WITH blocker, target, paths, control_edges,
     reduce(total = 0.0, p IN paths | total + reduce(lo = 1.0, r IN relationships(p) | lo * r.shares_lo / 100.0)) * 100 AS lo_pct,
     reduce(total = 0.0, p IN paths | total + reduce(hi = 1.0, r IN relationships(p) | hi * r.shares_hi / 100.0)) * 100 AS hi_pct
WHERE hi_pct > 0 OR size(control_edges) > 0
WITH target,
     collect({name: blocker.name, kind: labels(blocker)[0],
              exact_id: EXISTS { MATCH (blocker)-[x:EU_LISTED_AS]->(:EUDesignated) WHERE coalesce(x.exact_id, false) },
              dob_match: EXISTS { MATCH (blocker)-[x:EU_LISTED_AS]->(:EUDesignated) WHERE x.match_strength = 'dob_match' },
              chains: size(paths), lo_pct: lo_pct, hi_pct: hi_pct,
              controls: size(control_edges) > 0,
              control_basis: [c IN control_edges | CASE WHEN c.appoints = 1 THEN 'right to appoint or remove directors' WHEN c.influence = 1 THEN 'significant influence or control' ELSE 'voting rights over 50%' END],
              paths: [p IN paths | [n IN nodes(p) | coalesce(n.name, n.number)]]}) AS blockers
OPTIONAL MATCH (target)-[listing:EU_LISTED_AS]->(:EUDesignated)
WHERE coalesce(listing.exact_id, false) OR (NOT coalesce(listing.country_conflict, false) AND listing.candidates = 1 AND NOT listing.alias_only AND size(split(listing.normalised_name, ' ')) >= 2)
WITH target, blockers, count(listing) > 0 AS directly_listed
RETURN target.number AS number, target.name AS name, directly_listed, blockers
