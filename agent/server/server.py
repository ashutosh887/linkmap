import argparse
import sys
from pathlib import Path
from typing import Literal, Optional

sys.path.insert(0, str(Path(__file__).resolve().parent))

from mcp.server.fastmcp import FastMCP

import linkmap_tools as lt

INSTRUCTIONS_GRAPH = (
    "LinkMap: UK company ownership (Companies House PSC register, 2026-12-01 snapshot, 1,011,235 companies) joined to the OFAC SDN, UK and EU "
    "sanctions lists and GLEIF parents, in the embedded Relate graph linkmap.rl. Every tool runs a fixed Cypher file from the repo with parameters; "
    "no tool accepts Cypher. Every result carries cypher_file, params and source_record_ids (psc:<owned><-<owner>@<notified_on> for register rows, "
    "ofac:/uk:/eu: for list entries, gleif: for LEIs). Cite those ids. Screening leads, not legal advice."
)
INSTRUCTIONS_FLAT = (
    "Flat lookup tools over the same raw sources without a graph: a name search over the OFAC SDN, UK and EU sanctions lists, and the raw "
    "Companies House PSC rows filed for one company (its direct owners only). Every result carries source_record_ids. Screening leads, not legal advice."
)


def graph_server(database):
    tools = lt.GraphTools(database)
    server = FastMCP("linkmap", instructions=INSTRUCTIONS_GRAPH)

    @server.tool()
    def search_company(query: str) -> str:
        """Find a UK company by Companies House number (e.g. 06296371 or SC041753) or by name (full-text). Returns number, name, status."""
        return lt.dumps(tools.search_company(query))

    @server.tool()
    def ownership_chain(number: str) -> str:
        """Ownership chains of a UK company up to its ultimate owners (1 to 4 share hops), each owner's effective stake band, and control held without shares."""
        return lt.dumps(tools.ownership_chain(number))

    @server.tool()
    def sanctions_rulings(number: str) -> str:
        """Verdicts for one UK company under three rules: OFAC 50 Percent Rule (aggregate of blocked parties, FAQ 401), UK OFSI 4.1 (one designated person over 50% or control) and EU Best Practices (aggregate 50% or more, or control). Gives each verdict, the aggregate band (lo from the lower share bounds, hi from the upper bounds), the blockers with their chains, and the counted witness (k of n edges)."""
        return lt.dumps(tools.sanctions_rulings(number))

    @server.tool()
    def why_blocked(number: str, regime: Literal["ofac", "uk", "eu", "all"] = "ofac") -> str:
        """The cited path behind a verdict: every ownership path from a listed party down to the company, with the register row id of each hop and the list entry id at the top, plus the Cypher file and parameters to rerun it."""
        return lt.dumps(tools.why_blocked(number, regime))

    @server.tool()
    def what_if_designate(number: Optional[str] = None, person_key: Optional[str] = None) -> str:
        """What happens under the OFAC 50 Percent Rule if one more company (by number) or person (by register key, name|year|month) were put on the SDN list: the companies that become blocked or possibly blocked. Runs in a transaction that is always rolled back."""
        return lt.dumps(tools.what_if_designate(number, person_key))

    @server.tool()
    def loops(number: str) -> str:
        """Circular ownership through a UK company: loops of 2 or 3 companies, and longer loops of 4 to 14, with the share band of each link."""
        return lt.dumps(tools.loops(number))

    @server.tool()
    def declared_parents(number: str) -> str:
        """Direct and ultimate accounting parents that GLEIF declares for a UK company (by its LEI), and whether each parent also appears on the PSC chain."""
        return lt.dumps(tools.declared_parents(number))

    @server.tool()
    def chain_gaps(number: str) -> str:
        """Where each ownership chain of a UK company stops: owners with no UK register entry (foreign or unregistered), chains that run past 6 hops, and the company's register flags (PSC statements, exemptions)."""
        return lt.dumps(tools.chain_gaps(number))

    return server


def flat_server(work):
    tools = lt.FlatTools(work)
    server = FastMCP("linkmap-flat", instructions=INSTRUCTIONS_FLAT)

    @server.tool()
    def sanctions_list_search(name: str, regime: Literal["ofac", "uk", "eu", "all"] = "all") -> str:
        """Search the OFAC SDN, UK and EU sanctions lists by name (normalised, aliases included) or by a UK company number some entries carry."""
        return lt.dumps(tools.sanctions_list_search(name, regime))

    @server.tool()
    def psc_direct_owners(company_number: str) -> str:
        """The raw Companies House persons-with-significant-control rows filed for one UK company: its direct owners with share and voting bands, director-appointment rights and registration numbers."""
        return lt.dumps(tools.psc_direct_owners(company_number))

    return server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--toolset", choices=["graph", "flat"], default="graph")
    parser.add_argument("--database", type=Path, default=lt.DATABASE)
    parser.add_argument("--work", type=Path, default=lt.WORK)
    args = parser.parse_args()
    server = graph_server(args.database) if args.toolset == "graph" else flat_server(args.work)
    server.run("stdio")


if __name__ == "__main__":
    main()
