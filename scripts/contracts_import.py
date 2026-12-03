import argparse
import csv
import hashlib
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import relate

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data" / "work" / "contracts"
RESULTS = ROOT / "results"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
IMPORT = ROOT / "scripts" / "contracts_import.cypher"
MEMO = ROOT / "scripts" / "contracts" / "contracts_for_company.cypher"
DOWNSTREAM = ROOT / "scripts" / "contracts" / "contracts_awards_downstream.cypher"
BATCH = 5000
COUNT = ("MATCH (a:Award) WITH count(a) AS awards OPTIONAL MATCH (b:Buyer) WITH awards, count(b) AS buyers "
         "OPTIONAL MATCH ()-[x:AWARDED]->() WITH awards, buyers, count(x) AS awarded "
         "OPTIONAL MATCH ()-[t:AWARDED_TO]->() RETURN awards, buyers, awarded, count(t) AS awarded_to")


def amount(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def notice_path(url):
    return url.split(".gov.uk/", 1)[-1]


def parameters(rows, in_store, since, with_title, with_names):
    buyers, awards = {}, {}
    for row in rows:
        if row["number"] not in in_store or row["award_date"][:10] < since:
            continue
        key = (row["source"], row["ocid"], row["award_id"])
        buyer_key = buyers.setdefault((row["source"], row["buyer_id"] or row["buyer"]), {"key": len(buyers), "name": row["buyer"]})["key"]
        award = awards.setdefault(key, {"buyer": buyer_key, "source": row["source"], "notice": notice_path(row["notice_url"]),
                                        "title": row["title"] if with_title else None, "award_date": row["award_date"][:10],
                                        "amount": amount(row["amount"]), "currency": row["currency"],
                                        "suppliers_on_award": int(row["suppliers_on_award"]), "suppliers": {}})
        award["suppliers"].setdefault(row["number"], row["supplier_name"] if with_names else None)
    award_rows = [dict(a, suppliers=[{"number": n, "name": name} for n, name in sorted(a["suppliers"].items())]) for a in awards.values()]
    return {"buyers": list(buyers.values()), "awards": award_rows, "links": sum(len(a["suppliers"]) for a in award_rows)}


def statements():
    return [s.strip() for s in IMPORT.read_text().split(";\n") if s.strip()]


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--rows", type=Path, default=WORK / "award_suppliers.csv")
    parser.add_argument("--target", type=Path, default=WORK / "linkmap_contracts.rl")
    parser.add_argument("--sample", default="")
    parser.add_argument("--since", default="")
    parser.add_argument("--without-title", action="store_true")
    parser.add_argument("--without-names", action="store_true")
    parser.add_argument("--results", type=Path, default=RESULTS / "contracts_import.txt")
    args = parser.parse_args()
    if args.target.resolve() in {(ROOT / name).resolve() for name in ("linkmap.rl", "linkmap-global.rl", "linkmap-lv.rl")}:
        sys.exit("refusing to write to a committed store")
    started = time.time()
    WORK.mkdir(parents=True, exist_ok=True)
    loaded = args.target.with_name(args.target.stem + "_loaded.rl")
    for stale in (args.target, loaded):
        stale.unlink(missing_ok=True)
    shutil.copyfile(args.source, loaded)
    with args.rows.open() as handle:
        rows = list(csv.DictReader(handle))
    connection = relate.connect(str(loaded))
    cursor = connection.cursor()
    numbers = sorted({r["number"] for r in rows if r["number"]})
    in_store = set()
    for start in range(0, len(numbers), BATCH):
        cursor.execute("UNWIND $numbers AS n MATCH (c:Company {number: n}) RETURN c.number AS number", {"numbers": numbers[start:start + BATCH]})
        in_store |= {row["number"] for row in cursor.fetchall()}
    params = parameters(rows, in_store, args.since, not args.without_title, not args.without_names)
    for statement in statements():
        name = next((key for key in ("buyers", "awards") if f"${key}" in statement), None)
        if name is None:
            cursor.execute(statement)
        else:
            for start in range(0, len(params[name]), BATCH):
                cursor.execute(statement, {name: params[name][start:start + BATCH]})
        connection.commit()
    cursor.execute(COUNT)
    stored = cursor.fetchall()[0]
    sample = args.sample or (params["awards"][0]["suppliers"][0]["number"] if params["awards"] else "")
    cursor.execute(MEMO.read_text(), {"number": sample})
    memo_rows = cursor.fetchall()
    connection.close()
    subprocess.run([RELATE, "clone", str(loaded), str(args.target)], check=True, capture_output=True)
    loaded.unlink()
    connection = relate.connect(str(args.target), read_only=True)
    cursor = connection.cursor()
    timings = []
    for _ in range(5):
        tick = time.perf_counter()
        cursor.execute(MEMO.read_text(), {"number": sample})
        cursor.fetchall()
        timings.append((time.perf_counter() - tick) * 1000)
    cursor.execute(DOWNSTREAM.read_text(), {"number": sample})
    downstream = cursor.fetchall()
    connection.close()
    before, after = args.source.stat().st_size, args.target.stat().st_size
    lines = [f"command: /tmp/lmvenv/bin/python scripts/contracts_import.py --source {args.source.name} --target {args.target.resolve().relative_to(ROOT)}"
             + (f" --since {args.since}" if args.since else "") + (" --without-title" if args.without_title else "") + (" --without-names" if args.without_names else "") + f" --sample {sample}",
             "statements: scripts/contracts_import.cypher, run in order with batched $buyers, $awards and $links parameters, then relate clone to compact",
             "scope: awards with at least one supplier that is a Company in the store; suppliers outside the store have no ownership data to screen"
             + (f"; awards dated {args.since} or later" if args.since else "") + ("; award titles left out" if args.without_title else "") + ("; supplier names as written on the notice left out" if args.without_names else ""),
             f"parameters: buyers {len(params['buyers'])}, awards {len(params['awards'])}, award-to-company links {params['links']}",
             f"stored: Award {stored['awards']}, Buyer {stored['buyers']}, AWARDED {stored['awarded']}, AWARDED_TO {stored['awarded_to']}",
             f"size before ({args.source.name}): {before:,} bytes; after clone: {after:,} bytes; increase {after - before:,} bytes ({100 * (after - before) / before:.1f}%)",
             f"target sha256: {sha256(args.target)}",
             f"queries/contracts_for_company.cypher for {sample}: {len(memo_rows)} rows; first: {dict(memo_rows[0]) if memo_rows else '-'}",
             f"queries/contracts_for_company.cypher timing over 5 runs (ms): median {sorted(timings)[2]:.1f}, all {', '.join(f'{t:.1f}' for t in timings)}",
             f"queries/contracts_awards_downstream.cypher for {sample}: {len(downstream)} rows; first: {dict(downstream[0]) if downstream else '-'}",
             f"seconds: {time.time() - started:.0f}"]
    args.results.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
