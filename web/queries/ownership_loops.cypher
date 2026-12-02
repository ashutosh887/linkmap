MATCH (a:Company {number: $number})-[r1:OWNS]->(b:Company)-[r2:OWNS]->(a)
WHERE a <> b
WITH a, b,
     max(r1.shares_lo) AS lo1, max(r1.shares_hi) AS hi1,
     max(r2.shares_lo) AS lo2, max(r2.shares_hi) AS hi2
RETURN 2 AS size,
       [a.number, b.number] AS numbers,
       [coalesce(a.name, ''), coalesce(b.name, '')] AS names,
       [lo1, lo2] AS lo_stakes,
       [hi1, hi2] AS hi_stakes,
       lo1 * lo2 / 100.0 AS circular_lo,
       hi1 * hi2 / 100.0 AS circular_hi
UNION ALL
MATCH (a:Company {number: $number})-[r1:OWNS]->(b:Company)-[r2:OWNS]->(c:Company)-[r3:OWNS]->(a)
WHERE a <> b AND a <> c AND b <> c
WITH a, b, c,
     max(r1.shares_lo) AS lo1, max(r1.shares_hi) AS hi1,
     max(r2.shares_lo) AS lo2, max(r2.shares_hi) AS hi2,
     max(r3.shares_lo) AS lo3, max(r3.shares_hi) AS hi3
RETURN 3 AS size,
       [a.number, b.number, c.number] AS numbers,
       [coalesce(a.name, ''), coalesce(b.name, ''), coalesce(c.name, '')] AS names,
       [lo1, lo2, lo3] AS lo_stakes,
       [hi1, hi2, hi3] AS hi_stakes,
       lo1 * lo2 * lo3 / 10000.0 AS circular_lo,
       hi1 * hi2 * hi3 / 10000.0 AS circular_hi
