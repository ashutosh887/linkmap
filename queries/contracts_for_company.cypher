MATCH (c:Company {number: $number})<-[t:AWARDED_TO]-(a:Award)
OPTIONAL MATCH (b:Buyer)-[:AWARDED]->(a)
RETURN a.award_date AS award_date,
       b.name AS buyer,
       a.title AS title,
       a.amount AS amount,
       a.currency AS currency,
       a.suppliers_on_award AS suppliers_on_award,
       t.name_on_notice AS name_on_notice,
       a.source AS source,
       CASE a.source WHEN 'cf' THEN 'https://www.contractsfinder.service.gov.uk/' ELSE 'https://www.find-tender.service.gov.uk/' END + a.notice AS notice_url
ORDER BY award_date DESC, notice_url
