MATCH (owner {number: $number})-[:OWNS|CONTROLS*0..6]->(c:Company)<-[:AWARDED_TO]-(a:Award)
WITH DISTINCT c, a
RETURN c.number AS supplier_number, c.name AS supplier_name, count(a) AS awards,
       sum(CASE WHEN a.currency = 'GBP' THEN a.amount ELSE 0 END) AS total_gbp,
       max(a.award_date) AS latest_award
ORDER BY total_gbp DESC, supplier_number
