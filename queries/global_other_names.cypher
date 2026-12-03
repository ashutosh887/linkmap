MATCH (e:Entity {lei: $lei})
RETURN coalesce(e.other_names, []) AS other_names
