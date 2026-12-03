UNWIND $rel_ids AS rid
MATCH (o)-[r]->(c:Company)
WHERE elementId(r) = rid
RETURN rid, coalesce(o.number, o.key) AS owner_id, c.number AS owned, type(r) AS type,
       r.shares_lo AS shares_lo, r.shares_hi AS shares_hi, r.notified_on AS notified_on
