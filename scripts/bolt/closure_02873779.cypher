MATCH p = (:Company {number: '02873779'})<-[:OWNS|CONTROLS|OWNED*0..6]-() RETURN p;
MATCH (:Company {number: '02873779'})<-[:OWNS|CONTROLS|OWNED*0..6]-(o)-[l:LISTED_AS|UK_LISTED_AS|HAS_FLAG]->(x) RETURN o, l, x
