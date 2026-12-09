from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUERIES = ROOT / "queries"
ROUNDS = 8
STRONG_PLAIN = "coalesce({v}.exact_id, false) OR ({v}.candidates = 1 AND (NOT {v}.alias_only OR {v}.match_strength = 'dob_match') AND NOT coalesce({v}.name_lead, false) AND size(split({v}.normalised_name, ' ')) >= 2)"
STRONG_GUARDED = ("coalesce({v}.exact_id, false) OR (NOT coalesce({v}.country_conflict, false) AND {v}.candidates = 1 "
                  "AND (NOT {v}.alias_only OR {v}.match_strength = 'dob_match') AND NOT coalesce({v}.name_lead, false) AND size(split({v}.normalised_name, ' ')) >= 2)")
SHARED = "r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL"
CONTROL = "(r.appoints = 1 OR r.influence = 1 OR r.voting_lo >= 50)"
MAJORITY = "(r.appoints = 1 OR r.voting_lo >= 50)"
UK_LO = "r.shares_lo + CASE WHEN r.shares_lo IN [25, 50] AND r.shares_hi > r.shares_lo THEN 0.0001 ELSE 0.0 END"
CONTROL_BASIS = ("[c IN control_edges | CASE WHEN c.appoints = 1 THEN 'right to appoint or remove directors' "
                 "WHEN c.influence = 1 THEN 'significant influence or control' ELSE 'voting rights over 50%' END]")
NAME = "coalesce({v}.name, {v}.number)"
IN_FORCE = ("(coalesce({v}.notified_on, '') = '' OR {v}.notified_on <= $asof) "
            "AND (coalesce({v}.ceased_on, '') = '' OR {v}.ceased_on > $asof)")
AGGREGATE_REGIMES = {
    "ofac_50": {"rel": "LISTED_AS", "label": "Sanctioned", "strong": STRONG_GUARDED, "walk": "OWNS", "control": False},
    "eu_owned_or_controlled": {"rel": "EU_LISTED_AS", "label": "EUDesignated", "strong": STRONG_GUARDED, "walk": "OWNS|CONTROLS", "control": True},
    "un_owned_or_controlled": {"rel": "UN_LISTED_AS", "label": "UNDesignated", "strong": STRONG_GUARDED, "walk": "OWNS|CONTROLS", "control": True},
}
UK_REGIME = {"rel": "UK_LISTED_AS", "label": "UKDesignated", "strong": STRONG_PLAIN}


def seed(regime, distinct, asof=False):
    dated = " AND coalesce(d.designated_on, '') <> '' AND d.designated_on <= $asof" if asof else ""
    head = f"MATCH (blocker)-[l:{regime['rel']}]->({'d' if asof else ''}:{regime['label']})\nWHERE ({regime['strong'].format(v='l')}){dated}\n"
    return head + ("WITH DISTINCT blocker\n" if distinct else "WITH collect(DISTINCT blocker) AS listed\n")


def stake_sum(members, column, owned, adjust=None, asof=False):
    value = adjust or f"r.{column}"
    kinds, dated = ("OWNS|OWNED", f" AND {IN_FORCE.format(v='r')}") if asof else ("OWNS", "")
    return f"reduce(t = 0.0, s IN [({owned})<-[r:{kinds}]-(o) WHERE o IN {members} AND {SHARED}{dated} | {value}] | t + s)"


def any_edge(members, owned, condition, asof=False):
    kinds, dated = ("OWNS|OWNED|CONTROLS", f" AND {IN_FORCE.format(v='r')}") if asof else ("OWNS|CONTROLS", "")
    return f"size([({owned})<-[r:{kinds}]-(o) WHERE o IN {members} AND {condition}{dated} | 1]) > 0"


def aggregate_round(step, carry, control):
    lines = []
    for bound in ("lo", "hi"):
        previous = f"{bound}{step - 1}"
        test = f"{stake_sum(previous, f'shares_{bound}', 'c')} >= 50"
        if control:
            test = f"({test} OR {any_edge(previous, 'c', CONTROL)})"
        lines.append(f"{previous} + [c IN closure WHERE NOT c IN {previous} AND {test}] AS {bound}{step}")
    return f"WITH {carry}, closure,\n     " + ",\n     ".join(lines) + "\n"


def uk_round(step, carry, asof=False):
    lines = []
    for bound in ("lo", "hi"):
        previous = f"{bound}{step - 1}"
        total = stake_sum(previous, f"shares_{bound}", "c", UK_LO if bound == "lo" else None, asof)
        lines.append(f"{previous} + [c IN closure WHERE NOT c IN {previous} AND ({total} > 50 OR {any_edge(previous, 'c', MAJORITY, asof)})] AS {bound}{step}")
    return f"WITH {carry}, closure,\n     " + ",\n     ".join(lines) + "\n"


def rounds(carry, start, round_text):
    text = f"WITH {carry}, closure, {start} AS lo0, {start} AS hi0\n"
    for step in range(1, ROUNDS + 1):
        text += round_text(step, carry)
    return text


def aggregate_statement(regime, single):
    rel, label, walk, control = regime["rel"], regime["label"], regime["walk"], regime["control"]
    text = seed(regime, distinct=False)
    if single:
        text += ("MATCH (target:Company {number: $number})\n"
                 f"OPTIONAL MATCH (target)<-[:{walk}*1..5]-(up:Company)\n"
                 "WITH listed, target, [target] + [n IN collect(DISTINCT up) WHERE n <> target] AS closure\n")
        carry = "listed, target"
    else:
        text += ("UNWIND listed AS source\n"
                 f"OPTIONAL MATCH (source)-[:{walk}*1..6]->(down:Company)\n"
                 "WITH listed, collect(DISTINCT down) AS closure\n")
        carry = "listed"
    text += rounds(carry, "listed", lambda step, c: aggregate_round(step, c, control))
    text += f"WITH {carry}, closure, lo{ROUNDS} AS blocked_lo, hi{ROUNDS} AS blocked_hi\n"
    if not single:
        text += "UNWIND closure AS target\n"
    text += (f"MATCH (target)<-[r:{walk}]-(owner)\n"
             "WHERE owner IN blocked_hi\n"
             "WITH listed, blocked_lo, blocked_hi, target, owner, collect(r) AS edges\n"
             "WITH listed, blocked_lo, blocked_hi, target, owner,\n"
             f"     reduce(t = 0.0, r IN edges | t + CASE WHEN owner IN blocked_lo AND {SHARED} THEN r.shares_lo ELSE 0 END) AS lo_pct,\n"
             f"     reduce(t = 0.0, r IN edges | t + CASE WHEN {SHARED} THEN r.shares_hi ELSE 0 END) AS hi_pct")
    if control:
        text += f",\n     [r IN edges WHERE owner IN blocked_lo AND {CONTROL}] AS control_edges\nWHERE hi_pct > 0 OR size(control_edges) > 0\n"
        carried = "listed, blocked_lo, blocked_hi, target, owner, lo_pct, hi_pct, control_edges"
    else:
        text += "\nWHERE hi_pct > 0\n"
        carried = "listed, blocked_lo, blocked_hi, target, owner, lo_pct, hi_pct"
    text += (f"WITH {carried},\n"
             f"     CASE WHEN owner IN listed THEN [[{NAME.format(v='owner')}, {NAME.format(v='target')}]]\n"
             f"          ELSE [p = (owner)<-[:{walk}*1..5]-(s) WHERE s IN listed AND all(n IN nodes(p)[..-1] WHERE n IN blocked_hi) | "
             f"reverse([n IN nodes(p) | {NAME.format(v='n')}]) + [{NAME.format(v='target')}]][..5] END AS paths\n")
    blocker = (f"name: {NAME.format(v='owner')}, kind: labels(owner)[0], listed: owner IN listed, blocked_by_rule: NOT owner IN listed,\n"
               "              confirmed_blocked: owner IN blocked_lo,\n"
               f"              exact_id: EXISTS {{ MATCH (owner)-[x:{rel}]->(:{label}) WHERE coalesce(x.exact_id, false) }},\n"
               f"              dob_match: EXISTS {{ MATCH (owner)-[x:{rel}]->(:{label}) WHERE x.match_strength = 'dob_match' }},\n"
               "              chains: size(paths), lo_pct: lo_pct, hi_pct: hi_pct, paths: paths")
    if control:
        blocker += f",\n              controls: size(control_edges) > 0, control_basis: {CONTROL_BASIS}"
    text += f"WITH target, collect({{{blocker}}}) AS blockers,\n     sum(lo_pct) AS total_lo, sum(hi_pct) AS total_hi\n"
    strong_listing = regime["strong"].format(v="listing")
    if control:
        text += (f"OPTIONAL MATCH (target)-[listing:{rel}]->(:{label})\nWHERE ({strong_listing})\n"
                 "WITH target, blockers, count(listing) > 0 AS directly_listed\n"
                 "RETURN target.number AS number, target.name AS name, directly_listed, blockers\n")
        return text
    text += ("WITH target, blockers, CASE WHEN total_lo > 100 THEN 100.0 ELSE total_lo END AS lo_pct,\n"
             "     CASE WHEN total_hi > 100 THEN 100.0 ELSE total_hi END AS hi_pct\n"
             f"OPTIONAL MATCH (target)-[listing:{rel}]->(:{label})\nWHERE ({strong_listing})\n"
             "WITH target, lo_pct, hi_pct, blockers, count(listing) > 0 AS directly_listed\n"
             "RETURN target.number AS number, target.name AS name,\n"
             "       lo_pct, hi_pct,\n"
             "       lo_pct >= 50 AS confirmed, hi_pct >= 50 AS possible,\n"
             "       directly_listed, blockers\n")
    return text


def ofac_summary_statement(regime):
    text = aggregate_statement(regime, single=False)
    head, _ = text.split("RETURN target.number", 1)
    return head + ("WITH target, lo_pct, hi_pct, directly_listed\nWHERE hi_pct >= 50\n"
                   "RETURN target.number AS number, target.name AS name, lo_pct, hi_pct,\n"
                   "       lo_pct >= 50 AS confirmed, directly_listed\n"
                   "ORDER BY confirmed DESC, lo_pct DESC, number\n")


def uk_statement(single, asof=False):
    regime = UK_REGIME
    rel, label = regime["rel"], regime["label"]
    walk = "OWNS|OWNED|CONTROLS" if asof else "OWNS|CONTROLS"
    path_in_force = f" AND all(r IN relationships(p) WHERE {IN_FORCE.format(v='r')})" if asof else ""
    edge_in_force = f" AND {IN_FORCE.format(v='r')}" if asof else ""
    own_label, own_dated = ("own", " AND coalesce(own.designated_on, '') <> '' AND own.designated_on <= $asof") if asof else ("", "")
    text = seed(regime, distinct=True, asof=asof)
    if single:
        text += ("MATCH (target:Company {number: $number})\n"
                 f"WHERE EXISTS {{ MATCH (blocker)-[:{walk}*1..6]->(target) }}\n"
                 f"OPTIONAL MATCH (target)<-[:{walk}*1..5]-(up:Company)\n"
                 "WITH blocker, target, [target] + [n IN collect(DISTINCT up) WHERE n <> target] AS closure\n")
        carry = "blocker, target"
    else:
        text += (f"MATCH (blocker)-[:{walk}*1..6]->(down:Company)\n"
                 "WITH blocker, collect(DISTINCT down) AS closure\n")
        carry = "blocker"
    text += rounds(carry, "[blocker]", lambda step, c: uk_round(step, c, asof))
    text += f"WITH {carry}, closure, lo{ROUNDS} AS held_lo, hi{ROUNDS} AS held_hi\n"
    if not single:
        text += "UNWIND closure AS target\n"
    text += ("WITH blocker, target, held_lo, held_hi,\n"
             f"     {stake_sum('held_lo', 'shares_lo', 'target', UK_LO, asof)} AS raw_lo,\n"
             f"     {stake_sum('held_hi', 'shares_hi', 'target', None, asof)} AS raw_hi,\n"
             f"     [(target)<-[r:{walk}]-(o) WHERE o IN held_lo AND {CONTROL}{edge_in_force} | r] AS control_edges\n"
             "WITH blocker, target, held_hi, control_edges,\n"
             "     CASE WHEN raw_lo > 100 THEN 100.0 ELSE raw_lo END AS lo_pct,\n"
             "     CASE WHEN raw_hi > 100 THEN 100.0 ELSE raw_hi END AS hi_pct\n"
             "WHERE hi_pct > 50 OR size(control_edges) > 0\n"
             "WITH blocker, target, control_edges, lo_pct, hi_pct,\n"
             f"     [p = (blocker)-[:{walk}*1..6]->(target) WHERE all(n IN nodes(p)[1..-1] WHERE n IN held_hi){path_in_force} | "
             f"[n IN nodes(p) | {NAME.format(v='n')}]][..5] AS paths\n"
             "WITH target,\n"
             f"     collect({{name: {NAME.format(v='blocker')}, kind: labels(blocker)[0],\n"
             f"              exact_id: EXISTS {{ MATCH (blocker)-[x:{rel}]->(:{label}) WHERE coalesce(x.exact_id, false) }},\n"
             f"              dob_match: EXISTS {{ MATCH (blocker)-[x:{rel}]->(:{label}) WHERE x.match_strength = 'dob_match' }},\n"
             "              chains: size(paths), lo_pct: lo_pct, hi_pct: hi_pct,\n"
             "              holds_over_50: lo_pct > 50, may_hold_over_50: hi_pct > 50,\n"
             "              controls: size(control_edges) > 0,\n"
             f"              control_basis: {CONTROL_BASIS},\n"
             "              paths: paths}) AS blockers\n"
             f"OPTIONAL MATCH (target)-[listing:{rel}]->({own_label}:{label})\nWHERE ({regime['strong'].format(v='listing')})"
             f"{own_dated}\n"
             "WITH target, blockers, count(listing) > 0 AS directly_designated\n"
             "RETURN target.number AS number, target.name AS name, directly_designated,\n"
             "       any(b IN blockers WHERE b.holds_over_50) AS owned,\n"
             "       any(b IN blockers WHERE b.may_hold_over_50) AS owned_possible,\n"
             "       any(b IN blockers WHERE b.controls) AS controlled,\n"
             "       blockers\n")
    return text


def one_away_round(previous, first):
    held = "closure[i] IN kids AND " if first else ""
    return (f"{previous} + [i IN range(0, size(closure) - 1) WHERE CASE WHEN {held}NOT closure[i] IN {previous} "
            f"THEN reduce(t = 0.0, s IN [x IN stakes[i] WHERE x[0] IN {previous} | x[1]] | t + s) >= 50 ELSE false END | closure[i]]")


def one_designation_away_statement():
    strong = AGGREGATE_REGIMES["ofac_50"]["strong"]
    carry = "target, closure, stakes, party, kids"
    text = ("MATCH (target:Company {number: $number})\n"
            f"WHERE NOT EXISTS {{ MATCH (target)-[d:LISTED_AS]->(:Sanctioned) WHERE ({strong.format(v='d')}) }}\n"
            "MATCH (target)<-[:OWNS*1..6]-(reached)\n"
            "WHERE reached <> target\n"
            "WITH target, collect(DISTINCT reached) AS parties\n"
            "OPTIONAL MATCH (target)<-[:OWNS*1..5]-(up:Company)\n"
            "WITH target, parties, [target] + [n IN collect(DISTINCT up) WHERE n <> target] AS closure\n"
            f"WITH target, parties, closure, [c IN closure | [(c)<-[r:OWNS]-(o) WHERE {SHARED} | [o, r.shares_lo]]] AS stakes\n"
            "UNWIND parties AS party\n"
            "WITH target, closure, stakes, party\n"
            f"WHERE NOT EXISTS {{ MATCH (party)-[l:LISTED_AS]->(:Sanctioned) WHERE ({strong.format(v='l')}) }}\n"
            f"WITH {carry.removesuffix(', kids')}, [(party)-[:OWNS]->(k) | k] AS kids\n"
            f"WITH {carry}, [party] AS lo0\n"
            f"WITH {carry}, lo0, {one_away_round('lo0', True)} AS lo1\n")
    for step in range(2, ROUNDS + 1):
        before, previous = f"lo{step - 2}", f"lo{step - 1}"
        text += (f"WITH {carry}, {previous}, CASE WHEN size({previous}) = size({before}) "
                 f"THEN {previous} ELSE {one_away_round(previous, False)} END AS lo{step}\n")
    text += (f"WITH party, CASE WHEN size(lo{ROUNDS}) = 1 AND NOT target IN kids THEN 0.0 "
             f"ELSE reduce(t = 0.0, s IN [x IN stakes[0] WHERE x[0] IN lo{ROUNDS} | x[1]] | t + s) END AS lo_pct\n"
             "WHERE lo_pct >= 50\n"
             "RETURN coalesce(party.key, party.number) AS party_id,\n"
             "       party.name AS party_name,\n"
             "       labels(party)[0] AS party_kind,\n"
             "       CASE WHEN lo_pct > 100 THEN 100.0 ELSE lo_pct END AS lo_pct\n"
             "ORDER BY lo_pct DESC, party_id\n"
             "LIMIT 5\n")
    return text


def statements():
    written = {}
    for name, regime in AGGREGATE_REGIMES.items():
        written[name] = aggregate_statement(regime, single=True)
        suffix = "_blockers_all" if name == "ofac_50" else "_all"
        written[f"{name}{suffix}"] = aggregate_statement(regime, single=False)
    written["ofac_50_all"] = ofac_summary_statement(AGGREGATE_REGIMES["ofac_50"])
    written["one_designation_away"] = one_designation_away_statement()
    written["uk_owned_or_controlled"] = uk_statement(single=True)
    written["uk_owned_or_controlled_all"] = uk_statement(single=False)
    written["uk_owned_or_controlled_as_of"] = uk_statement(single=True, asof=True)
    written["uk_owned_or_controlled_all_as_of"] = uk_statement(single=False, asof=True)
    return written


def main():
    for name, text in statements().items():
        (QUERIES / f"{name}.cypher").write_text(text)
        print(f"wrote queries/{name}.cypher")


if __name__ == "__main__":
    main()
