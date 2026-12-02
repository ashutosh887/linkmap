import random
import shutil
import tempfile
from datetime import date
from pathlib import Path

import relate

import handcheck_live_check as live
from what_if import DATABASE, what_if

ROOT = Path(__file__).resolve().parent.parent
REPORT = ROOT / "results" / "what_if_handcheck.txt"
PARTIES = ["07343707", "10837649", "10831084"]
SAMPLE = 3
SEED = 887
REQUEST_LIMIT = 30
CHAINS = ("MATCH (b:Company {number: $party}) "
          "MATCH path = (b)-[:OWNS*1..6]->(t:Company {number: $target}) "
          "WHERE all(r IN relationships(path) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL) "
          "RETURN [n IN nodes(path) | coalesce(n.number, '')] AS numbers, [n IN nodes(path) | n.name] AS names, "
          "[r IN relationships(path) | r.shares_lo] AS los, [r IN relationships(path) | r.shares_hi] AS his")


def chains_of(connection, party, target):
    return list(connection.execute(CHAINS, {"party": party, "target": target}))


def main():
    rng = random.Random(SEED)
    requests = 0
    body, holding, indirect_holding = [], 0, 0
    checked = 0
    work = Path(tempfile.mkdtemp()) / "copy.rl"
    shutil.copy(DATABASE, work)
    connection = relate.connect(str(work))
    try:
        for party in PARTIES:
            result = what_if(DATABASE, party, False)
            confirmed = sorted(row["number"] for row in result["newly"] if row["confirmed"])
            names = {row["number"]: row["name"] for row in result["newly"]}
            body.append(f"party {party} {result['party']['name']}: {len(confirmed)} companies newly blocked at a confirmed 50% or more in the what-if")
            for target in rng.sample(confirmed, SAMPLE):
                checked += 1
                chains = chains_of(connection, party, target)
                body.append(f"  reached {target} {names[target]}: {len(chains)} chain(s) in the store")
                standing_all = True
                for chain in chains:
                    numbers = chain["numbers"]
                    body.append("    chain: " + " > ".join(f"{name} ({number or 'person'})" for name, number in zip(chain["names"], numbers)))
                    for index in range(len(numbers) - 1):
                        owned = numbers[index + 1]
                        if requests >= REQUEST_LIMIT and not (live.CACHE / f"{owned}.html").exists():
                            body.append(f"    link {numbers[index]} -> {owned}: not fetched, request limit {REQUEST_LIMIT} reached")
                            standing_all = False
                            continue
                        page, fresh = live.fetch(owned)
                        requests += fresh
                        pscs = live.parse_pscs(page) if not page.startswith("HTTP ") else []
                        standing, detail, candidates = live.judge_link(numbers[index], chain["names"][index], chain["los"][index], chain["his"][index], "", pscs)
                        body.append(f"    link {numbers[index]} -> {owned}: snapshot {chain['los'][index]}-{chain['his'][index]}%: {'STANDING' if standing else 'NOT STANDING'}: {detail}")
                        standing_all &= standing
                body.append(f"    overall: {'STANDING' if standing_all else 'NOT STANDING'}")
                holding += standing_all
                indirect_holding += standing_all and any(len(chain["numbers"]) > 2 for chain in chains)
    finally:
        connection.close()
        shutil.rmtree(work.parent, ignore_errors=True)
    header = [f"{holding} of {checked} sampled reached companies still show the designated party at its snapshot band on every link of every chain",
              f"of those, reached through an intermediate company: {indirect_holding}",
              f"check date: {date.today().isoformat()}",
              f"sample: {SAMPLE} confirmed reached companies for each of 3 top-ranked parties, seed {SEED}",
              "STANDING = the PSC entry is Active on the live persons-with-significant-control page and its share band equals the store's band",
              f"live requests: {requests} fresh GETs (limit {REQUEST_LIMIT}), 1 per second, cached in data/work/live_psc/",
              "scope: ownership links and PSC status; /filing pages were not fetched; the what-if designation is hypothetical, no real party is accused",
              ""]
    REPORT.write_text("\n".join(header + body) + "\n")
    print("\n".join(header[:6]))


if __name__ == "__main__":
    main()
