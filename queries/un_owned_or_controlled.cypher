MATCH (blocker)-[l:UN_LISTED_AS]->(:UNDesignated)
WHERE (coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2))
WITH collect(DISTINCT blocker) AS listed
MATCH (target:Company {number: $number})
OPTIONAL MATCH (target)<-[:OWNS|CONTROLS*1..5]-(up:Company)
WITH listed, target, [target] + [n IN collect(DISTINCT up) WHERE n <> target] AS closure
WITH listed, target, closure, listed AS lo0, listed AS hi0
WITH listed, target, closure,
     lo0 + [c IN closure WHERE NOT c IN lo0 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo0 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo0 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo1,
     hi0 + [c IN closure WHERE NOT c IN hi0 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi0 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi0 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi1
WITH listed, target, closure,
     lo1 + [c IN closure WHERE NOT c IN lo1 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo1 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo1 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo2,
     hi1 + [c IN closure WHERE NOT c IN hi1 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi1 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi1 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi2
WITH listed, target, closure,
     lo2 + [c IN closure WHERE NOT c IN lo2 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo2 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo2 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo3,
     hi2 + [c IN closure WHERE NOT c IN hi2 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi2 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi2 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi3
WITH listed, target, closure,
     lo3 + [c IN closure WHERE NOT c IN lo3 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo3 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo3 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo4,
     hi3 + [c IN closure WHERE NOT c IN hi3 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi3 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi3 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi4
WITH listed, target, closure,
     lo4 + [c IN closure WHERE NOT c IN lo4 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo4 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo4 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo5,
     hi4 + [c IN closure WHERE NOT c IN hi4 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi4 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi4 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi5
WITH listed, target, closure,
     lo5 + [c IN closure WHERE NOT c IN lo5 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo5 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo5 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo6,
     hi5 + [c IN closure WHERE NOT c IN hi5 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi5 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi5 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi6
WITH listed, target, closure,
     lo6 + [c IN closure WHERE NOT c IN lo6 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo6 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo6 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo7,
     hi6 + [c IN closure WHERE NOT c IN hi6 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi6 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi6 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi7
WITH listed, target, closure,
     lo7 + [c IN closure WHERE NOT c IN lo7 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo7 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN lo7 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS lo8,
     hi7 + [c IN closure WHERE NOT c IN hi7 AND (reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN hi7 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_hi] | t + s) >= 50 OR size([(c)<-[r:OWNS|CONTROLS]-(o) WHERE o IN hi7 AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50) | 1]) > 0)] AS hi8
WITH listed, target, closure, lo8 AS blocked_lo, hi8 AS blocked_hi
MATCH (target)<-[r:OWNS|CONTROLS]-(owner)
WHERE owner IN blocked_hi
WITH listed, blocked_lo, blocked_hi, target, owner, collect(r) AS edges
WITH listed, blocked_lo, blocked_hi, target, owner,
     reduce(t = 0.0, r IN edges | t + CASE WHEN owner IN blocked_lo AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL THEN r.shares_lo ELSE 0 END) AS lo_pct,
     reduce(t = 0.0, r IN edges | t + CASE WHEN r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL THEN r.shares_hi ELSE 0 END) AS hi_pct,
     [r IN edges WHERE owner IN blocked_lo AND (r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50)] AS control_edges
WHERE hi_pct > 0 OR size(control_edges) > 0
WITH listed, blocked_lo, blocked_hi, target, owner, lo_pct, hi_pct, control_edges,
     CASE WHEN owner IN listed THEN [[coalesce(owner.name, owner.number), coalesce(target.name, target.number)]]
          ELSE [p = (owner)<-[:OWNS|CONTROLS*1..5]-(s) WHERE s IN listed AND all(n IN nodes(p)[..-1] WHERE n IN blocked_hi) | reverse([n IN nodes(p) | coalesce(n.name, n.number)]) + [coalesce(target.name, target.number)]][..5] END AS paths
WITH target, collect({name: coalesce(owner.name, owner.number), kind: labels(owner)[0], listed: owner IN listed, blocked_by_rule: NOT owner IN listed,
              confirmed_blocked: owner IN blocked_lo,
              exact_id: EXISTS { MATCH (owner)-[x:UN_LISTED_AS]->(:UNDesignated) WHERE coalesce(x.exact_id, false) },
              dob_match: EXISTS { MATCH (owner)-[x:UN_LISTED_AS]->(:UNDesignated) WHERE x.match_strength = 'dob_match' },
              chains: size(paths), lo_pct: lo_pct, hi_pct: hi_pct, paths: paths,
              controls: size(control_edges) > 0, control_basis: [c IN control_edges | CASE WHEN c.appoints = 1 THEN 'right to appoint or remove directors' WHEN c.influence = 1 THEN 'significant influence or control' ELSE 'voting rights over 50%' END]}) AS blockers,
     sum(lo_pct) AS total_lo, sum(hi_pct) AS total_hi
OPTIONAL MATCH (target)-[listing:UN_LISTED_AS]->(:UNDesignated)
WHERE (coalesce(listing.exact_id, false) OR (NOT coalesce(listing.country_conflict, false) AND listing.candidates = 1 AND (NOT listing.alias_only OR listing.match_strength = 'dob_match') AND NOT coalesce(listing.name_lead, false) AND size(split(listing.normalised_name, ' ')) >= 2))
WITH target, blockers, count(listing) > 0 AS directly_listed
RETURN target.number AS number, target.name AS name, directly_listed, blockers
