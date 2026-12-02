MATCH p = (t:Company {number: '07387595'})<-[:OWNS*1..4]-(o) RETURN p;

MATCH p = (s:Sanctioned)<-[:LISTED_AS]-(b)-[:OWNS*1..6]->(t:Company {number: '02873779'}) RETURN p;

MATCH (t:Company {number: '01544410'})<-[stake:OWNS|OWNED]-(o) OPTIONAL MATCH (o)-[l:UK_LISTED_AS]->(d:UKDesignated) RETURN t, stake, o, l, d;
