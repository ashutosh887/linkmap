import json
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from global_memo import FULL_STORE, GRAPH_STORE, RELATE, query_text, sha256

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
TOP = 25


def rows(database, statement):
    completed = subprocess.run([RELATE, "--database", str(database), "--read-only", "--mode", "envelope", "-c", statement],
                               capture_output=True, text=True, check=True)
    envelope = json.loads(completed.stdout.splitlines()[0])
    return envelope["rows"], envelope["timings"]["elapsed_ms"]


def header(database, statement_name):
    return [f"store: {database.relative_to(ROOT)} sha256 {sha256(database)}",
            f"statement: queries/{statement_name}.cypher",
            f"script: scripts/global_counts.py"]


def per_country():
    database = FULL_STORE if FULL_STORE.exists() else GRAPH_STORE
    found, elapsed = rows(database, query_text("global_entities_per_country"))
    total = sum(row["entities"] for row in found)
    lines = ["GLEIF LEI entities per legal address country, all LEI records in the Golden Copy of 2026-12-02"] + header(database, "global_entities_per_country")
    lines += [f"entities: {total}; countries: {len(found)}; outside GB: {total - sum(r['entities'] for r in found if r['country'] == 'GB')}",
              f"query ms: {elapsed:.0f}", "", "country\tentities\tactive\tissued"]
    lines += [f"{row['country'] or '?'}\t{row['entities']}\t{row['active']}\t{row['issued']}" for row in found]
    (RESULTS / "global_entities_per_country.txt").write_text("\n".join(lines) + "\n")
    return found, total


def listed_parents(entity_countries, total):
    found, elapsed = rows(GRAPH_STORE, query_text("global_listed_parent_counts"))
    by_entity = defaultdict(lambda: {"regimes": set(), "parents": set()})
    for row in found:
        entry = by_entity[row["lei"]]
        entry.update(name=row["name"], country=row["country"])
        entry["regimes"].update(row["regimes"])
        entry["parents"].add((row["listed_parent"], row["listed_parent_name"], row["listed_parent_country"]))
    regimes = Counter(regime for entry in by_entity.values() for regime in entry["regimes"])
    countries = Counter(entry["country"] or "?" for entry in by_entity.values())
    outside = sum(1 for entry in by_entity.values() if entry["country"] != "GB")
    parents = Counter()
    for entry in by_entity.values():
        for parent in entry["parents"]:
            parents[parent] += 1
    lines = ["LEI entities with a listed parent anywhere in their GLEIF consolidation chain (MATCH strength listing, up to 12 hops)"] + header(GRAPH_STORE, "global_listed_parent_counts")
    lines += [f"entities with a listed parent: {len(by_entity)} (outside GB: {outside})",
              "by regime of the listed parent: " + ", ".join(f"{regime} {count}" for regime, count in sorted(regimes.items())),
              f"distinct listed parents: {len(parents)}", f"query ms: {elapsed:.0f}", "",
              "listed parents by number of consolidated entities below them:"]
    lines += [f"    {count}\t{lei}\t{name}\t{country}" for (lei, name, country), count in parents.most_common()]
    lines += ["", "entities (lei, name, country, regimes, listed parents):"]
    lines += [f"    {lei}\t{entry['name']}\t{entry['country']}\t{','.join(sorted(entry['regimes']))}\t{';'.join(sorted(p[0] for p in entry['parents']))}"
              for lei, entry in sorted(by_entity.items())]
    (RESULTS / "global_listed_parent_counts.txt").write_text("\n".join(lines) + "\n")
    top = ["Top countries", "script: scripts/global_counts.py; inputs results/global_entities_per_country.txt and results/global_listed_parent_counts.txt", "",
           f"Top {TOP} legal address countries by LEI entities ({total} entities):"]
    top += [f"    {i}. {row['country'] or '?'}\t{row['entities']}" for i, row in enumerate(entity_countries[:TOP], 1)]
    top += ["", f"Countries of entities with a listed parent in their chain ({len(by_entity)} entities):"]
    top += [f"    {i}. {country}\t{count}" for i, (country, count) in enumerate(countries.most_common(), 1)]
    (RESULTS / "global_top_countries.txt").write_text("\n".join(top) + "\n")
    print("\n".join(top))
    print(f"entities with a listed parent: {len(by_entity)}; regimes {dict(regimes)}")


def main():
    found, total = per_country()
    listed_parents(found, total)


if __name__ == "__main__":
    main()
