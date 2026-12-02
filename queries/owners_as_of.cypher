MATCH (owner)-[r:OWNS|OWNED]->(target:Company {number: $number})
WHERE (r.notified_on IS NULL OR r.notified_on = '' OR r.notified_on <= $date)
  AND (type(r) = 'OWNS' OR r.ceased_on > $date)
RETURN coalesce(owner.key, owner.number) AS owner_id,
       coalesce(owner.name, owner.number) AS owner_name,
       labels(owner)[0] AS owner_type,
       r.shares_lo AS shares_lo, r.shares_hi AS shares_hi,
       r.notified_on AS notified_on, r.ceased_on AS ceased_on,
       CASE WHEN type(r) = 'OWNS' THEN 'current' ELSE 'ceased later' END AS status
ORDER BY r.shares_hi DESC, owner_name
