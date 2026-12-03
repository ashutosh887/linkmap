MATCH (target:Company {number: $number})
WHERE NOT EXISTS { MATCH (target)-[d:LISTED_AS]->(:Sanctioned) WHERE (coalesce(d.exact_id, false) OR (d.candidates = 1 AND NOT d.alias_only AND size(split(d.normalised_name, ' ')) >= 2)) }
OPTIONAL MATCH (target)<-[:OWNS*1..5]-(up:Company)
WITH target, [target] + [n IN collect(DISTINCT up) WHERE n <> target] AS closure
MATCH (target)<-[:OWNS*1..6]-(party)
WHERE party <> target AND NOT EXISTS { MATCH (party)-[l:LISTED_AS]->(:Sanctioned) WHERE (coalesce(l.exact_id, false) OR (l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2)) }
WITH DISTINCT target, closure, party
WITH target, closure, party, [party] AS lo0
WITH target, closure, party, lo0 + [c IN closure WHERE NOT c IN lo0 AND reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo0 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50] AS lo1
WITH target, closure, party, lo1 + [c IN closure WHERE NOT c IN lo1 AND reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo1 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50] AS lo2
WITH target, closure, party, lo2 + [c IN closure WHERE NOT c IN lo2 AND reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo2 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50] AS lo3
WITH target, closure, party, lo3 + [c IN closure WHERE NOT c IN lo3 AND reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo3 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50] AS lo4
WITH target, closure, party, lo4 + [c IN closure WHERE NOT c IN lo4 AND reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo4 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50] AS lo5
WITH target, closure, party, lo5 + [c IN closure WHERE NOT c IN lo5 AND reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo5 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50] AS lo6
WITH target, closure, party, lo6 + [c IN closure WHERE NOT c IN lo6 AND reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo6 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50] AS lo7
WITH target, closure, party, lo7 + [c IN closure WHERE NOT c IN lo7 AND reduce(t = 0.0, s IN [(c)<-[r:OWNS]-(o) WHERE o IN lo7 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) >= 50] AS lo8
WITH target, party, reduce(t = 0.0, s IN [(target)<-[r:OWNS]-(o) WHERE o IN lo8 AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL | r.shares_lo] | t + s) AS lo_pct
WHERE lo_pct >= 50
RETURN coalesce(party.key, party.number) AS party_id,
       party.name AS party_name,
       labels(party)[0] AS party_kind,
       CASE WHEN lo_pct > 100 THEN 100.0 ELSE lo_pct END AS lo_pct
ORDER BY lo_pct DESC, party_id
LIMIT 5
