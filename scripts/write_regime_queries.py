from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUERIES = ROOT / "queries"
REGIMES = {"eu": ("EU_LISTED_AS", "EUDesignated"), "un": ("UN_LISTED_AS", "UNDesignated")}
STRONG = "coalesce({v}.exact_id, false) OR (NOT coalesce({v}.country_conflict, false) AND {v}.candidates = 1 AND NOT {v}.alias_only AND size(split({v}.normalised_name, ' ')) >= 2)"
TARGET_ONE = "MATCH (target:Company {number: $number})\n"
TARGET_ALL = "MATCH (blocker)-[:OWNS|CONTROLS*1..6]->(target:Company)\nWITH DISTINCT blocker, target\n"

TEMPLATE = """MATCH (blocker)-[l:{rel}]->(:{label})
WHERE {strong_l}
WITH DISTINCT blocker
{target}OPTIONAL MATCH path = (blocker)-[:OWNS*1..6]->(target)
WHERE all(r IN relationships(path) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL)
  AND none(n IN nodes(path)[1..-1] WHERE EXISTS {{ MATCH (n)-[x:{rel}]->(:{label}) WHERE {strong_x} }})
WITH blocker, target, collect(path) AS paths
OPTIONAL MATCH (blocker)-[c:OWNS|CONTROLS]->(target)
WHERE c.appoints = 1 OR c.influence = 1 OR c.voting_lo >= 50
WITH blocker, target, paths, collect(c) AS control_edges
WITH blocker, target, paths, control_edges,
     reduce(total = 0.0, p IN paths | total + reduce(lo = 1.0, r IN relationships(p) | lo * r.shares_lo / 100.0)) * 100 AS lo_pct,
     reduce(total = 0.0, p IN paths | total + reduce(hi = 1.0, r IN relationships(p) | hi * r.shares_hi / 100.0)) * 100 AS hi_pct
WHERE hi_pct > 0 OR size(control_edges) > 0
WITH target,
     collect({{name: blocker.name, kind: labels(blocker)[0],
              exact_id: EXISTS {{ MATCH (blocker)-[x:{rel}]->(:{label}) WHERE coalesce(x.exact_id, false) }},
              dob_match: EXISTS {{ MATCH (blocker)-[x:{rel}]->(:{label}) WHERE x.match_strength = 'dob_match' }},
              chains: size(paths), lo_pct: lo_pct, hi_pct: hi_pct,
              controls: size(control_edges) > 0,
              control_basis: [c IN control_edges | CASE WHEN c.appoints = 1 THEN 'right to appoint or remove directors' WHEN c.influence = 1 THEN 'significant influence or control' ELSE 'voting rights over 50%' END],
              paths: [p IN paths | [n IN nodes(p) | coalesce(n.name, n.number)]]}}) AS blockers
OPTIONAL MATCH (target)-[listing:{rel}]->(:{label})
WHERE {strong_listing}
WITH target, blockers, count(listing) > 0 AS directly_listed
RETURN target.number AS number, target.name AS name, directly_listed, blockers
"""


def statement(rel, label, target):
    return TEMPLATE.format(rel=rel, label=label, target=target, strong_l=STRONG.format(v="l"),
                           strong_x=STRONG.format(v="x"), strong_listing=STRONG.format(v="listing"))


def main():
    for prefix, (rel, label) in REGIMES.items():
        (QUERIES / f"{prefix}_owned_or_controlled.cypher").write_text(statement(rel, label, TARGET_ONE))
        (QUERIES / f"{prefix}_owned_or_controlled_all.cypher").write_text(statement(rel, label, TARGET_ALL))
        print(f"wrote queries/{prefix}_owned_or_controlled.cypher and queries/{prefix}_owned_or_controlled_all.cypher")


if __name__ == "__main__":
    main()
