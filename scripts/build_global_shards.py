import argparse
import gzip
import json
import shutil
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_web_data import run_rows
from global_memo import GRAPH_STORE, sha256

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "web/public/global"
STATS_FILE = ROOT / "results/global_shard_stats.txt"
CHAIN_HOPS = 12
DEFAULT_MEMBERS = 6000
ENTITY_COLUMNS = ("lei", "name", "country", "jurisdiction", "city", "category", "legal_form", "entity_status", "registration_status",
                  "ra", "ra_entity_id", "direct_parent_exception", "ultimate_parent_exception")
CODED_ENTITY_COLUMNS = {"country", "jurisdiction", "city", "category", "legal_form", "entity_status", "registration_status", "ra",
                        "direct_parent_exception", "ultimate_parent_exception"}
EDGE_COLUMNS = ("kind", "relationship_status", "accounting_standard")
LISTING_FIELDS = ("r.method, r.match_strength, r.normalised_name, r.name_field, r.candidates, r.lei_candidates, r.alias_only, "
                  "r.country_conflict, r.list_countries, r.strong, r.exact_id")
EXPORTS = {
    "entities": "MATCH (e:Entity) RETURN e.lei, e.name, e.country, e.jurisdiction, e.city, e.category, e.legal_form, e.entity_status, "
                "e.registration_status, e.ra, e.ra_entity_id, e.direct_parent_exception, e.ultimate_parent_exception",
    "consolidates": "MATCH (p:Entity)-[r:CONSOLIDATES]->(c:Entity) RETURN p.lei, c.lei, r.kind, r.relationship_status, r.accounting_standard",
    "lists": "MATCH (:Entity)-[:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->(d) "
             "RETURN DISTINCT d.id, labels(d)[0], d.list_id, d.name, d.type, d.programme, d.listed_on",
    "listings": f"MATCH (e:Entity)-[r:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->(d) RETURN e.lei, d.id, type(r), {LISTING_FIELDS}",
}


def write_gzip(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    path.write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    return path.stat().st_size


def encode(rows, columns, coded):
    dictionaries = {column: {} for column in columns if column in coded}
    encoded = []
    for row in rows:
        out = []
        for column, value in zip(columns, row):
            if column in dictionaries:
                out.append(dictionaries[column].setdefault(value, len(dictionaries[column])))
            else:
                out.append(value)
        encoded.append(out)
    return encoded, {column: list(values) for column, values in dictionaries.items()}


def compact(entity_rows, edges, lists, hits):
    position = {row[0]: index for index, row in enumerate(entity_rows)}
    entities, entity_codes = encode(entity_rows, ENTITY_COLUMNS, CODED_ENTITY_COLUMNS)
    edge_rows, edge_codes = encode([row[2:] for row in edges], EDGE_COLUMNS, set(EDGE_COLUMNS))
    return {"entity_columns": ENTITY_COLUMNS, "entity_codes": entity_codes, "entities": entities,
            "edge_columns": EDGE_COLUMNS, "edge_codes": edge_codes,
            "consolidates": [[row[0], position[row[1]], *coded] for row, coded in zip(edges, edge_rows)],
            "lists": lists, "listings": [[position[row[0]], *row[1:]] for row in hits]}


def build(members_per_shard):
    tables = {name: run_rows(GRAPH_STORE, statement) for name, statement in EXPORTS.items()}
    entities = {row[0]: row for row in tables["entities"]}
    lists = {row[0]: row for row in tables["lists"]}
    parents = defaultdict(list)
    for row in tables["consolidates"]:
        parents[row[1]].append(row)
    listings = defaultdict(list)
    for row in tables["listings"]:
        listings[row[0]].append(row)
    ordered = sorted(entities)
    target = OUT_DIR / "shards"
    if target.exists():
        shutil.rmtree(target)
    starts, sizes = [], []
    for position in range(0, len(ordered), members_per_shard):
        members = ordered[position:position + members_per_shard]
        edges = [row for lei in members for row in parents.get(lei, ())]
        hits = [row for lei in members for row in listings.get(lei, ())]
        payload = compact([entities[lei] for lei in members], edges, [lists[key] for key in sorted({row[1] for row in hits})], hits)
        name = f"{len(starts):04d}.json.gz"
        sizes.append(write_gzip(target / name, payload))
        starts.append(members[0])
    store_sha = sha256(GRAPH_STORE)
    (target / "manifest.json").write_text(json.dumps({"starts": starts, "entities": len(ordered), "store_sha256": store_sha,
                                                      "chain_hops": CHAIN_HOPS, "golden_copy": "2026-12-02 16:00 UTC"}, separators=(",", ":")))
    lines = ["Global browser shards: LEI-sorted entities, each with its parent edges and list edges; the browser follows parents across shards",
             f"store: {GRAPH_STORE.name} sha256 {store_sha}", "script: scripts/build_global_shards.py",
             f"entities: {len(ordered)}; members per shard: {members_per_shard}; shard files: {len(sizes)} plus manifest",
             f"bytes total: {sum(sizes)}; largest: {max(sizes)}; median: {sorted(sizes)[len(sizes) // 2]}",
             f"list nodes referenced: {len(lists)}; list edges: {len(tables['listings'])}; consolidation edges: {len(tables['consolidates'])}"]
    STATS_FILE.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--members", type=int, default=DEFAULT_MEMBERS)
    args = parser.parse_args()
    build(args.members)


if __name__ == "__main__":
    main()
