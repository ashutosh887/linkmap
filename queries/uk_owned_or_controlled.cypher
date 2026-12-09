MATCH (blocker)-[l:UK_LISTED_AS]->(:UKDesignated)
WHERE (coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2))
WITH DISTINCT blocker
MATCH (target:Company {number: $number})
WHERE EXISTS { MATCH (blocker)-[:OWNS|CONTROLS*1..6]->(target) }
OPTIONAL MATCH (target)<-[:OWNS|CONTROLS*1..5]-(up:Company)
WITH blocker, target, [target] + [n IN collect(DISTINCT up) WHERE n <> target] AS closure
WITH blocker, target, closure, [blocker] AS lo0, [blocker] AS hi0
WITH blocker, target, closure,
     lo0 + [c IN closure WHERE NOT c IN lo0 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo0 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo0 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo1,
     hi0 + [c IN closure WHERE NOT c IN hi0 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi0 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi0 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi1
WITH blocker, target, closure,
     lo1 + [c IN closure WHERE NOT c IN lo1 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo1 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo1 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo2,
     hi1 + [c IN closure WHERE NOT c IN hi1 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi1 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi1 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi2
WITH blocker, target, closure,
     lo2 + [c IN closure WHERE NOT c IN lo2 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo2 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo2 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo3,
     hi2 + [c IN closure WHERE NOT c IN hi2 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi2 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi2 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi3
WITH blocker, target, closure,
     lo3 + [c IN closure WHERE NOT c IN lo3 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo3 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo3 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo4,
     hi3 + [c IN closure WHERE NOT c IN hi3 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi3 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi3 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi4
WITH blocker, target, closure,
     lo4 + [c IN closure WHERE NOT c IN lo4 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo4 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo4 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo5,
     hi4 + [c IN closure WHERE NOT c IN hi4 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi4 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi4 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi5
WITH blocker, target, closure,
     lo5 + [c IN closure WHERE NOT c IN lo5 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo5 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo5 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo6,
     hi5 + [c IN closure WHERE NOT c IN hi5 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi5 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi5 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi6
WITH blocker, target, closure,
     lo6 + [c IN closure WHERE NOT c IN lo6 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo6 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo6 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo7,
     hi6 + [c IN closure WHERE NOT c IN hi6 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi6 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi6 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi7
WITH blocker, target, closure,
     lo7 + [c IN closure WHERE NOT c IN lo7 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo7 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo7 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo8,
     hi7 + [c IN closure WHERE NOT c IN hi7 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi7 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) > 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi7 AND (r.appoints = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi8
WITH blocker, target, closure, lo8 AS held_lo, hi8 AS held_hi
WITH blocker, target, held_lo, held_hi,
     reduce(t = 0.0, s IN [(target)<-[r:OWNS]-(o) WHERE o IN held_lo AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END] | t + s) AS raw_lo,
     reduce(t = 0.0, s IN [(target)<-[r:OWNS]-(o) WHERE o IN held_hi AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) AS raw_hi,
     [(target)<-[r:OWNS|CONTROLS]-(o) WHERE o IN held_lo AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | r] AS control_edges
WITH blocker, target, held_hi, control_edges,
     CASE WHEN raw_lo > 100 THEN 100.0 ELSE raw_lo END AS lo_pct,
     CASE WHEN raw_hi > 100 THEN 100.0 ELSE raw_hi END AS hi_pct
WHERE hi_pct > 50 OR size(control_edges) > 0
WITH blocker, target, control_edges, lo_pct, hi_pct,
     [p = (blocker)-[:OWNS|CONTROLS*1..6]->(target) WHERE all(n IN nodes(p)[1..-1] WHERE n IN held_hi) | [n IN nodes(p) | coalesce(n.name, n.number)]][..5] AS paths
WITH target,
     collect({name: coalesce(blocker.name, blocker.number), kind: labels(blocker)[0],
              exact_id: EXISTS { MATCH (blocker)-[x:UK_LISTED_AS]->(:UKDesignated) WHERE coalesce(x.exact_id, false) },
              dob_match: EXISTS { MATCH (blocker)-[x:UK_LISTED_AS]->(:UKDesignated) WHERE x.match_strength = 'dob_match' },
              chains: size(paths), lo_pct: lo_pct, hi_pct: hi_pct,
              holds_over_50: lo_pct > 50, may_hold_over_50: hi_pct > 50,
              controls: size(control_edges) > 0,
              control_basis: [c IN control_edges | CASE WHEN c.appoints = 1 THEN 'right to appoint or remove directors' WHEN c.influence = 1 THEN 'significant influence or control' ELSE 'voting rights over 50%' END],
              paths: paths}) AS blockers
OPTIONAL MATCH (target)-[listing:UK_LISTED_AS]->(:UKDesignated)
WHERE (coalesce(listing.exact_id, false) OR (listing.candidates = 1 AND (NOT listing.alias_only OR listing.match_strength = 'dob_match') AND NOT coalesce(listing.name_lead, false) AND size(split(listing.normalised_name, ' ')) >= 2))
WITH target, blockers, count(listing) > 0 AS directly_designated
RETURN target.number AS number, target.name AS name, directly_designated,
       any(b IN blockers WHERE b.holds_over_50) AS owned,
       any(b IN blockers WHERE b.may_hold_over_50) AS owned_possible,
       any(b IN blockers WHERE b.controls) AS controlled,
       blockers
