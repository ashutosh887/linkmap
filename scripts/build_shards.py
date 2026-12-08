import argparse
import gzip
import json
import re
import shutil
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_web_data import EXPORTS, run_rows
from store_info import store_info

ROOT = Path(__file__).resolve().parent.parent
FULL_STORE = ROOT / "linkmap.rl"
OUT_DIR = ROOT / "web" / "public"
STATS_FILE = ROOT / "results" / "shard_stats.txt"
OWNER_HOPS = 7
DEFAULT_SHARD_COMPANIES = 5000
NAME_CHUNK = 8000
NODE_TABLES = ("companies", "persons", "sanctioned", "ukdesignated", "eudesignated", "flags", "legal_entities")
OWN_TABLES = ("owns_company", "owns_person")
CONTROL_TABLES = ("controls_company", "controls_person")
OWNED_TABLES = ("owned_company", "owned_person")
LISTING_TABLES = {
    "listed_company": ("companies", "sanctioned"), "listed_person": ("persons", "sanctioned"),
    "uk_listed_company": ("companies", "ukdesignated"), "uk_listed_person": ("persons", "ukdesignated"),
    "eu_listed_company": ("companies", "eudesignated"), "eu_listed_person": ("persons", "eudesignated"),
}
LEI_TABLES = ("has_lei", "consolidates")
REGIMES_LOADED = ROOT / "queries" / "regimes_loaded.cypher"


def normalise_name(name):
    return re.sub(r"[^A-Z0-9]", "", name.upper())


def write_gzip(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    with open(path, "wb") as sink:
        sink.write(gzip.compress(data, compresslevel=9, mtime=0))
    return path.stat().st_size


def load():
    tables = {name: run_rows(FULL_STORE, statement) for name, statement in EXPORTS.items()}
    index = {
        "companies": {row[0]: row for row in tables["companies"]},
        "persons": {row[0]: row for row in tables["persons"]},
        "sanctioned": {row[0]: row for row in tables["sanctioned"]},
        "ukdesignated": {row[0]: row for row in tables["ukdesignated"]},
        "eudesignated": {row[0]: row for row in tables["eudesignated"]},
        "flags": {row[0]: row for row in tables["flags"]},
        "legal_entities": {row[0]: row for row in tables["legal_entities"]},
    }
    incoming = defaultdict(list)
    for table in OWN_TABLES:
        for position, row in enumerate(tables[table]):
            incoming[row[1]].append((table, position))
    controls = defaultdict(list)
    for table in CONTROL_TABLES:
        for position, row in enumerate(tables[table]):
            controls[row[1]].append((table, position))
    listings = defaultdict(list)
    for table in LISTING_TABLES:
        for position, row in enumerate(tables[table]):
            listings[(LISTING_TABLES[table][0], row[0])].append((table, position))
    previous = defaultdict(list)
    for table in OWNED_TABLES:
        for position, row in enumerate(tables[table]):
            previous[row[1]].append((table, position))
    flags = defaultdict(list)
    for position, row in enumerate(tables["has_flag"]):
        flags[row[0]].append(position)
    leis = defaultdict(list)
    for position, row in enumerate(tables["has_lei"]):
        leis[row[0]].append(position)
    parents = defaultdict(list)
    for position, row in enumerate(tables["consolidates"]):
        parents[row[1]].append(position)
    return tables, index, incoming, controls, listings, flags, previous, leis, parents


def add_declared_parents(members, tables, leis, parents, nodes, rows):
    for member in members:
        for position in leis.get(member, ()):
            rows["has_lei"].add(position)
            lei = tables["has_lei"][position][1]
            nodes["legal_entities"].add(lei)
            for parent in parents.get(lei, ()):
                rows["consolidates"].add(parent)
                nodes["legal_entities"].add(tables["consolidates"][parent][0])


def build_shard(members, tables, index, incoming, controls, listings, flags, previous, leis, parents):
    nodes = {name: set() for name in NODE_TABLES}
    rows = {name: set() for name in list(OWN_TABLES) + list(CONTROL_TABLES) + list(OWNED_TABLES) + list(LISTING_TABLES) + list(LEI_TABLES) + ["has_flag"]}
    nodes["companies"].update(members)
    for member in members:
        seen = {member}
        frontier = [member]
        for _ in range(OWNER_HOPS):
            following = []
            for target in frontier:
                for table, position in [*incoming.get(target, ()), *controls.get(target, ()), *previous.get(target, ())]:
                    rows[table].add(position)
                    start = tables[table][position][0]
                    if table in ("owns_company", "controls_company", "owned_company"):
                        nodes["companies"].add(start)
                        if start not in seen:
                            seen.add(start)
                            following.append(start)
                    else:
                        nodes["persons"].add(start)
            frontier = following
            if not frontier:
                break
        for target in seen:
            for table, position in previous.get(target, ()):
                rows[table].add(position)
                nodes["companies" if table == "owned_company" else "persons"].add(tables[table][position][0])
            for table, position in controls.get(target, ()):
                rows[table].add(position)
                nodes["companies" if table == "controls_company" else "persons"].add(tables[table][position][0])
            for position in flags.get(target, ()):
                rows["has_flag"].add(position)
                nodes["flags"].add(tables["has_flag"][position][1])
    for kind in ("companies", "persons"):
        for key in nodes[kind]:
            for table, position in listings.get((kind, key), ()):
                rows[table].add(position)
                nodes[LISTING_TABLES[table][1]].add(tables[table][position][1])
    add_declared_parents(members, tables, leis, parents, nodes, rows)
    payload = {name: [index[name][key] for key in sorted(nodes[name])] for name in NODE_TABLES}
    for name, positions in rows.items():
        payload[name] = [tables[name][position] for position in sorted(positions)]
    return payload


def chunked(items, size):
    for start in range(0, len(items), size):
        yield items[start:start + size]


def write_manifest(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":")))


def build_names(tables, incoming, out_dir):
    entries = []
    for number, name, _external, _status in tables["companies"]:
        if not name:
            continue
        normalised = normalise_name(name)
        if normalised:
            entries.append((normalised, number, name, 1 if number in incoming else 0))
    entries.sort()
    target = out_dir / "names"
    if target.exists():
        shutil.rmtree(target)
    starts = []
    total = 0
    biggest = 0
    for position, group in enumerate(chunked(entries, NAME_CHUNK)):
        size = write_gzip(target / f"{position:03d}.json.gz", [[number, name, owned] for _, number, name, owned in group])
        starts.append(group[0][0])
        total += size
        biggest = max(biggest, size)
    write_manifest(target / "manifest.json", {"starts": starts, "entries": len(entries)})
    return {"name_files": len(starts) + 1, "name_entries": len(entries), "name_bytes": total, "name_biggest_file_bytes": biggest}


def build(out_dir, names, shard_companies):
    tables, index, incoming, controls, listings, flags, previous, leis, parents = load()
    ordered = sorted(index["companies"])
    target = out_dir / "shards"
    if target.exists():
        shutil.rmtree(target)
    sizes = []
    starts = []
    for position, members in enumerate(chunked(ordered, shard_companies)):
        payload = build_shard(members, tables, index, incoming, controls, listings, flags, previous, leis, parents)
        sizes.append((write_gzip(target / f"{position:04d}.json.gz", payload), len(members)))
        starts.append(members[0])
    witness_total = sum(len(tables[name]) for name in OWN_TABLES + CONTROL_TABLES)
    write_manifest(target / "manifest.json", {"starts": starts, "companies": len(ordered), "witness_total_edges": witness_total, "regimes_loaded": dict(zip(("eu", "un"), run_rows(FULL_STORE, REGIMES_LOADED.read_text())[0]))})
    stats = {
        "companies": len(ordered),
        "companies_per_shard": shard_companies,
        "witness_total_edges": witness_total,
        "eu_listings": len(tables["eu_listed_company"]) + len(tables["eu_listed_person"]),
        "has_lei_edges": len(tables["has_lei"]),
        "declared_parent_edges": len(tables["consolidates"]),
        "shard_files": len(sizes) + 1,
        "shard_bytes_total": sum(size for size, _ in sizes),
        "shard_bytes_largest": max(sizes)[0],
        "shard_bytes_median": sorted(size for size, _ in sizes)[len(sizes) // 2],
    }
    if names:
        stats.update(build_names(tables, incoming, out_dir))
    (out_dir / "store-info.json").write_text(json.dumps(store_info(FULL_STORE), indent=2) + "\n")
    return stats


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(OUT_DIR))
    parser.add_argument("--no-names", action="store_true")
    parser.add_argument("--shard-companies", type=int, default=DEFAULT_SHARD_COMPANIES)
    args = parser.parse_args()
    stats = build(Path(args.out), not args.no_names, args.shard_companies)
    stats["files_total"] = stats["shard_files"] + stats.get("name_files", 0)
    stats["bytes_total"] = stats["shard_bytes_total"] + stats.get("name_bytes", 0)
    lines = [f"{key}: {value}" for key, value in stats.items()]
    STATS_FILE.parent.mkdir(exist_ok=True)
    STATS_FILE.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
