import csv
import json
import subprocess
import sys
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from search import fulltext_queries

ROOT = Path(__file__).resolve().parent.parent
RELATE = Path.home() / ".local" / "bin" / "relate"
OUTPUT = ROOT / "results" / "mcp_questions.txt"
VERDICTS = ROOT / "results" / "sanctions_verdicts.tsv"
TWO_LAWS_NUMBER = "01573317"
CHAIN_NUMBER = "00186222"
SEARCH_TEXT = "selvic shipping"


class McpSession:
    def __init__(self, database, log):
        self.log = log
        self.next_id = 1
        self.process = subprocess.Popen(
            [str(RELATE), "serve", "--mcp", "stdio", "--database", str(database), "--read-only", "--safe"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
        )

    def send(self, message):
        self.log.write(f">>> {json.dumps(message)}\n")
        self.process.stdin.write(json.dumps(message) + "\n")
        self.process.stdin.flush()

    def request(self, method, params=None):
        request_id = self.next_id
        self.next_id += 1
        self.send({"jsonrpc": "2.0", "id": request_id, "method": method, "params": params or {}})
        while True:
            line = self.process.stdout.readline()
            if not line:
                raise RuntimeError("server closed the stream")
            self.log.write(f"<<< {line.strip()}\n")
            message = json.loads(line)
            if message.get("id") == request_id:
                return message

    def start(self):
        self.request("initialize", {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": {"name": "linkmap-mcp-demo", "version": "1"},
        })
        self.send({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def call(self, tool, arguments):
        return self.request("tools/call", {"name": tool, "arguments": arguments})

    def close(self):
        self.process.stdin.close()
        try:
            self.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.process.terminate()
            self.process.wait(timeout=10)


def tool_text(response):
    return "".join(part.get("text", "") for part in response["result"]["content"])


SAFE_ROW_LIMIT = 200


def statement_of(query_name):
    return (ROOT / "queries" / f"{query_name}.cypher").read_text().strip() + f"\nLIMIT {SAFE_ROW_LIMIT}"


def ask(session, log, query_name, parameters):
    log.write(f"=== query: queries/{query_name}.cypher, parameters={json.dumps(parameters)}\n")
    response = session.call("read_cypher", {"statement": statement_of(query_name), "parameters": parameters})
    text = tool_text(response)
    log.write(f"=== answer text:\n{text}\n")
    return json.loads(text)["rows"]


def verdict_row(number):
    with VERDICTS.open() as handle:
        return next(row for row in csv.DictReader(handle, delimiter="\t") if row["number"] == number)


def chain_question(session, log):
    log.write(f"\n=== Question 1: Does anyone cross 25% in company {CHAIN_NUMBER} only through a chain of companies, and how?\n")
    ask(session, log, "threshold_25", {"number": CHAIN_NUMBER})
    ask(session, log, "ownership_chains", {"number": CHAIN_NUMBER})


def two_laws_question(session, log):
    log.write(f"\n=== Question 2: Company {TWO_LAWS_NUMBER}: is it blocked under OFAC's 50 percent rule, and is it owned or controlled under the UK regime?\n")
    ofac_rows = ask(session, log, "ofac_50", {"number": TWO_LAWS_NUMBER})
    uk_rows = ask(session, log, "uk_owned_or_controlled", {"number": TWO_LAWS_NUMBER})
    exact = [blocker for row in ofac_rows for blocker in row["blockers"] if blocker["kind"] == "Company" and blocker["exact_id"]]
    row = verdict_row(TWO_LAWS_NUMBER)
    log.write(
        f"=== reading: OFAC rows {len(ofac_rows)}, company blockers matched by exact registration number: "
        f"{[blocker['name'] for blocker in exact]}; UK rows {len(uk_rows)} (no row means no single designated person holds over 50% or controls it)\n"
        f"=== results/sanctions_verdicts.tsv: OFAC {row['ofac_verdict']} {row['ofac_lo_pct']}-{row['ofac_hi_pct']}%, UK {row['uk_verdict']}\n"
    )
    return bool(exact) and len(uk_rows) == 0


def search_question(session, log):
    log.write(f"\n=== Question 3: Which company is '{SEARCH_TEXT}', and what does its screening memo say?\n")
    rows = []
    for query in fulltext_queries(SEARCH_TEXT):
        rows = ask(session, log, "search_company", {"q": query})
        if rows:
            break
    number = rows[0]["number"]
    log.write(f"=== top hit: {number} {rows[0]['name']}; memo statements for that number follow\n")
    for query_name in ["effective_ownership", "ofac_50", "uk_owned_or_controlled", "psc_flags"]:
        ask(session, log, query_name, {"number": number})
    return number


def main():
    database = ROOT / "linkmap.rl"
    with OUTPUT.open("w") as log:
        session = McpSession(database, log)
        try:
            session.start()
            tools = session.request("tools/list")["result"]["tools"]
            log.write(f"\n=== tools: {', '.join(tool['name'] for tool in tools)}\n")
            chain_question(session, log)
            two_laws_question(session, log)
            search_question(session, log)
        finally:
            session.close()
    print(f"wrote {OUTPUT}")


if __name__ == "__main__":
    sys.exit(main())
