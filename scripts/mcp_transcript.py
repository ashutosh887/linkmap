import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mcp_demo import CHAIN_NUMBER, McpSession, ROOT, SEARCH_TEXT, TWO_LAWS_NUMBER, statement_of, tool_text
from search import fulltext_queries

OUTPUT = ROOT / "results" / "mcp_transcript.txt"
ANSWER_LIMIT = 3000


def call(session, log, tool, arguments):
    log.write(f"tool call: {tool}\narguments: {json.dumps(arguments, indent=2)}\n")
    response = session.call(tool, arguments)
    raw = tool_text(response)
    try:
        parsed = json.loads(raw)
        text = json.dumps({key: parsed[key] for key in ("columns", "rows") if key in parsed}) if "rows" in parsed else raw
    except json.JSONDecodeError:
        parsed, text = None, raw
    shown = text if len(text) <= ANSWER_LIMIT else f"{text[:ANSWER_LIMIT]} ... [{len(text) - ANSWER_LIMIT} more characters]"
    log.write(f"answer (rows and columns only, {len(text)} characters, isError={response['result'].get('isError', False)}):\n{shown}\n\n")
    return parsed.get("rows", []) if isinstance(parsed, dict) else []


def read_query(session, log, query_name, parameters):
    return call(session, log, "read_cypher", {"statement": statement_of(query_name), "parameters": parameters})


def main():
    with OUTPUT.open("w") as log:
        session = McpSession(ROOT / "linkmap.rl", open("/dev/null", "w"))
        try:
            session.start()
            tools = session.request("tools/list")["result"]["tools"]
            log.write("server: relate serve --mcp stdio --database ./linkmap.rl --read-only --safe\n")
            log.write(f"tool count: {len(tools)}\n")
            for tool in tools:
                log.write(f"tool: {tool['name']}: {tool['description']}\n")
            log.write("\n")
            call(session, log, "get_schema", {})
            log.write(f"question 1: Does anyone cross 25% in company {CHAIN_NUMBER} only through a chain of companies, and how?\n")
            read_query(session, log, "threshold_25", {"number": CHAIN_NUMBER})
            read_query(session, log, "ownership_chains", {"number": CHAIN_NUMBER})
            log.write(f"question 2: Is company {TWO_LAWS_NUMBER} blocked under OFAC's 50 percent rule, and owned or controlled under the UK and EU regimes?\n")
            for query_name in ["ofac_50", "uk_owned_or_controlled", "eu_owned_or_controlled"]:
                read_query(session, log, query_name, {"number": TWO_LAWS_NUMBER})
            log.write(f"question 3: Which company is '{SEARCH_TEXT}', and what does its screening memo say?\n")
            rows = []
            for query in fulltext_queries(SEARCH_TEXT):
                rows = read_query(session, log, "search_company", {"q": query})
                if rows:
                    break
            number = rows[0]["number"]
            for query_name in ["effective_ownership", "ofac_50", "uk_owned_or_controlled", "eu_owned_or_controlled", "psc_flags"]:
                read_query(session, log, query_name, {"number": number})
            log.write("question 4: Are there ownership loops longer than three companies, and which is the largest?\n")
            read_query(session, log, "ownership_loops_long", {})
            log.write("write attempt over the read-only server:\n")
            call(session, log, "read_cypher", {"statement": "CREATE (:Probe {x: 1})"})
            log.write("unbounded read under --safe (no LIMIT, no reducing aggregate):\n")
            call(session, log, "read_cypher", {"statement": "MATCH (c:Company) RETURN c.number AS number"})
        finally:
            session.close()
    print(f"wrote {OUTPUT}")


if __name__ == "__main__":
    main()
