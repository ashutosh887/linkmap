MATCH (t:Company {number: $number})<-[r:OWNS|CONTROLS]-(o)
RETURN coalesce(o.number, o.key) AS owner_id, o.name AS owner_name, labels(o)[0] AS owner_kind, type(r) AS type,
       r.shares_lo AS shares_lo, r.shares_hi AS shares_hi, r.voting_lo AS voting_lo, r.voting_hi AS voting_hi,
       r.appoints AS appoints, r.influence AS influence, r.notified_on AS notified_on
ORDER BY owner_id, notified_on
