MATCH (target:Company {number: $number})
WHERE NOT EXISTS { MATCH (target)-[d:LISTED_AS]->(:Sanctioned) WHERE (coalesce(d.exact_id, false) OR (NOT coalesce(d.country_conflict, false) AND d.candidates = 1 AND (NOT d.alias_only OR d.match_strength = 'dob_match') AND NOT coalesce(d.name_lead, false) AND size(split(d.normalised_name, ' ')) >= 2)) }
MATCH (target)<-[:OWNS*1..6]-(reached)
WHERE reached <> target
WITH target, collect(DISTINCT reached) AS parties
OPTIONAL MATCH (target)<-[:OWNS*1..5]-(up:Company)
WITH target, parties, [target] + [n IN collect(DISTINCT up) WHERE n <> target] AS closure
WITH target, parties, closure, [c IN closure | [(c)<-[r:OWNS]-(o) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | [o, r.shares_lo]]] AS stakes
UNWIND parties AS party
WITH target, closure, stakes, party
WHERE NOT EXISTS { MATCH (party)-[l:LISTED_AS]->(:Sanctioned) WHERE (coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)) }
WITH target, closure, stakes, party, [(party)-[:OWNS]->(k) | k] AS kids
WITH target, closure, stakes, party, kids, [party] AS lo0
WITH target, closure, stakes, party, kids, lo0, lo0 + [i IN range(0, size(closure) - 1) WHERE CASE WHEN closure[i] IN kids AND NOT closure[i] IN lo0 THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN lo0 | x[1]] | t + s) >= 50 ELSE false END | closure[i]] AS lo1
WITH target, closure, stakes, party, kids, lo1, CASE WHEN size(lo1) = size(lo0) THEN lo1 ELSE lo1 + [i IN range(0, size(closure) - 1) WHERE CASE WHEN NOT closure[i] IN lo1 THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN lo1 | x[1]] | t + s) >= 50 ELSE false END | closure[i]] END AS lo2
WITH target, closure, stakes, party, kids, lo2, CASE WHEN size(lo2) = size(lo1) THEN lo2 ELSE lo2 + [i IN range(0, size(closure) - 1) WHERE CASE WHEN NOT closure[i] IN lo2 THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN lo2 | x[1]] | t + s) >= 50 ELSE false END | closure[i]] END AS lo3
WITH target, closure, stakes, party, kids, lo3, CASE WHEN size(lo3) = size(lo2) THEN lo3 ELSE lo3 + [i IN range(0, size(closure) - 1) WHERE CASE WHEN NOT closure[i] IN lo3 THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN lo3 | x[1]] | t + s) >= 50 ELSE false END | closure[i]] END AS lo4
WITH target, closure, stakes, party, kids, lo4, CASE WHEN size(lo4) = size(lo3) THEN lo4 ELSE lo4 + [i IN range(0, size(closure) - 1) WHERE CASE WHEN NOT closure[i] IN lo4 THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN lo4 | x[1]] | t + s) >= 50 ELSE false END | closure[i]] END AS lo5
WITH target, closure, stakes, party, kids, lo5, CASE WHEN size(lo5) = size(lo4) THEN lo5 ELSE lo5 + [i IN range(0, size(closure) - 1) WHERE CASE WHEN NOT closure[i] IN lo5 THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN lo5 | x[1]] | t + s) >= 50 ELSE false END | closure[i]] END AS lo6
WITH target, closure, stakes, party, kids, lo6, CASE WHEN size(lo6) = size(lo5) THEN lo6 ELSE lo6 + [i IN range(0, size(closure) - 1) WHERE CASE WHEN NOT closure[i] IN lo6 THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN lo6 | x[1]] | t + s) >= 50 ELSE false END | closure[i]] END AS lo7
WITH target, closure, stakes, party, kids, lo7, CASE WHEN size(lo7) = size(lo6) THEN lo7 ELSE lo7 + [i IN range(0, size(closure) - 1) WHERE CASE WHEN NOT closure[i] IN lo7 THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN lo7 | x[1]] | t + s) >= 50 ELSE false END | closure[i]] END AS lo8
WITH party, CASE WHEN size(lo8) = 1 AND NOT target IN kids THEN 0.0 ELSE reduce(t = 0.0, s IN [x IN stakes[0] WHERE x[0] IN lo8 | x[1]] | t + s) END AS lo_pct
WHERE lo_pct >= 50
RETURN coalesce(party.key, party.number) AS party_id,
       party.name AS party_name,
       labels(party)[0] AS party_kind,
       CASE WHEN lo_pct > 100 THEN 100.0 ELSE lo_pct END AS lo_pct
ORDER BY lo_pct DESC, party_id
LIMIT 5
