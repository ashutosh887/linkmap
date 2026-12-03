MATCH (e:Entity)
RETURN coalesce(e.country, '') AS country, count(*) AS entities,
       sum(CASE WHEN e.entity_status = 'ACTIVE' THEN 1 ELSE 0 END) AS active,
       sum(CASE WHEN e.registration_status = 'ISSUED' THEN 1 ELSE 0 END) AS issued
ORDER BY entities DESC, country
