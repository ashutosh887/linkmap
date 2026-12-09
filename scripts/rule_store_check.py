import argparse
import time
from pathlib import Path

import ownership_rules
import sanctions_verdicts as sv
from rule_fixture_check import view_verdict

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "results" / "rule_store_check.txt"
DEPTH = 12
SEEDS = {
    "ofac": ("LISTED_AS", "Sanctioned", "coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)"),
    "uk": ("UK_LISTED_AS", "UKDesignated", "coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)"),
    "eu": ("EU_LISTED_AS", "EUDesignated", "coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 "
                                           "AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)"),
}
STORE_WIDE = {"ofac": "ofac_50_blockers_all", "uk": "uk_owned_or_controlled_all", "eu": "eu_owned_or_controlled_all"}
NODE_KEY = "CASE WHEN {v}:Company THEN 'C' + {v}.number ELSE 'P' + coalesce({v}.key, elementId({v})) END"


def seeds(database, regime):
    relationship, label, strong = SEEDS[regime]
    rows = sv.run(database, f"MATCH (n)-[l:{relationship}]->(:{label}) WHERE {strong} RETURN DISTINCT {NODE_KEY.format(v='n')} AS id")
    return {row["id"] for row in rows}


def downstream_edges(database, regime):
    relationship, label, strong = SEEDS[regime]
    statement = (f"MATCH (s)-[l:{relationship}]->(:{label}) WHERE {strong}\nWITH DISTINCT s\n"
                 f"MATCH (s)-[:OWNS|CONTROLS*0..{DEPTH}]->(n)\nWITH DISTINCT n\n"
                 "MATCH (n)-[r:OWNS|CONTROLS]->(m:Company)\n"
                 f"RETURN DISTINCT {NODE_KEY.format(v='n')} AS owner, 'C' + m.number AS owned, type(r) AS kind, elementId(r) AS rel,\n"
                 "       r.shares_lo AS shares_lo, r.shares_hi AS shares_hi, r.voting_lo AS voting_lo, r.appoints AS appoints, r.influence AS influence")
    return sv.run(database, statement)


def python_verdicts(regime, edges, seed_ids):
    rule = {"ofac": ownership_rules.ofac, "uk": ownership_rules.uk, "eu": ownership_rules.eu}[regime]
    return {owned[1:]: result["verdict"] for owned, result in rule(edges, seed_ids).items() if result["verdict"] != "none"}


def cypher_verdicts(database, regime):
    rows = sv.run(database, sv.load_statement(STORE_WIDE[regime]))
    verdicts = {row["number"]: view_verdict(regime, row) for row in rows}
    return {number: verdict for number, verdict in verdicts.items() if verdict != "none"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    started = time.time()
    lines = [f"store: {args.database.name}",
             f"python: scripts/ownership_rules.py fixpoint over every OWNS and CONTROLS edge leaving a node within {DEPTH} hops of a strongly listed party, no hop limit in the rule",
             "cypher: the store-wide statements written by scripts/write_regime_queries.py (6 hops, unrolled rounds), read through scripts/sanctions_verdicts.py views"]
    for regime in SEEDS:
        seed_ids = seeds(args.database, regime)
        edges = downstream_edges(args.database, regime)
        python = python_verdicts(regime, edges, seed_ids)
        cypher = cypher_verdicts(args.database, regime)
        differ = sorted(n for n in set(python) | set(cypher) if python.get(n) != cypher.get(n))
        lines.append(f"{regime}: seeds {len(seed_ids)}, edges walked {len(edges)}, python verdicts {len(python)}, cypher verdicts {len(cypher)}, disagreements {len(differ)}")
        for verdict in sorted(set(python.values())):
            lines.append(f"{regime}: python {verdict}: {sum(v == verdict for v in python.values())}; cypher {verdict}: {sum(v == verdict for v in cypher.values())}")
        lines += [f"{regime}: differs {n}: python {python.get(n, 'none')}, cypher {cypher.get(n, 'none')}" for n in differ]
    lines.append(f"seconds: {time.time() - started:.0f}")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
