MATCH (blocker)-[l:UK_LISTED_AS]->(:UKDesignated)
WHERE coalesce(l.exact_id, false) OR (l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2)
WITH DISTINCT blocker
MATCH (blocker)-[:OWNS|CONTROLS*1..6]->(target:Company)
WITH DISTINCT blocker, target
OPTIONAL MATCH path = (blocker)-[:OWNS*1..6]->(target)
WHERE all(r IN relationships(path) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL)
WITH blocker, target, collect(path) AS paths
OPTIONAL MATCH (blocker)-[c:OWNS|CONTROLS]->(target)
WHERE c.appoints = 1 OR c.influence = 1 OR c.voting_lo >= 50
WITH blocker, target, paths, collect(c) AS control_edges
WITH blocker, target, paths, control_edges,
     reduce(total = 0.0, p IN paths | total + reduce(lo = 1.0, r IN relationships(p) |
       lo * (r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] THEN 0.0001 ELSE 0.0 END) / 100.0)) * 100 AS raw_lo,
     reduce(total = 0.0, p IN paths | total + reduce(hi = 1.0, r IN relationships(p) | hi * r.shares_hi / 100.0)) * 100 AS raw_hi
WITH blocker, target, paths, control_edges,
     CASE WHEN raw_lo > 100 THEN 100.0 ELSE raw_lo END AS lo_pct,
     CASE WHEN raw_hi > 100 THEN 100.0 ELSE raw_hi END AS hi_pct
WHERE hi_pct > 50 OR size(control_edges) > 0
WITH target,
     collect({name: blocker.name, kind: labels(blocker)[0],
              exact_id: EXISTS { MATCH (blocker)-[x:UK_LISTED_AS]->(:UKDesignated) WHERE coalesce(x.exact_id, false) },
              dob_match: EXISTS { MATCH (blocker)-[x:UK_LISTED_AS]->(:UKDesignated) WHERE x.match_strength = 'dob_match' },
              lo_pct: lo_pct, hi_pct: hi_pct,
              holds_over_50: lo_pct > 50, may_hold_over_50: hi_pct > 50,
              controls: size(control_edges) > 0,
              control_basis: [c IN control_edges | CASE WHEN c.appoints = 1 THEN 'right to appoint or remove directors' WHEN c.influence = 1 THEN 'significant influence or control' ELSE 'voting rights over 50%' END],
              paths: [p IN paths | [n IN nodes(p) | coalesce(n.name, n.number)]]}) AS blockers
OPTIONAL MATCH (target)-[listing:UK_LISTED_AS]->(:UKDesignated)
WHERE coalesce(listing.exact_id, false) OR (listing.candidates = 1 AND NOT listing.alias_only AND size(split(listing.normalised_name, ' ')) >= 2)
WITH target, blockers, count(listing) > 0 AS directly_designated
RETURN target.number AS number, target.name AS name, directly_designated,
       any(b IN blockers WHERE b.holds_over_50) AS owned,
       any(b IN blockers WHERE b.may_hold_over_50) AS owned_possible,
       any(b IN blockers WHERE b.controls) AS controlled,
       blockers
