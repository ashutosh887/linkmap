MATCH (e:Entity {lei: $lei})
OPTIONAL MATCH (e)-[d:CONSOLIDATES {kind: 'direct'}]->(child:Entity)
WITH e, count(DISTINCT child) AS direct_children
OPTIONAL MATCH (e)-[:CONSOLIDATES*1..12]->(below:Entity)
RETURN direct_children, count(DISTINCT below) AS consolidated_below
