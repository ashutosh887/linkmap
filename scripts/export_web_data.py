import argparse
import gzip
import json
import os
import subprocess
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))

OWN_FIELDS = "r.shares_lo, r.shares_hi, r.voting_lo, r.voting_hi, r.appoints, r.influence, r.notified_on"
LISTED_FIELDS = "r.method, r.normalised_name, r.confidence, r.candidates, r.alias_only, r.exact_id, r.match_strength, coalesce(r.name_lead, false)"
EU_LISTED_FIELDS = LISTED_FIELDS + ", r.country_conflict"
OWNED_FIELDS = OWN_FIELDS + ", r.ceased_on"

EXPORTS = {
    "companies": "MATCH (c:Company) RETURN c.number, c.name, c.external, c.status",
    "persons": "MATCH (p:Person) RETURN p.key, p.name, p.birth_year, p.birth_month",
    "sanctioned": "MATCH (s:Sanctioned) RETURN s.sdn_id, s.name, s.type, s.programs",
    "ukdesignated": "MATCH (u:UKDesignated) RETURN u.id, u.uk_id, u.name, u.type, u.regime, u.designation_source, u.sanctions_imposed, u.designated_on",
    "flags": "MATCH (f:Flag) RETURN f.id, f.type, f.category, f.description",
    "eudesignated": "MATCH (e:EUDesignated) RETURN e.id, e.name, e.type, e.programme, e.listed_on",
    "legal_entities": "MATCH (e:LegalEntity) RETURN e.lei, e.name, e.country, e.ra, e.ra_entity_id",
    "owns_company": f"MATCH (a:Company)-[r:OWNS]->(b:Company) RETURN a.number, b.number, {OWN_FIELDS}",
    "owns_person": f"MATCH (a:Person)-[r:OWNS]->(b:Company) RETURN a.key, b.number, {OWN_FIELDS}",
    "controls_company": f"MATCH (a:Company)-[r:CONTROLS]->(b:Company) RETURN a.number, b.number, {OWN_FIELDS}",
    "controls_person": f"MATCH (a:Person)-[r:CONTROLS]->(b:Company) RETURN a.key, b.number, {OWN_FIELDS}",
    "owned_company": f"MATCH (a:Company)-[r:OWNED]->(b:Company) RETURN a.number, b.number, {OWNED_FIELDS}",
    "owned_person": f"MATCH (a:Person)-[r:OWNED]->(b:Company) RETURN a.key, b.number, {OWNED_FIELDS}",
    "listed_company": f"MATCH (a:Company)-[r:LISTED_AS]->(s:Sanctioned) RETURN a.number, s.sdn_id, {EU_LISTED_FIELDS}",
    "listed_person": f"MATCH (a:Person)-[r:LISTED_AS]->(s:Sanctioned) RETURN a.key, s.sdn_id, {EU_LISTED_FIELDS}",
    "uk_listed_company": f"MATCH (a:Company)-[r:UK_LISTED_AS]->(u:UKDesignated) RETURN a.number, u.id, {LISTED_FIELDS}",
    "uk_listed_person": f"MATCH (a:Person)-[r:UK_LISTED_AS]->(u:UKDesignated) RETURN a.key, u.id, {LISTED_FIELDS}",
    "eu_listed_company": f"MATCH (a:Company)-[r:EU_LISTED_AS]->(e:EUDesignated) RETURN a.number, e.id, {EU_LISTED_FIELDS}",
    "eu_listed_person": f"MATCH (a:Person)-[r:EU_LISTED_AS]->(e:EUDesignated) RETURN a.key, e.id, {EU_LISTED_FIELDS}",
    "has_lei": "MATCH (c:Company)-[:HAS_LEI]->(e:LegalEntity) RETURN c.number, e.lei",
    "consolidates": "MATCH (p:LegalEntity)-[r:CONSOLIDATES]->(e:LegalEntity) RETURN p.lei, e.lei, r.kind, r.in_psc_chain",
    "has_flag": "MATCH (c:Company)-[h:HAS_FLAG]->(f:Flag) RETURN c.number, f.id, h.since, h.until",
}


def run_rows(database, statement):
    result = subprocess.run(
        [RELATE, "--database", str(database), "--read-only", "--expression-memory-limit", "none", "--mode", "jsonl", statement],
        check=True, capture_output=True, text=True)
    rows = []
    for line in result.stdout.splitlines():
        if line.strip():
            rows.append(list(json.loads(line).values()))
    return rows


SHARD_ONLY_EXPORTS = ("eudesignated", "legal_entities", "eu_listed_company", "eu_listed_person", "has_lei", "consolidates")


def export(database, out):
    payload = {name: run_rows(database, statement) for name, statement in EXPORTS.items() if name not in SHARD_ONLY_EXPORTS}
    payload["counts"] = {name: len(rows) for name, rows in payload.items()}
    with gzip.open(out, "wt", encoding="utf-8", compresslevel=9) as sink:
        json.dump(payload, sink, separators=(",", ":"))
    return payload["counts"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    print(export(args.database, args.out))


if __name__ == "__main__":
    main()
