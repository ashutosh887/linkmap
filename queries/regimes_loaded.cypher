OPTIONAL MATCH (e:EUDesignated)
WITH count(e) > 0 AS eu
OPTIONAL MATCH (u:UNDesignated)
RETURN eu, count(u) > 0 AS un
