import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERDICTS = ROOT / "results" / "sanctions_verdicts.tsv"
REGIMES = ROOT / "results" / "four_regime_verdicts.tsv"
REGISTER = ROOT / "results" / "register_status.txt"
OUTPUT = ROOT / "results" / "direct_owner_screen.txt"
STATUS = ROOT / "data" / "work" / "company_names.csv"
LISTED = ("ofac_directly_listed", "uk_directly_listed", "eu_directly_listed", "un_directly_listed")


def rows(path):
    with path.open(newline="") as handle:
        return {row["number"]: row for row in csv.DictReader(handle, delimiter="\t")}


def off_register():
    statuses = {}
    for line in REGISTER.read_text().splitlines():
        parts = [part.strip() for part in line.split("|")]
        if len(parts) == 4 and parts[0] and parts[0] != "number":
            statuses[parts[0]] = parts[2]
    return statuses


def middle_links(path):
    return [name.strip() for name in path.split(">")[1:-1]]


def hops(path):
    return path.count(">")


def main():
    verdicts = rows(VERDICTS)
    regimes = rows(REGIMES)
    dissolved = off_register()
    numbers = {row["name"].upper(): number for number, row in regimes.items()}
    middle_status = lambda link: dissolved.get(numbers.get(link.upper(), ""), "on the register")
    blocked = [row for row in verdicts.values() if row["ofac_verdict"] == "blocked"]
    unlisted = [row for row in blocked if not any(regimes[row["number"]][field] == "true" for field in LISTED)]
    direct, chained = [], []
    for row in unlisted:
        paths = [path.strip() for path in row["ofac_paths"].split("|") if path.strip()]
        (direct if any(hops(path) == 1 for path in paths) else chained).append((row, paths))
    lines = [
        "question: of the companies blocked under the OFAC 50% rule that no OFAC, UK, EU or UN list names, how many would a screen of the company's direct owners against the lists also catch, and how many need the ownership chain",
        "direct-owner screen: look the company up on the register, take its direct owners, and search each owner's name on the lists; it catches a company when a listed party is one of its direct owners",
        "chain: every blocking path in results/sanctions_verdicts.tsv (ofac_paths) has an unlisted company between the listed party and the blocked company",
        f"sources: {VERDICTS.relative_to(ROOT)}, {REGIMES.relative_to(ROOT)}, {REGISTER.relative_to(ROOT)}",
        "",
        f"OFAC blocked: {len(blocked)}",
        f"OFAC blocked, on no list: {len(unlisted)}",
        f"on no list, a listed party among its direct owners (a direct-owner screen catches it): {len(direct)}",
        f"on no list, found only through a chain of companies: {len(chained)}",
        f"on no list, found only through a chain, still on the register: {sum(1 for row, _ in chained if row['number'] not in dissolved)}",
        f"on no list, found only through a chain whose middle company is off the register (dissolved or converted): {sum(1 for _, paths in chained if any(middle_status(link) != 'on the register' for path in paths for link in middle_links(path)))}",
        "",
        "found only through a chain:",
    ]
    for row, paths in sorted(chained, key=lambda item: item[0]["number"]):
        status = "dissolved" if row["number"] in dissolved else "on the register"
        middles = sorted({link for path in paths for link in middle_links(path)})
        notes = "; ".join(f"{link} ({numbers.get(link.upper(), 'no number')}): {middle_status(link)}" for link in middles)
        lines.append(f"{row['number']} | {row['name']} | {status} | OFAC {row['ofac_lo_pct']}-{row['ofac_hi_pct']}% | {paths[0]} | middle company {notes}")
    with STATUS.open(newline="") as handle:
        status_of = {row["number"]: row["status"] for row in csv.DictReader(handle)}
    registered = [row for row in blocked if row["number"] in status_of]
    counts = {}
    for row in registered:
        counts[status_of[row["number"]]] = counts.get(status_of[row["number"]], 0) + 1
    lines += [
        "",
        f"OFAC blocked and on the register, by company status in the register file of 2026-12-01 ({STATUS.relative_to(ROOT)}, from BasicCompanyDataAsOneFile by scripts/extract_company_names.py): {len(registered)}",
    ]
    lines += [f"  {status}: {count}" for status, count in sorted(counts.items(), key=lambda item: -item[1])]
    lines.append("on the register and on no list:")
    lines += [f"  {row['number']} | {row['name']} | {status_of[row['number']]}" for row in sorted(unlisted, key=lambda item: item["number"]) if row["number"] in status_of]
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
