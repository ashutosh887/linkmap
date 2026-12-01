MATCH (t:Company {number: $number})<-[r:CONTROLS]-(c)
RETURN coalesce(c.key, c.number) AS controller_id,
       c.name AS controller_name,
       labels(c)[0] AS controller_type,
       r.appoints AS appoints,
       r.influence AS influence,
       r.voting_lo AS voting_lo,
       r.voting_hi AS voting_hi,
       r.notified_on AS notified_on,
       elementId(r) AS rel_id
ORDER BY controller_id
