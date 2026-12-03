import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
QUERY_DIR = ROOT / "queries"
GRAPH_STORE = ROOT / "linkmap-global.rl"
FULL_STORE = ROOT / "data/work/linkmap-global-full.rl"
RELATE = shutil.which("relate") or str(Path.home() / ".local/bin/relate")
MEMO_QUERIES = ["global_entity", "global_parent_chain", "global_listings", "global_screen"]
LEI_SHAPE = re.compile(r"^[A-Z0-9]{18}[0-9]{2}$")
GLEIF_SOURCE = "GLEIF Golden Copy 2026-12-02 16:00 UTC (CC0 1.0)"
CONSOLIDATION_NOTE = (
    "GLEIF records accounting consolidation (who consolidates whom in its financial statements), never a shareholding percentage. "
    "A listed consolidating parent indicates control. The OFAC 50 Percent Rule needs aggregate ownership of 50% or more, which "
    "GLEIF does not record, so the OFAC reading is: control indicated, percentage unknown. The UK and EU owned-or-controlled tests "
    "also count control, so the same parent is evidence for them, still to be confirmed against ownership records."
)
EXCEPTION_WORDS = {
    "NATURAL_PERSONS": "controlled by natural persons",
    "NON_CONSOLIDATING": "the parent does not consolidate it",
    "NO_KNOWN_PERSON": "no known person controls it",
    "NON_PUBLIC": "the parent is not public (reporting exception)",
    "NO_LEI": "the parent has no LEI",
    "BINDING_LEGAL_COMMITMENTS": "binding legal commitments prevent disclosure",
    "LEGAL_OBSTACLES": "legal obstacles prevent disclosure",
    "DISCLOSURE_DETRIMENTAL": "disclosure would be detrimental",
    "DETRIMENT_NOT_EXCLUDED": "detriment not excluded",
    "CONSENT_NOT_OBTAINED": "consent not obtained",
}


def query_text(name):
    return (QUERY_DIR / f"{name}.cypher").read_text().strip()


def run(database, names, lei):
    command = [RELATE, "--database", str(database), "--read-only", "--mode", "envelope", "--param", f"lei={json.dumps(lei)}",
               "-c", "; ".join(query_text(name) for name in names)]
    completed = subprocess.run(command, capture_output=True, text=True)
    if completed.returncode != 0:
        raise RuntimeError(completed.stdout + completed.stderr)
    envelopes = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
    return {name: envelope["rows"] for name, envelope in zip(names, envelopes)}


def store_for(lei, prefer_full):
    candidates = [FULL_STORE, GRAPH_STORE] if prefer_full else [GRAPH_STORE, FULL_STORE]
    for database in candidates:
        if database.exists() and run(database, ["global_entity"], lei)["global_entity"]:
            return database
    return None


def screening(lei, prefer_full=False):
    database = store_for(lei, prefer_full)
    if database is None:
        return {"lei": lei, "found": False}
    rows = run(database, MEMO_QUERIES + ["global_other_names"], lei)
    return {"lei": lei, "found": True, "store": database.name, "entity": rows["global_entity"][0], "chain": rows["global_parent_chain"],
            "listings": rows["global_listings"], "screen": rows["global_screen"], "other_names": rows["global_other_names"][0]["other_names"]}


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def exception_line(kind, reason):
    if not reason:
        return f"{kind} parent: none reported and no reporting exception filed"
    return f"{kind} parent: none reported; GLEIF reporting exception {reason} ({EXCEPTION_WORDS.get(reason, reason.lower().replace('_', ' '))})"


def listing_line(row):
    where = "this entity" if row["hops"] == 0 else f"{row['name']} ({row['lei']}, {row['country']}), {row['hops']} hop{'s' if row['hops'] != 1 else ''} up"
    if row["method"] == "lei-identifier":
        basis = "the list entry quotes this LEI"
    else:
        basis = (f"name '{row['normalised_name']}' ({row['name_field']} name), {row['candidates']} list entr{'y' if row['candidates'] == 1 else 'ies'}, "
                 f"{row['lei_candidates']} LEI{'s' if row['lei_candidates'] != 1 else ''} share it")
        if row["alias_only"]:
            basis += ", alias only"
        if row["country_conflict"]:
            basis += f", country conflict (list {row['list_countries'] or '?'} vs LEI {row['country'] or '?'})"
        elif row["match_strength"] == "name_country":
            basis += f", country agrees ({row['country']})"
    kind = "MATCH" if row["strong"] else "LEAD"
    return f"{row['regime']} {kind}: {where} -> {row['list_name']} [{row['list_id']}, {row['programme'] or 'no programme'}]; {basis}"


def memo_text(result):
    lei = result["lei"]
    if not result["found"]:
        lines = [f"LinkMap global screening memo for LEI {lei}", ""]
        if not LEI_SHAPE.match(lei):
            lines.append("This is not an LEI (20 characters, the last two digits).")
        else:
            lines.append(f"Not in {GRAPH_STORE.name}: in {GLEIF_SOURCE} this LEI has no parent, no consolidated child and no OFAC, UK or EU list edge, or it is not issued.")
            lines.append(f"Build the full store ({FULL_STORE.relative_to(ROOT)}, all LEIs) with: python3 scripts/build_global.py")
        return "\n".join(lines)
    entity = result["entity"]
    database = ROOT / result["store"] if (ROOT / result["store"]).exists() else FULL_STORE
    lines = [f"LinkMap global screening memo for LEI {lei}", "",
             f"{entity['name']}", f"legal address country {entity['country'] or '?'}, jurisdiction {entity['jurisdiction'] or '?'}, "
             f"city {entity['city'] or '?'}, entity status {entity['entity_status']}, LEI {entity['registration_status']}",
             f"registration authority {entity['registration_authority'] or '?'} id {entity['registration_id'] or '?'}"]
    if result["other_names"]:
        lines.append("other names: " + "; ".join(result["other_names"]))
    lines += ["", "Ruling (screening lead, not legal advice)"]
    for row in result["screen"]:
        lines.append(f"  {row['regime']}: {row['verdict']} (listed itself {str(row['self_listed']).lower()}, listed parents {row['listed_parents']}, entities with leads {row['lead_entities']})")
    lines += ["", "Parent chain (GLEIF accounting consolidation)"]
    chain = result["chain"]
    direct = [row for row in chain if row["direct_hops"] is not None]
    if direct:
        for row in direct:
            marks = [label for label, flag in (("direct parent", row["direct_parent"]), ("declared ultimate parent", row["ultimate_parent"])) if flag]
            lines.append(f"  {row['direct_hops']}. {row['name']} ({row['lei']}, {row['country']}){' - ' + ', '.join(marks) if marks else ''}")
    else:
        lines.append("  " + exception_line("direct", entity["direct_parent_exception"]))
    ultimate = [row for row in chain if row["ultimate_parent"]]
    if ultimate:
        for row in ultimate:
            if row["direct_hops"] is None:
                lines.append(f"  ultimate parent (declared, not reached through direct parents): {row['name']} ({row['lei']}, {row['country']})")
    else:
        lines.append("  " + exception_line("ultimate", entity["ultimate_parent_exception"]))
    others = [row for row in chain if row["direct_hops"] is None and not row["ultimate_parent"]]
    for row in others:
        lines.append(f"  also above it through a declared ultimate parent: {row['name']} ({row['lei']}, {row['country']}), {row['hops']} hops")
    lines += ["", "Listings anywhere in the chain"]
    lines += [f"  {listing_line(row)}" for row in result["listings"]] or ["  none on OFAC SDN, the UK Sanctions List or the EU financial sanctions list"]
    lines += ["", "What this cannot tell you", "  " + CONSOLIDATION_NOTE,
              "  Name matches are exact normalised names. MATCH needs one list entry, a primary name, 2 or more tokens, no country conflict and one LEI with that name, or an LEI quoted in the list entry. LEAD is anything weaker.",
              "", "Sources", f"  {GLEIF_SOURCE}; OFAC SDN, UK Sanctions List and EU financial sanctions files used by the UK store",
              f"  store {database.relative_to(ROOT)} sha256 {sha256(database)[:16]}",
              "", "Re-run",
              f"  relate --database {database.relative_to(ROOT)} --read-only --param lei='\"{lei}\"' -c \"$(cat queries/global_screen.cypher)\"",
              f"  python3 scripts/global_memo.py {lei}"]
    return "\n".join(lines)


def search(text, prefer_full):
    database = FULL_STORE if prefer_full and FULL_STORE.exists() else GRAPH_STORE
    command = [RELATE, "--database", str(database), "--read-only", "--mode", "envelope", "--param", f"text={json.dumps(text)}", "-c", query_text("global_search")]
    completed = subprocess.run(command, capture_output=True, text=True, check=True)
    return json.loads(completed.stdout.splitlines()[0])["rows"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("lei_or_name")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--full", action="store_true")
    args = parser.parse_args()
    text = args.lei_or_name.strip()
    if not LEI_SHAPE.match(text.upper()):
        hits = search(text, args.full)
        if not hits:
            print(f"No LEI entity named '{text}' in the store.")
            sys.exit(1)
        for hit in hits:
            print(f"{hit['lei']}  {hit['name']} ({hit['country']}, {hit['entity_status']})")
        if len(hits) > 1:
            return
        text = hits[0]["lei"]
    result = screening(text.upper(), args.full)
    print(json.dumps(result, ensure_ascii=False, indent=1) if args.json else memo_text(result))


if __name__ == "__main__":
    main()
