import argparse
import csv
import json
import re
import statistics
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import four_regimes as fr
from placeholder_numbers import is_placeholder
import sanctions_verdicts as sv

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "contracts"
WORK = ROOT / "data" / "work" / "contracts"
RESULTS = ROOT / "results"
QUERIES = ROOT / "queries"
SCOPES = ("all-blockers", "company-blockers-only")
SETTLED = fr.SETTLED
SINGLE_AWARD_CAP = 100_000_000
GLEIF_PARENT = "MATCH (c:Company {number: $number}) OPTIONAL MATCH (c)-[:HAS_LEI]->(:LegalEntity)<-[:CONSOLIDATES]-(p:LegalEntity) RETURN count(DISTINCT p) AS parents"
OWNER_PLACES = WORK / "corporate_owner_countries.tsv"
IN_STORE = "UNWIND $numbers AS n MATCH (c:Company {number: n}) RETURN c.number AS number, c.name AS name, coalesce(c.external, false) AS external"


def owner_places():
    with OWNER_PLACES.open() as handle:
        return {r["registration_number"]: r for r in csv.DictReader(handle, delimiter="\t")}


def plain_name(text):
    words = re.sub(r"[^A-Z0-9 ]+", " ", str(text or "").upper()).split()
    words = ["LIMITED" if w == "LTD" else "PLC" if w == "PUBLIC" else w for w in words]
    return " ".join(w for w in words if w not in {"THE", "COMPANY", "LIMITED", "PLC"})


def read_rows(path):
    with path.open() as handle:
        return list(csv.DictReader(handle))


def downloaded():
    lines = []
    for source in ("cf", "fts"):
        bulk = sorted((RAW / "bulk").glob(f"{source}_*.jsonl.gz.done"))
        years = [p.name.split("_")[1].split(".")[0] for p in bulk]
        urls = sorted({p.read_text().strip().rsplit("=", 1)[0] for p in bulk})
        windows = [json.loads(p.read_text()) for p in (RAW / source).glob("*/*.done")]
        span = f"{min(w['from'] for w in windows)[:10]} to {max(w['to'] for w in windows)[:10]}" if windows else "none"
        lines.append(f"downloaded {source}: OCP Data Registry bulk years {', '.join(years) or 'none'} ({', '.join(urls)}); "
                     f"API day windows {len(windows)} ({span}), capped windows {sum(1 for w in windows if w['capped'])}")
    return lines


def amount_of(row):
    try:
        return float(row["amount"])
    except (TypeError, ValueError):
        return None


def value_lines(rows, label):
    awards = {}
    for row in rows:
        awards[(row["source"], row["ocid"], row["award_id"])] = row
    gbp = [amount_of(r) for r in awards.values() if r["currency"] == "GBP" and amount_of(r) is not None]
    single = [amount_of(r) for r in awards.values() if r["currency"] == "GBP" and amount_of(r) is not None and int(r["suppliers_on_award"]) == 1]
    other = Counter(r["currency"] or "none" for r in awards.values() if r["currency"] != "GBP" or amount_of(r) is None)
    suppliers = {r["number"] for r in rows if r["number"]}
    by_source = defaultdict(set)
    for r in awards.values():
        if r["number"] and amount_of(r) is not None:
            by_source[r["source"]].add((r["number"], round(amount_of(r)), r["award_date"][:10]))
    twins = by_source["cf"] & by_source["fts"]
    twin_value = sum(amount for _, amount, _ in twins)
    capped = [a for a in single if a <= SINGLE_AWARD_CAP]
    largest = sorted((r for r in awards.values() if r["currency"] == "GBP" and amount_of(r) is not None), key=amount_of, reverse=True)[:3]
    return [f"{label}: awards {len(awards)}, unique suppliers {len(suppliers)}, award-supplier rows {len(rows)}",
            f"{label}: sum of stated award values GBP {sum(gbp):,.2f} over {len(gbp)} awards with a GBP value; single-supplier awards only GBP {sum(single):,.2f} over {len(single)} awards",
            f"{label}: single-supplier awards with a stated value of GBP {SINGLE_AWARD_CAP:,.0f} or less: GBP {sum(capped):,.2f} over {len(capped)} awards",
            f"{label}: median GBP award {statistics.median(gbp):,.2f}" if gbp else f"{label}: median GBP award n/a",
            f"{label}: awards without a GBP value: {sum(other.values())} ({sum(v for k, v in other.items() if k != 'none')} in other currencies, {other.get('none', 0)} with no value): {dict(other) if other else 0}",
            f"{label}: largest stated values (framework ceilings are stated as one award): " + "; ".join(f"GBP {amount_of(r):,.0f} {r['notice_url']} ({r['suppliers_on_award']} suppliers)" for r in largest),
            f"{label}: awards that may be the same contract on both Contracts Finder and Find a Tender (same supplier number, amount and award date): {len(twins)}, GBP {twin_value:,.0f}"]


def store_lookup(database, numbers):
    import relate
    connection = relate.connect(str(database), read_only=True)
    found = {}
    numbers = sorted(numbers)
    for start in range(0, len(numbers), 2000):
        for row in connection.execute(IN_STORE, {"numbers": numbers[start:start + 2000]}):
            found[row["number"]] = {"name": row["name"], "external": row["external"]}
    branches_statement = (QUERIES / "incomplete_branches.cypher").read_text()
    controlling_statement = (QUERIES / "contracts_incomplete_controlling.cypher").read_text()
    incomplete = {}
    for number in found:
        branches = [dict(r) for r in connection.execute(branches_statement, {"number": number})]
        external = [b for b in branches if b["external"] and not b["beyond_cap"]]
        controlling = [dict(r) for r in connection.execute(controlling_statement, {"number": number})] if external else []
        gleif = connection.execute(GLEIF_PARENT, {"number": number}).single()["parents"] if controlling else 0
        incomplete[number] = {"branches": len(branches), "external": external, "controlling": controlling, "gleif_parents": gleif}
    connection.close()
    return found, incomplete


def verdicts(database):
    out = {}
    for scope in SCOPES:
        rows = fr.all_rows(database, scope)
        numbers = set().union(*(rows[p] for p in fr.PREFIXES))
        out[scope] = {n: v for n in numbers if any((v := fr.views(rows, n, scope)).values())}
    return out


def settled_regimes(view):
    return [p.upper() for p in fr.PREFIXES if view[p] and view[p]["verdict"] == SETTLED[p]]


def possible_regimes(view):
    return [p.upper() for p in fr.PREFIXES if view[p] and view[p]["verdict"] != SETTLED[p]]


def listed_directly(view):
    return [p.upper() for p in fr.PREFIXES if fr.directly(p, view[p])]


def blocker_names(view):
    names = []
    for prefix in fr.PREFIXES:
        for blocker in (view[prefix] or {}).get("blockers", []):
            names.append(f"{prefix.upper()}:{blocker['name']}")
    return sorted(set(names))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--rows", type=Path, default=WORK / "award_suppliers.csv")
    args = parser.parse_args()
    started = time.time()
    rows = read_rows(args.rows)
    numbers = {r["number"] for r in rows if r["number"]}
    found, incomplete = store_lookup(args.database, numbers)
    regime_views = verdicts(args.database)
    lines = [f"command: python3 scripts/contracts_extract.py && /tmp/lmvenv/bin/python scripts/contracts_join.py --database {args.database.name}",
             f"store: {args.database.name}", "join key: Companies House number from OCDS supplier parties (identifier or additionalIdentifiers with scheme GB-COH, or a GB-COH- party id), digits zero-padded to 8, letter prefixes (SC, NI, OC, ...) kept with the digits padded to 8 characters",
             "value: award.value, else the sum of contracts[].value with that awardID; each award counted once however many of its suppliers match; GBP only, other currencies counted, not converted",
             "dedupe: one row per (ocid, award id, supplier), keeping the newest release"]
    lines += downloaded()
    for source in ("cf", "fts", "all"):
        subset = [r for r in rows if source == "all" or r["source"] == source]
        if not subset:
            continue
        with_number = [r for r in subset if r["number"]]
        coh_flagged = [r for r in subset if "|" in r["scheme"]]
        lines.append(f"[{source}] award-supplier rows {len(subset)}; carrying a GB-COH identifier {len(coh_flagged)} ({100 * len(coh_flagged) / len(subset):.1f}%); with a usable number after normalising {len(with_number)} ({100 * len(with_number) / len(subset):.1f}%)")
        if source != "all":
            years = defaultdict(lambda: [0, 0])
            for r in subset:
                years[r["award_date"][:4] or "none"][0] += 1
                years[r["award_date"][:4] or "none"][1] += bool(r["number"])
            lines.append(f"[{source}] share of award-supplier rows with a usable number, by award year: " + "; ".join(f"{y} {n}/{t} ({100 * n / t:.0f}%)" for y, (t, n) in sorted(years.items())))
        lines += [f"[{source}] {line}" for line in value_lines(subset, "all awards")]
        in_store = [r for r in with_number if r["number"] in found]
        lines.append(f"[{source}] rows whose supplier is a Company in the store: {len(in_store)}; unique suppliers in the store {len({r['number'] for r in in_store})} of {len({r['number'] for r in with_number})} numbered suppliers")
    matches = []
    for scope in SCOPES:
        views = regime_views[scope]
        hit = [r for r in rows if r["number"] in views]
        lines.append(f"[{scope}] suppliers with a verdict under any regime (settled or possible): {len({r['number'] for r in hit})}")
        lines += [f"[{scope}] {line}" for line in value_lines(hit, "any verdict")] if hit else [f"[{scope}] any verdict: awards 0"]
        settled = [r for r in hit if settled_regimes(views[r["number"]])]
        lines += [f"[{scope}] {line}" for line in value_lines(settled, "settled verdict (OFAC blocked, UK or EU owned or controlled)")] if settled else [f"[{scope}] settled verdict: awards 0"]
        chain_only = [r for r in settled if not listed_directly(views[r["number"]])]
        lines += [f"[{scope}] {line}" for line in value_lines(chain_only, "settled through an ownership chain, supplier not itself listed")] if chain_only else [f"[{scope}] settled through a chain: awards 0"]
        for prefix in fr.PREFIXES:
            regime = [r for r in hit if prefix.upper() in settled_regimes(views[r["number"]])]
            lines.append(f"[{scope}] {prefix.upper()} {SETTLED[prefix]}: awards {len({(r['source'], r['ocid'], r['award_id']) for r in regime})}, suppliers {len({r['number'] for r in regime})}")
        if scope == "all-blockers":
            matches = hit
    for scope in SCOPES:
        verdict_names = {plain_name(v["name"]): n for n, view in regime_views[scope].items() for v in view.values() if v and v.get("name")}
        unnumbered = [r for r in rows if not r["number"] and plain_name(r["supplier_name"]) in verdict_names]
        lines.append(f"[{scope}] name check, suppliers with no usable number whose name (case, punctuation, LTD/LIMITED, PLC and THE set aside) equals a company with a verdict: "
                     f"{len(unnumbered)} rows" + (": " + "; ".join(sorted({f"{r['supplier_name']} -> {verdict_names[plain_name(r['supplier_name'])]} {r['notice_url']}" for r in unnumbered})[:10]) if unnumbered else ""))
    places = owner_places()

    def kind(owner_id):
        return "placeholder" if is_placeholder(owner_id) else places.get(owner_id, {}).get("kind", "no_psc_record")

    for item in incomplete.values():
        item["external_real"] = [b for b in item["external"] if kind(b["owner_id"]) != "placeholder"]
        item["controlling_real"] = [b for b in item["controlling"] if kind(b["owner_id"]) != "placeholder"]
        item["external_foreign"] = [b for b in item["external"] if kind(b["owner_id"]) == "outside_uk"]
        item["controlling_foreign"] = [b for b in item["controlling"] if kind(b["owner_id"]) == "outside_uk"]
        item["controlling_uk_off_register"] = [b for b in item["controlling"] if kind(b["owner_id"]) == "uk"]
    lines.append("INCOMPLETE owners: a Company owner off the Companies House register (external) with no incoming OWNS edge, so no PSC data above it. "
                 "'real number' leaves out owners whose registration number is a placeholder (N/A, 00000000, NONE ...), which the store keys on number, name and country of registration, so no two owners merge (results/placeholder_owners.txt). "
                 "'registered outside the UK' reads country_registered (else place_registered, else legal_authority) from the PSC records naming that registration number (scripts/contracts_owner_countries.py)")
    for key, label in (("external", "INCOMPLETE, a branch within 6 hops ends at an external company"),
                       ("external_real", "INCOMPLETE, a branch within 6 hops ends at an external company with a real registration number"),
                       ("controlling", "INCOMPLETE, the controlling chain (every hop more than 50% of shares) ends at an external company"),
                       ("controlling_real", "INCOMPLETE, the controlling chain ends at an external company with a real registration number"),
                       ("external_foreign", "INCOMPLETE, a branch within 6 hops ends at a company registered outside the UK"),
                       ("controlling_foreign", "INCOMPLETE, the controlling chain ends at a company registered outside the UK (headline)"),
                       ("controlling_uk_off_register", "INCOMPLETE, the controlling chain ends at a UK-registered owner whose number is not in the register snapshot")):
        subset = [r for r in rows if r["number"] in incomplete and incomplete[r["number"]][key]]
        lines += value_lines(subset, label) if subset else [f"{label}: awards 0"]
    foreign_suppliers = {r["number"] for r in rows if r["number"] in incomplete and incomplete[r["number"]]["controlling_foreign"]}
    with_gleif = {n for n in foreign_suppliers if incomplete[n]["gleif_parents"]}
    in_store_suppliers = {r["number"] for r in rows if r["number"] in found}
    lines.append(f"share of suppliers in the store whose controlling chain ends at a company registered outside the UK: {len(foreign_suppliers)} of {len(in_store_suppliers)} ({100 * len(foreign_suppliers) / len(in_store_suppliers):.1f}%)")
    notices = defaultdict(set)
    for r in rows:
        if r["source"] == "cf":
            notices[r["notice_url"]].add(r["award_id"])
    lines.append(f"Contracts Finder notices carrying more than one award id (lots, several suppliers, or an amended award kept in the record): {sum(1 for a in notices.values() if len(a) > 1)} of {len(notices)}")
    lines.append(f"of the {len(foreign_suppliers)} suppliers whose controlling chain ends at a company registered outside the UK, {len(with_gleif)} have a GLEIF-declared parent in the store (HAS_LEI then CONSOLIDATES), which the memo's Declared parents section shows")
    controlling = [r for r in rows if r["number"] in incomplete and incomplete[r["number"]]["controlling"]]
    owners = Counter()
    for number in {r["number"] for r in controlling}:
        for item in incomplete[number]["controlling_foreign"][:1]:
            owners[item["owner_name"] or item["owner_id"]] += 1
    lines.append("controlling owners registered outside the UK, most supplier companies: " + "; ".join(f"{name} ({count})" for name, count in owners.most_common(10)))
    lines.append(f"seconds: {time.time() - started:.0f}")
    (RESULTS / "contracts_counts.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))

    views = regime_views["all-blockers"]
    with (RESULTS / "contracts_matches.txt").open("w", newline="") as handle:
        handle.write(f"# command: /tmp/lmvenv/bin/python scripts/contracts_join.py --database {args.database.name}\n")
        handle.write("# every award-supplier row whose supplier has an OFAC, UK or EU verdict in the store (all-blockers scope); company_blockers_only says whether the verdict stands with company blockers alone\n")
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(["source", "notice_id", "notice_url", "award_date", "buyer", "title", "amount", "currency", "suppliers_on_award",
                         "supplier_number", "supplier_name_on_notice", "store_name", "settled", "possible", "directly_listed", "company_blockers_only", "blockers"])
        for r in sorted(matches, key=lambda r: (r["number"], r["award_date"])):
            view = views[r["number"]]
            notice_id = r["release_id"] if r["source"] == "fts" else r["notice_url"].rsplit("/", 1)[-1]
            writer.writerow([r["source"], notice_id, r["notice_url"], r["award_date"][:10], r["buyer"], r["title"][:120], r["amount"], r["currency"],
                             r["suppliers_on_award"], r["number"], r["supplier_name"], found.get(r["number"], {}).get("name", ""),
                             ",".join(settled_regimes(view)) or "-", ",".join(possible_regimes(view)) or "-", ",".join(listed_directly(view)) or "-",
                             str(r["number"] in regime_views["company-blockers-only"]).lower(), "; ".join(blocker_names(view))])
    header = ["source", "notice_url", "award_date", "buyer", "amount", "currency", "suppliers_on_award", "supplier_number", "store_name",
              "external_owner", "owner_kind", "owner_place", "hops", "chain", "bands"]
    per_supplier = defaultdict(list)
    with (WORK / "contracts_incomplete_awards.tsv").open("w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(header)
        for r in sorted(controlling, key=lambda r: (r["number"], r["award_date"])):
            first = (incomplete[r["number"]]["controlling_foreign"] or incomplete[r["number"]]["controlling"])[0]
            line = [r["source"], r["notice_url"], r["award_date"][:10], r["buyer"], r["amount"], r["currency"], r["suppliers_on_award"], r["number"],
                    found[r["number"]]["name"], f"{first['owner_name']} ({first['owner_id']})", kind(first["owner_id"]),
                    "" if kind(first["owner_id"]) == "placeholder" else places.get(first["owner_id"], {}).get("place_registered", ""), first["hops"], " <- ".join(first["chain"]), ",".join(first["bands"])]
            writer.writerow(line)
            per_supplier[r["number"]].append((r, line))
    with (RESULTS / "contracts_incomplete.txt").open("w", newline="") as handle:
        handle.write(f"# command: /tmp/lmvenv/bin/python scripts/contracts_join.py --database {args.database.name}\n")
        handle.write("# one row per supplier whose controlling chain (every hop more than 50% of shares) ends at an external company with no PSC data above it "
                     "(queries/contracts_incomplete_controlling.cypher); owner_kind outside_uk is the headline set; the per-award rows are in data/work/contracts/contracts_incomplete_awards.tsv\n")
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(["supplier_number", "store_name", "awards", "single_supplier_gbp", "latest_award", "latest_notice_url", "external_owner", "owner_kind", "owner_place", "hops", "chain", "bands"])
        for number, items in sorted(per_supplier.items()):
            awards = {(r["source"], r["ocid"], r["award_id"]): r for r, _ in items}
            single = sum(amount_of(r) for r in awards.values() if r["currency"] == "GBP" and amount_of(r) is not None and int(r["suppliers_on_award"]) == 1)
            latest_row, latest_line = max(items, key=lambda item: item[0]["award_date"])
            writer.writerow([number, latest_line[8], len(awards), f"{single:.2f}", latest_row["award_date"][:10], latest_row["notice_url"], *latest_line[9:]])
    return 0


if __name__ == "__main__":
    sys.exit(main())
