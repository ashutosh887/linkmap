MATCH (a:Award) DETACH DELETE a;
MATCH (b:Buyer) DETACH DELETE b;
UNWIND $buyers AS r
CREATE (:Buyer {key: r.key, name: r.name});
CREATE INDEX IF NOT EXISTS FOR (b:Buyer) ON (b.key);
UNWIND $awards AS r
MATCH (b:Buyer {key: r.buyer})
CREATE (b)-[:AWARDED]->(a:Award {source: r.source, notice: r.notice, title: r.title, award_date: r.award_date,
                                 amount: r.amount, currency: r.currency, suppliers_on_award: r.suppliers_on_award})
WITH a, r
UNWIND r.suppliers AS s
MATCH (c:Company {number: s.number})
CREATE (a)-[:AWARDED_TO {name_on_notice: s.name}]->(c)
