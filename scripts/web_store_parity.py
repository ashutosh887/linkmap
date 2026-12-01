import csv
import json
import random
from multiprocessing import Pool
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from memo import build_memo, RELATE

ROOT = Path(__file__).resolve().parent.parent
FULL = ROOT / "linkmap.rl"
WEB = ROOT / "web" / "public" / "linkmap-web.rl"
OUT = ROOT / "results" / "web_store_parity.txt"
SAMPLE = 100
WORKERS = 8
SEED = 887


def company_numbers():
    result = subprocess.run(
        [str(RELATE), "--database", str(WEB), "--read-only", "--csv", "--noheader",
         "MATCH (c:Company)<-[:OWNS]-() RETURN DISTINCT c.number ORDER BY c.number"],
        check=True, capture_output=True, text=True)
    return [line.strip('"') for line in result.stdout.split() if line]


VERDICTS = ROOT / "results" / "sanctions_verdicts.tsv"


def screening_signature(memo):
    controls = [{key: value for key, value in row.items() if key != "rel_id"} for row in memo["control_paths"]]
    return json.dumps([memo["sanctions"]["ofac"], memo["sanctions"]["uk"], memo["psc_flags"], controls], sort_keys=True)


def signature(memo):
    owners = sorted((o["owner_id"], o["effective_lo_pct"], o["effective_hi_pct"], o["verdict_25"], len(o["chains"]), o["witness_k"])
                    for o in memo["owners"])
    return owners, screening_signature(memo)


def screened_numbers():
    with open(VERDICTS, newline="") as handle:
        wanted = [row["number"] for row in csv.DictReader(handle, delimiter="\t")]
    present = set(company_all_numbers())
    return [number for number in wanted if number in present]


def company_all_numbers():
    result = subprocess.run(
        [str(RELATE), "--database", str(WEB), "--read-only", "--csv", "--noheader", "MATCH (c:Company) RETURN c.number"],
        check=True, capture_output=True, text=True)
    return [line.strip('"') for line in result.stdout.split() if line]


def same(number):
    return signature(build_memo(FULL, number, 4)) == signature(build_memo(WEB, number, 4))


def main():
    numbers = company_numbers()
    chosen = random.Random(SEED).sample(numbers, SAMPLE)
    with Pool(WORKERS) as pool:
        matches = sum(pool.map(same, chosen))
    screened = screened_numbers()
    with Pool(WORKERS) as pool:
        screened_matches = sum(pool.map(same, screened))
    with open(VERDICTS, newline="") as handle:
        verdict_total = sum(1 for _ in csv.DictReader(handle, delimiter="\t"))
    lines = [f"web store companies with owners: {len(numbers)}", f"sampled (seed {SEED}): {SAMPLE}",
             "memo signature: owner, lo, hi, 25% verdict, chains, witness k, OFAC view, UK view, register flags, control paths (internal relationship ids excluded)",
             f"memos identical between linkmap.rl and linkmap-web.rl, random sample: {matches}/{SAMPLE}",
             f"companies with an OFAC or UK verdict in the full store (results/sanctions_verdicts.tsv): {verdict_total}",
             f"of those, present in the web store: {len(screened)}",
             f"memos identical between linkmap.rl and linkmap-web.rl, screened companies: {screened_matches}/{len(screened)}"]
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
