import argparse
import shutil
import sys
import tempfile
from pathlib import Path

import relate

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
SCREEN = (ROOT / "queries" / "ofac_50_all.cypher").read_text()
COMPANY = "MATCH (p:Company {number: $key}) RETURN id(p) AS id, labels(p)[0] AS kind, p.name AS name"
PERSON = "MATCH (p:Person) WHERE id(p) = $key RETURN id(p) AS id, labels(p)[0] AS kind, p.name AS name"
DESIGNATE = ("MATCH (p) WHERE id(p) = $id "
             "CREATE (p)-[:LISTED_AS {exact_id: true, whatif: true}]->(:Sanctioned {name: 'WHAT-IF DESIGNATION', whatif: true})")
COUNT_WHATIF = "MATCH (s:Sanctioned {whatif: true}) RETURN count(s) AS n"


def screen(connection):
    return {row["number"]: row for row in connection.execute(SCREEN)}


def what_if(database, key, person):
    work = Path(tempfile.mkdtemp()) / "whatif.rl"
    shutil.copy(database, work)
    connection = relate.connect(str(work))
    try:
        party = connection.execute(PERSON if person else COMPANY, {"key": key}).single()
        if party is None:
            sys.exit(f"{key}: not found")
        before = screen(connection)
        connection.autocommit = False
        connection.execute(DESIGNATE, {"id": party["id"]})
        inside = connection.execute(COUNT_WHATIF).single()["n"]
        after = screen(connection)
        connection.rollback()
        connection.autocommit = True
        left = connection.execute(COUNT_WHATIF).single()["n"]
        restored = screen(connection)
    finally:
        connection.close()
        shutil.rmtree(work.parent, ignore_errors=True)
    newly = [after[number] for number in after if number not in before or (after[number]["confirmed"] and not before[number]["confirmed"])]
    newly = [row for row in newly if row["number"] != key]
    newly.sort(key=lambda row: (-row["lo_pct"], row["number"]))
    return {"party": party, "before": before, "after": after, "newly": newly,
            "inside": inside, "left": left, "restored": restored == before}


def report(result, limit):
    party, newly = result["party"], result["newly"]
    confirmed = [row for row in newly if row["confirmed"]]
    possible = [row for row in newly if not row["confirmed"]]
    lines = [f"what-if: designate {party['kind']} {party['name']} (node {party['id']}) under the OFAC 50% rule",
             f"blocked or possibly blocked before: {len(result['before'])}; after: {len(result['after'])}",
             f"newly blocked (confirmed, lo >= 50%): {len(confirmed)}; newly possible (hi >= 50%): {len(possible)}",
             f"inside the transaction the designation existed ({result['inside']} node); after rollback: {result['left']}; screening after rollback equals screening before: {result['restored']}"]
    for row in newly[:limit]:
        state = "blocked" if row["confirmed"] else "possible"
        lines.append(f"  {row['number']} {row['name']}: {row['lo_pct']:.2f}% to {row['hi_pct']:.2f}% {state}")
    if len(newly) > limit:
        lines.append(f"  and {len(newly) - limit} more")
    return lines


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("key", help="company number, or with --person the node id of a person")
    parser.add_argument("--person", action="store_true")
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--limit", type=int, default=15)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    key = int(args.key) if args.person else args.key.upper()
    lines = report(what_if(args.database, key, args.person), args.limit)
    if args.out:
        args.out.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
