MATCH p = (t:Company {number: $number})<-[:OWNS|CONTROLS*1..6]-(s)
WHERE all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
WITH p, s,
     [(s)-[l:LISTED_AS]->(x:Sanctioned) WHERE coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2) | 'ofac:' + x.sdn_id] AS ofac,
     [(s)-[l:UK_LISTED_AS]->(x:UKDesignated) WHERE coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2) | 'uk:' + x.uk_id] AS uk,
     [(s)-[l:EU_LISTED_AS]->(x:EUDesignated) WHERE coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2) | 'eu:' + x.list_id] AS eu
WHERE size(ofac) + size(uk) + size(eu) > 0
RETURN [n IN reverse(nodes(p)) | {id: coalesce(n.number, n.key), name: coalesce(n.name, n.number), kind: labels(n)[0]}] AS nodes,
       [r IN reverse(relationships(p)) | {type: type(r), shares_lo: r.shares_lo, shares_hi: r.shares_hi, voting_lo: r.voting_lo,
                                          appoints: r.appoints, influence: r.influence, notified_on: r.notified_on}] AS edges,
       ofac, uk, eu
ORDER BY size(edges)
LIMIT 40
