import json
import sys
from pathlib import Path

import relate

sys.path.insert(0, str(Path(__file__).resolve().parent))
from designation_impact import DATABASE, load, reach

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "results" / "one_away_counts.txt"
COMPANIES = "MATCH (c:Company) RETURN id(c) AS id, c.number AS number"
WHAT_IF = ROOT / "web" / "src" / "data" / "what_if.json"
RANKING = ROOT / "results" / "designation_impact.tsv"
SETTLED = (ROOT / "queries" / "ofac_50_all.cypher").read_text()


def one_away_map(edges, listed):
    away = {}
    for source in edges:
        if source in listed:
            continue
        for target, (lo, _) in reach(source, edges, listed).items():
            if target != source and lo * 100 >= 50:
                away.setdefault(target, []).append(source)
    return away


def main():
    connection = relate.connect(str(DATABASE), read_only=True)
    edges, listed = load(connection)
    numbers = {row["id"]: row["number"] for row in connection.execute(COMPANIES)}
    blocked = {row["number"] for row in connection.execute(SETTLED) if row["confirmed"]}
    away = one_away_map(edges, listed)
    connection.close()
    with open(RANKING) as handle:
        ranking = [line.rstrip("\n").split("\t") for line in list(handle)[1:]]
    memo_numbers = {row["memo"] for row in json.loads(WHAT_IF.read_text())["rows"] if row["memo"]}
    ranked = {int(cells[4]) for cells in ranking if cells[1] == "Company" and cells[3] in memo_numbers}
    total = len(numbers)
    shown = {node: parties for node, parties in away.items() if numbers.get(node) not in blocked and node not in listed}
    lines = [
        "one designation away: a party whose designation alone puts the company at a confirmed 50% or more (lower bound, up to 6 OWNS hops, chains stop at strongly listed parties; same walk as scripts/designation_impact.py)",
        f"companies in linkmap.rl: {total}",
        f"companies reached at a confirmed 50% by at least one single designation: {len(away)} ({100 * len(away) / total:.2f}%)",
        f"of those, already blocked at a confirmed 50% or directly listed on the OFAC list (the memo shows no section): {len(away) - len(shown)}",
        f"companies whose memo shows a One designation away section: {len(shown)} ({100 * len(shown) / total:.2f}%)",
        f"companies with at least 2 such parties: {sum(1 for parties in shown.values() if len(parties) >= 2)}",
        f"companies whose section links a company ranked on /what-if ({len(ranked)} ranked companies with a memo, web/src/data/what_if.json): {sum(1 for parties in shown.values() if ranked & set(parties))}",
        f"companies with more than 5 such parties (the memo lists 5): {sum(1 for parties in shown.values() if len(parties) > 5)}",
        "hide rule, the same in the CLI memo and the page: no section when the OFAC verdict is blocked; the query itself returns no rows when the company is strongly listed (exact id, or a single non-alias candidate with a two-word name)",
    ]
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    return shown, numbers


if __name__ == "__main__":
    main()
