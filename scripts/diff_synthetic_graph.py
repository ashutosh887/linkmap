NAMES = [
    "Alpha Holdings Ltd", "alpha trading limited", "Ünïcode Øresund AB", "Bank Saderat PLC", "O'Brien & Sons",
    "Beta Group", "Gamma Ventures", "Delta Capital", "Epsilon Partners", "Zeta Nominees",
    "Chain One", "Chain Two", "Chain Three", "Chain Four", "Chain Five", "Chain Six", "Chain Seven",
    "Chain Eight", "Chain Nine", "Chain Ten", "Chain Eleven", "Lone Wolf", "Quiet Co", "Empty Shell", "",
    "Self Owner Ltd", "Bank Melli UK", "Ταυ Holdings", "日本商事", "Zed Last",
    "Hub Holdings", "Spoke 1", "Spoke 2", "Spoke 3", "Spoke 4", "Spoke 5", "Spoke 6", "Spoke 7", "Spoke 8", "Spoke 9",
]


def company_rows():
    rows = []
    for i, name in enumerate(NAMES):
        row = {"id": f"c{i:02d}", "name": name, "idx": i}
        if i % 7 != 3:
            row["num"] = (i * 37) % 23 - 11
        if i % 5 != 4:
            row["score"] = round((i * 13 % 17) / 3.0, 6)
        row["tags"] = [t for t in ("bank" if "Bank" in name else None, "chain" if "Chain" in name else None, "hub" if "Hub" in name else None) if t]
        row["founded"] = f"{1990 + i % 30:04d}-{1 + i % 12:02d}-{1 + i % 28:02d}"
        row["updated"] = f"2026-{1 + i % 12:02d}-{1 + i % 28:02d}T{i % 24:02d}:{(i * 7) % 60:02d}:00{'+05:30' if i % 3 == 0 else ('Z' if i % 3 == 1 else '-04:00')}"
        row["active"] = i % 4 != 0
        row["emb"] = [round(1.0 + (i % 5) * 0.5, 3), round((i % 3) * 0.7, 3), round((i % 7) * 0.2, 3)]
        row["x"] = float(i % 6)
        row["y"] = float(i % 4)
        rows.append(row)
    return rows


PERSONS = [
    {"id": "p00", "name": "Ada Lovelace", "born": "1815-12-10", "nat": "GB"},
    {"id": "p01", "name": "Grace Hopper", "born": "1906-12-09", "nat": "US"},
    {"id": "p02", "name": "Alan Turing", "born": "1912-06-23", "nat": "GB"},
    {"id": "p03", "name": "Ali Muhammad Salih", "born": "1960-01-01", "nat": "IR"},
    {"id": "p04", "name": "Joseph Kony", "born": "1961-07-18", "nat": "UG"},
    {"id": "p05", "name": "Noor Khan", "born": "1914-01-02", "nat": None},
]

OWNS = [
    ("c01", "c02", 50, 75, 0.6), ("c02", "c03", 25, 50, 0.4), ("c03", "c01", 75, 100, 0.8), ("c03", "c04", 50, 75, None),
    ("c05", "c06", 75, 100, 0.9), ("c05", "c07", 25, 50, 0.3), ("c06", "c08", 50, 75, 0.5), ("c07", "c08", 25, 50, 0.25),
    ("c09", "c08", 25, 50, 0.3), ("c09", "c08", 10, 25, 0.12),
    ("c25", "c25", 100, 100, 1.0),
    ("c10", "c11", 75, 100, 0.95), ("c11", "c12", 75, 100, 0.9), ("c12", "c13", 50, 75, 0.6), ("c13", "c14", 75, 100, 0.8),
    ("c14", "c15", 75, 100, 0.85), ("c15", "c16", 50, 75, 0.55), ("c16", "c17", 75, 100, 0.99), ("c17", "c18", 25, 50, 0.3),
    ("c18", "c19", 75, 100, 0.77), ("c19", "c20", 50, 75, 0.51),
    ("c30", "c31", 75, 100, 1.0), ("c30", "c32", 50, 75, 0.6), ("c30", "c33", 25, 50, 0.3), ("c30", "c34", None, None, None),
    ("c30", "c35", 75, 100, 0.8), ("c30", "c36", 50, 75, 0.5), ("c30", "c37", 25, 50, 0.26), ("c30", "c38", 75, 100, 0.76),
    ("c30", "c39", 50, 75, 0.7), ("c26", "c03", 25, 50, 0.3), ("c27", "c26", 50, 75, 0.6), ("c28", "c27", 75, 100, 0.9),
    ("p00", "c05", 50, 75, 0.6), ("p01", "c10", 75, 100, 1.0), ("p02", "c01", 25, 50, 0.3), ("p03", "c09", 75, 100, 0.8),
    ("p04", "c25", 50, 75, None), ("p03", "c26", 25, 50, 0.4), ("p00", "c30", 25, 50, 0.35),
]

CONTROLS = [("p05", "c08", "appoints"), ("c20", "c30", "influence"), ("p04", "c03", "voting")]


def owns_rows():
    rows = []
    for i, (a, b, lo, hi, pct) in enumerate(OWNS):
        row = {"a": a, "b": b, "k": i, "since": f"{2000 + i % 25:04d}-{1 + i % 12:02d}-01", "kind": "shares" if i % 2 else "voting"}
        if lo is not None:
            row["lo"] = lo
            row["hi"] = hi
        if pct is not None:
            row["pct"] = pct
        if i % 3 == 0:
            row["dur"] = f"P{i % 5}Y{i % 12}M{i % 28}DT{i % 24}H"
        rows.append(row)
    return rows


def setup_statements(neo4j=False):
    steps = [
        {"stmt": "CREATE INDEX co_id FOR (c:Co) ON (c.id)"},
        {"stmt": "CREATE INDEX per_id FOR (p:Per) ON (p.id)"},
        {"stmt": "CREATE FULLTEXT INDEX co_name FOR (c:Co) ON EACH [c.name]"},
        {"stmt": "CREATE VECTOR INDEX co_emb FOR (c:Co) ON (c.emb) OPTIONS {indexConfig: {`vector.dimensions`: 3, `vector.similarity_function`: 'cosine'}}"},
        {"stmt": "UNWIND $rows AS row CREATE (c:Co) SET c.id = row.id, c.name = row.name, c.idx = row.idx, c.num = row.num, c.score = row.score, c.tags = row.tags, "
                 "c.founded = date(row.founded), c.updated = datetime(row.updated), c.active = row.active, c.emb = row.emb, c.loc = point({x: row.x, y: row.y})",
         "params": {"rows": company_rows()}},
        {"stmt": "MATCH (c:Co) WHERE c.idx IN [3, 26] SET c:Listed"},
        {"stmt": "MATCH (c:Co) WHERE c.idx IN [21, 22, 23] SET c:Dormant"},
        {"stmt": "MATCH (c:Co {id: 'c27'}) SET c.geo = point({longitude: 51.5, latitude: 35.7}), c.listedAt = localdatetime('2020-03-04T05:06:07'), c.opens = localtime('09:30'), c.closes = time('17:45:30+01:00')"},
        {"stmt": "UNWIND $rows AS row CREATE (p:Per) SET p.id = row.id, p.name = row.name, p.born = date(row.born), p.nat = row.nat",
         "params": {"rows": PERSONS}},
        {"stmt": "UNWIND $rows AS row MATCH (a {id: row.a}), (b:Co {id: row.b}) CREATE (a)-[r:OWNS]->(b) SET r.k = row.k, r.lo = row.lo, r.hi = row.hi, r.pct = row.pct, "
                 "r.since = date(row.since), r.kind = row.kind, r.dur = CASE WHEN row.dur IS NULL THEN null ELSE duration(row.dur) END",
         "params": {"rows": owns_rows()}},
        {"stmt": "UNWIND $rows AS row MATCH (a {id: row.a}), (b:Co {id: row.b}) CREATE (a)-[r:CONTROLS {how: row.how}]->(b)",
         "params": {"rows": [{"a": a, "b": b, "how": h} for a, b, h in CONTROLS]}},
    ]
    steps.append({"stmt": "CREATE (s0:S {id: 's0'}), (s1:S {id: 's1'}), (s2:S {id: 's2'}), (s3:S {id: 's3'}), (s4:S {id: 's4'}), "
                          "(s0)-[:OWNS {lo: 10, k: 100}]->(s4), (s0)-[:OWNS {lo: 90, k: 101}]->(s1), (s1)-[:OWNS {lo: 90, k: 102}]->(s2), "
                          "(s2)-[:OWNS {lo: 90, k: 103}]->(s4), (s0)-[:OWNS {lo: 60, k: 104}]->(s3), (s3)-[:OWNS {lo: 5, k: 105}]->(s4), "
                          "(s1)-[:OWNS {lo: 40, k: 106}]->(s3), (s4)-[:OWNS {lo: 70, k: 107}]->(s0)"})
    if neo4j:
        steps.append({"stmt": "CALL db.awaitIndexes(300)"})
    return steps
