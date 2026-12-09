CALL {
  MATCH (a:Company)-[r1:OWNS]->(b:Company)-[r2:OWNS]->(a)
  WHERE a.number < b.number
  WITH a, b,
       max(r1.shares_lo) AS lo1, max(r1.shares_hi) AS hi1,
       max(r2.shares_lo) AS lo2, max(r2.shares_hi) AS hi2
  RETURN [a, b] AS members, [lo1, lo2] AS lo_stakes, [hi1, hi2] AS hi_stakes,
         lo1 * lo2 / 100.0 AS circular_lo, hi1 * hi2 / 100.0 AS circular_hi
  UNION ALL
  MATCH (a:Company)-[r1:OWNS]->(b:Company)-[r2:OWNS]->(c:Company)-[r3:OWNS]->(a)
  WHERE a.number < b.number AND a.number < c.number AND b <> c
  WITH a, b, c,
       max(r1.shares_lo) AS lo1, max(r1.shares_hi) AS hi1,
       max(r2.shares_lo) AS lo2, max(r2.shares_hi) AS hi2,
       max(r3.shares_lo) AS lo3, max(r3.shares_hi) AS hi3
  RETURN [a, b, c] AS members, [lo1, lo2, lo3] AS lo_stakes, [hi1, hi2, hi3] AS hi_stakes,
         lo1 * lo2 * lo3 / 10000.0 AS circular_lo, hi1 * hi2 * hi3 / 10000.0 AS circular_hi
}
RETURN size(members) AS size,
       [m IN members | m.number] AS numbers,
       [m IN members | coalesce(m.name, '')] AS names,
       lo_stakes, hi_stakes, circular_lo, circular_hi,
       [m IN members | EXISTS { MATCH (m)-[l:LISTED_AS]->(:Sanctioned)
                                WHERE coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2) }
                       OR EXISTS { MATCH (m)-[l:UK_LISTED_AS]->(:UKDesignated)
                                WHERE coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2) }] AS listed,
       [m IN members | EXISTS { MATCH (m)-[:LISTED_AS|UK_LISTED_AS]->() }] AS listed_any,
       [m IN members | EXISTS { MATCH (m)-[:HAS_FLAG]->(:Flag) }] AS flagged
