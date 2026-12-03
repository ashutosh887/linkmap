MATCH p = (t:Company {number: '07387595'})<-[:OWNS*1..4]-(o) RETURN p;

MATCH p = (s:Sanctioned)<-[:LISTED_AS]-(b)-[:OWNS*1..6]->(t:Company {number: '02873779'}) RETURN p;

MATCH (t:Company {number: '01544410'})<-[stake:OWNS|OWNED]-(o) OPTIONAL MATCH (o)-[l:UK_LISTED_AS]->(d:UKDesignated) RETURN t, stake, o, l, d;

MATCH p = (a:Company {number: '00238937'})-[:OWNS]->(b:Company)-[:OWNS]->(a) RETURN p;

MATCH (a:Company)-[r:OWNS]->(b:Company) WHERE a.number IN ['00454826', '05170380', '05170525', '05170671', '06501933', '06501939', '06501951', '06501958', '09359005', '09359116', '09369835', '09370042', '10026760', '10866972'] AND b.number IN ['00454826', '05170380', '05170525', '05170671', '06501933', '06501939', '06501951', '06501958', '09359005', '09359116', '09369835', '09370042', '10026760', '10866972'] RETURN a, r, b
