import asyncio
import json
import sys
import time
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT = Path(__file__).resolve().parent.parent
SERVER = ROOT / "agent" / "server" / "server.py"
OUTPUT = ROOT / "results" / "agent_ab_mcp_check.txt"
ENVELOPE = ("tool", "cypher_file", "params", "source_record_ids", "result")
CALLS = {
    "graph": [
        ("search_company", {"query": "06296371"}),
        ("search_company", {"query": "Aricom Treasury"}),
        ("ownership_chain", {"number": "17337405"}),
        ("sanctions_rulings", {"number": "06296371"}),
        ("why_blocked", {"number": "17337405", "regime": "ofac"}),
        ("what_if_designate", {"number": "05516670"}),
        ("loops", {"number": "13974467"}),
        ("declared_parents", {"number": "05735916"}),
        ("chain_gaps", {"number": "06296371"}),
    ],
    "flat": [
        ("sanctions_list_search", {"name": "JST GROUP LTD", "regime": "ofac"}),
        ("psc_direct_owners", {"company_number": "17337405"}),
    ],
}


def headline(name, payload):
    result = payload.get("result", {})
    if name == "search_company":
        return f"{len(result['companies'])} companies, first {result['companies'][0]['number']} {result['companies'][0]['name']}"
    if name == "ownership_chain":
        return f"{result['chains_total']} chains, {len(result['effective_owners'])} effective owners"
    if name == "sanctions_rulings":
        return "; ".join(f"{regime} {result[regime]['verdict']}" for regime in ("ofac", "uk", "eu"))
    if name == "why_blocked":
        ofac = result["ofac"]
        return f"ofac {ofac['verdict']} {ofac['lo_pct']}-{ofac['hi_pct']}%, {ofac['paths_total']} path(s) from a listed party"
    if name == "what_if_designate":
        return (f"newly blocked {[row['number'] for row in result['newly_blocked_confirmed']]}, "
                f"designation nodes inside {result['designation_nodes_inside_transaction']}, after rollback {result['designation_nodes_after_rollback']}, "
                f"screening restored {result['screening_after_rollback_equals_before']}")
    if name == "loops":
        return f"in a loop {result['in_a_loop']}, members {[loop['members'] for loop in result['loops']]}"
    if name == "declared_parents":
        return f"parents {[(row['kind'], row['parent_lei']) for row in result['parents']]}"
    if name == "chain_gaps":
        return f"{result['chain_ends_total']} chain ends, {len(result['register_flags'])} register flags"
    if name == "sanctions_list_search":
        return f"{len(result['matches'])} matches, first {result['matches'][0]['record'] if result['matches'] else None}"
    if name == "psc_direct_owners":
        return f"{len(result['direct_owners'])} direct owners"
    return ""


async def check(toolset, lines):
    params = StdioServerParameters(command=sys.executable, args=[str(SERVER), "--toolset", toolset], cwd=str(ROOT))
    started = time.time()
    failures = 0
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            init = await session.initialize()
            lines.append(f"[{toolset}] handshake: server {init.serverInfo.name} {init.serverInfo.version}, protocol {init.protocolVersion}, "
                         f"{time.time() - started:.1f} s from process start")
            listed = await session.list_tools()
            names = [tool.name for tool in listed.tools]
            lines.append(f"[{toolset}] list_tools: {len(names)} tools: {', '.join(names)}")
            called = set()
            for name, args in CALLS[toolset]:
                tick = time.time()
                result = await session.call_tool(name, args)
                text = "".join(getattr(part, "text", "") for part in result.content)
                payload = json.loads(text)
                missing = [key for key in ENVELOPE if key not in payload]
                ok = not result.isError and not missing and payload["source_record_ids"] is not None
                failures += not ok
                called.add(name)
                lines.append(f"[{toolset}] call {name}({json.dumps(args)}): {'ok' if ok else 'FAIL'} in {1000 * (time.time() - tick):.0f} ms, "
                             f"{len(text)} chars; cypher_file {payload.get('cypher_file')}; {len(payload.get('source_record_ids') or [])} source record ids, "
                             f"first {(payload.get('source_record_ids') or [None])[0]}; {headline(name, payload)}")
                if missing:
                    lines.append(f"    missing envelope keys: {missing}")
            uncalled = sorted(set(names) - called)
            failures += len(uncalled)
            lines.append(f"[{toolset}] every listed tool called: {not uncalled}{' (not called: %s)' % uncalled if uncalled else ''}")
    return failures


async def main():
    lines = [f"command: {sys.executable} scripts/agent_ab_mcp_check.py",
             "client: the official mcp Python SDK (mcp.client.stdio + ClientSession) talking to agent/server/server.py over stdio, the way Claude Desktop or Claude Code would",
             "each result is checked for the envelope keys " + ", ".join(ENVELOPE)]
    failures = 0
    for toolset in ("graph", "flat"):
        failures += await check(toolset, lines)
    lines.append(f"failures: {failures}")
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    asyncio.run(main())
