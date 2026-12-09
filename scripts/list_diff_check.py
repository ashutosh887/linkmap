import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "results" / "list_diff_check.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
LISTING = ("exact_id: false, candidates: 1, alias_only: false, match_strength: 'dob_match', name_lead: false, "
           "country_conflict: false, method: 'name-only', normalised_name: 'OLGA OLDLISTED'")
STORE = f"""
CREATE (:Person {{id: 'P1', key: 'ivan testov|1970|3', name: 'Mr Ivan Testov', birth_year: 1970, birth_month: 3}});
CREATE (:Person {{id: 'P2', key: 'olga oldlisted|1960|1', name: 'Olga Oldlisted', birth_year: 1960, birth_month: 1}});
CREATE (:Person {{id: 'P3', key: 'common namesake|1980|5', name: 'Common Namesake', birth_year: 1980, birth_month: 5}});
UNWIND [['00000001', 'ALPHA TRADING LIMITED'], ['00000002', 'BRAVO HOLDINGS LIMITED'], ['00000003', 'CHARLIE SUB LIMITED'],
        ['00000004', 'DELTA LIMITED'], ['00000005', 'ECHO PARENT LIMITED'], ['00000006', 'GOLF SUB LIMITED'],
        ['00000007', 'HOTEL NAME TEST LIMITED'], ['00000008', 'INDIA SUB LIMITED'], ['00000009', 'JULIET LIMITED']] AS c
CREATE (:Company {{id: 'C' + c[0], number: c[0], name: c[1], external: false}});
UNWIND [['P1', '00000001', 50, 75], ['P2', '00000004', 75, 100], ['P3', '00000009', 75, 100]] AS e
MATCH (p:Person {{id: e[0]}}), (c:Company {{number: e[1]}}) CREATE (p)-[:OWNS {{shares_lo: e[2], shares_hi: e[3], notified_on: '2020-01-01'}}]->(c);
UNWIND [['00000002', '00000003'], ['00000005', '00000006'], ['00000007', '00000008']] AS e
MATCH (a:Company {{number: e[0]}}), (b:Company {{number: e[1]}}) CREATE (a)-[:OWNS {{shares_lo: 75, shares_hi: 100, notified_on: '2020-01-01'}}]->(b);
CREATE (:Sanctioned {{id: 'S900', sdn_id: '900', name: 'OLDLISTED, Olga', type: 'individual', programs: 'TEST', dob_ranges: '23520:23520:1'}});
CREATE (:Sanctioned {{id: 'S950', sdn_id: '950', name: 'UNMATCHED ENTITY CO', type: 'entity', programs: 'TEST'}});
CREATE (:UKDesignated {{id: 'UUKOLD001', uk_id: 'UKOLD001', name: 'Someone Else', type: 'individual'}});
MATCH (p:Person {{id: 'P2'}}), (s:Sanctioned {{sdn_id: '900'}}) CREATE (p)-[:LISTED_AS {{{LISTING}}}]->(s);
CREATE INDEX Person_key IF NOT EXISTS FOR (n:Person) ON (n.key);
CREATE INDEX Company_number IF NOT EXISTS FOR (n:Company) ON (n.number);
CREATE FULLTEXT INDEX company_name IF NOT EXISTS FOR (c:Company) ON EACH [c.name] OPTIONS {{indexConfig: {{`fulltext.analyzer`: 'standard-folding'}}}};
"""
EMPTY = ",-0- " * 6
SDN_OLD = [
    f'900,"OLDLISTED, Olga",individual,"TEST",-0- {EMPTY},"DOB 01 Jan 1960."',
    f'950,"UNMATCHED ENTITY CO",-0- ,"TEST",-0- {EMPTY},-0- ',
]
SDN_NEW = [
    SDN_OLD[1],
    f'901,"TESTOV, Ivan",individual,"TEST",-0- {EMPTY},"DOB 15 Mar 1970."',
    f'902,"BRAVO HOLDINGS LTD.",-0- ,"TEST",-0- {EMPTY},"Company Number 00000002 (United Kingdom)."',
    f'903,"HOTEL NAME TEST LTD",-0- ,"TEST",-0- {EMPTY},-0- ',
    f'904,"NAMESAKE, Common",individual,"TEST",-0- {EMPTY},"DOB 02 May 1980."',
    f'905,"NAMESAKE, Common",individual,"TEST",-0- {EMPTY},"DOB 20 May 1980."',
    f'906,"NOBODY, Matches",individual,"TEST",-0- {EMPTY},"DOB 01 Jan 1950."',
]
UK_OLD_ENTRY = """  <Designation>
    <UniqueID>UKOLD001</UniqueID>
    <Names><Name><Name1>Someone</Name1><Name6>Else</Name6><NameType>Primary Name</NameType></Name></Names>
    <RegimeName>Test</RegimeName>
    <IndividualEntityShip>Individual</IndividualEntityShip>
    <IndividualDetails><Individual><DOBs><DOB>01/01/1940</DOB></DOBs></Individual></IndividualDetails>
  </Designation>
"""
UK_NEW_ENTRY = """  <Designation>
    <UniqueID>UKNEW001</UniqueID>
    <Names><Name><Name6>Echo Parent Limited</Name6><NameType>Primary name</NameType></Name></Names>
    <RegimeName>Test</RegimeName>
    <IndividualEntityShip>Entity</IndividualEntityShip>
    <Addresses><Address><AddressCountry>United Kingdom</AddressCountry></Address></Addresses>
    <EntityDetails><BusinessRegistrationNumbers><BusinessRegistrationNumber>00000005</BusinessRegistrationNumber></BusinessRegistrationNumbers></EntityDetails>
  </Designation>
"""
EXPECTED = {
    "OFAC newly blocked": ["00000001", "00000003", "00000008"],
    "OFAC newly unblocked": ["00000004"],
    "UK newly blocked": ["00000006"],
    "UK newly unblocked": [],
}


def uk_xml(day, entries):
    return f'<?xml version="1.0" encoding="utf-8"?>\n<Designations>\n  <DateGenerated>{day}</DateGenerated>\n{"".join(entries)}</Designations>\n'


def write_lists(directory, sdn, uk):
    directory.mkdir(parents=True)
    (directory / "ofac_sdn").write_text("\n".join(sdn) + "\n")
    (directory / "ofac_alt").write_text("")
    (directory / "uk").write_text(uk)


def section_numbers(text, regime, which):
    lines = text.splitlines()
    heading = next((i for i, line in enumerate(lines) if line.startswith(regime)), None)
    if heading is None:
        return None
    found = []
    for i in range(heading, len(lines)):
        if lines[i].startswith(f"  newly {which}: "):
            for line in lines[i + 1:]:
                match = re.match(r"    (\d{8}) ", line)
                if not match:
                    break
                found.append(match.group(1))
            return found
    return None


def main():
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        store = work / "fixture.rl"
        built = subprocess.run([RELATE, "query", "--database", str(store), "--mode", "envelope", "--max-rows", "0"],
                               input=STORE, capture_output=True, text=True)
        if built.returncode != 0:
            sys.exit(f"fixture build failed: {built.stderr.strip()[-400:]}")
        write_lists(work / "store_lists", SDN_OLD, uk_xml("01/12/2026", [UK_OLD_ENTRY]))
        write_lists(work / "today", SDN_NEW, uk_xml("09/12/2026", [UK_OLD_ENTRY, UK_NEW_ENTRY]))
        output = work / "list_diff.txt"
        result = subprocess.run([sys.executable, str(ROOT / "scripts" / "list_diff.py"), "--database", str(store),
                                 "--store-lists", str(work / "store_lists"), "--today-dir", str(work / "today"), "--output", str(output)],
                                capture_output=True, text=True)
        text = output.read_text() if output.exists() else ""
    if result.returncode != 0:
        print(result.stderr[-2000:])
    got = {
        "OFAC newly blocked": section_numbers(text, "OFAC SDN", "blocked"),
        "OFAC newly unblocked": section_numbers(text, "OFAC SDN", "unblocked"),
        "UK newly blocked": section_numbers(text, "UK Sanctions List", "blocked"),
        "UK newly unblocked": section_numbers(text, "UK Sanctions List", "unblocked"),
    }
    lines = ["list diff fixture: a made-up store and two made-up days of OFAC SDN and UK lists (scripts/list_diff_check.py)",
             "older lists: SDN 900 (a person matched by name and birth month, owns 75-100% of 00000004), SDN 950 (matches nothing); UK UKOLD001",
             "newer lists: 900 removed; 901 a person by name and birth month (owns 50-75% of 00000001); 902 a company by UK number "
             "(00000002, owns 00000003); 903 a company by unique name (owns 00000008); 904 and 905 share one name and birth month "
             "(2 candidates, not strong; the person owns 00000009); 906 matches nobody; UK UKNEW001 a company by number (00000005, owns 00000006)"]
    failures = 0
    for key, want in EXPECTED.items():
        ok = got[key] == want
        failures += not ok
        lines.append(f"{key}: expected {want}, got {got[key]}: {'match' if ok else 'MISMATCH'}")
    lines.append(f"mismatches: {failures}")
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    if text:
        print("\n--- list_diff output on the fixture ---\n" + text)
    sys.exit(1 if failures or result.returncode else 0)


if __name__ == "__main__":
    main()
