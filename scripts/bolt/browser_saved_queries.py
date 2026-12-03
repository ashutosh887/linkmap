import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
QUERIES = ROOT / "queries"
OUT = ROOT / "scripts" / "bolt" / "linkmap_saved_queries.csv"
PICTURES = [s.strip() for s in (ROOT / "scripts" / "bolt" / "browser_queries.cypher").read_text().split(";") if s.strip()]

ENTRIES = [
    ("1. Picture: chain behind 32 Dental Care (07387595)", "Graph view of every ownership chain up to 4 hops.", PICTURES[0]),
    ("2. Picture: OFAC 50% path to Robinbest (02873779)", "Listed party, its SDN entry and the 75-100% stake into the target.", PICTURES[1]),
    ("3. Picture: owner on the UK designation date (01544410)", "CEVA Ground Logistics UK, Jsc Russian Railways and its UK designation.", PICTURES[2]),
    ("4. Picture: ownership loop at John Lewis Partnership (00238937)", "Two companies that each hold 75-100% of the other. Loops are to review, often legitimate.", PICTURES[3]),
    ("5. Picture: the 14-company Clarion and PSPA loop", "The largest ownership loop, found by a strongly connected component; the 2- and 3-loop query cannot reach it.", PICTURES[4]),
    ("6. Set the company: Robinbest (02873779)", "Run first. The saved queries below read $number.", ":param number => '02873779'"),
    ("7. Set the company: 32 Dental Care (07387595)", "Run first. The saved queries below read $number.", ":param number => '07387595'"),
    ("8. Set the company: CEVA Ground Logistics UK (01544410)", "Run first. The saved queries below read $number.", ":param number => '01544410'"),
]
FILES = [
    ("ownership_chains", "Chains to each ultimate owner, with the stake range on every link."),
    ("effective_ownership", "Effective share per ultimate owner: chains multiplied, then summed."),
    ("threshold_25", "Owners at the 25% PSC threshold: confirmed or possible."),
    ("ofac_50", "US OFAC 50 Percent Rule verdict with the blocking paths."),
    ("uk_owned_or_controlled", "UK OFSI owned-or-controlled verdict with its paths."),
    ("owners_on_designation_date", "Who owned the company on the day its UK-designated party was listed."),
    ("post_designation_transfers", "Stakes that ceased after the owner's designation."),
    ("control_paths", "Control without ownership: board and voting rights."),
    ("psc_flags", "PSC statements, super-secure records and exemptions."),
    ("witness", "How many of the store's ownership links the answer rests on."),
    ("ownership_rings", "Every ownership loop of 2 and 3 companies, with the stake bands and any listing."),
    ("ownership_loops_long", "Ownership loops of 4 to 14 companies."),
]


def main():
    rows = [["name", "description", "query", "id", "parentId", "isFolder", "isProtected"],
            ["LinkMap", "Saved queries for linkmap.rl served by relate serve --bolt", "", "1", "", "true", "false"]]
    entries = ENTRIES + [(f"{index}. {name}", text, (QUERIES / f"{name}.cypher").read_text().strip())
                         for index, (name, text) in enumerate(FILES, start=len(ENTRIES) + 1)]
    for offset, (name, description, query) in enumerate(entries, start=2):
        rows.append([name, description, query, str(offset), "1", "false", "false"])
    with OUT.open("w", newline="") as handle:
        csv.writer(handle, lineterminator="\r\n").writerows(rows)
    print(f"{OUT.relative_to(ROOT)}: {len(entries)} saved queries")


if __name__ == "__main__":
    main()
