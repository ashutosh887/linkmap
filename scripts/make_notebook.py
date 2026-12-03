from pathlib import Path

import nbformat
from nbformat.v4 import new_code_cell, new_markdown_cell, new_notebook

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "notebooks" / "linkmap_tour.ipynb"

CELLS = [
    new_markdown_cell("""# LinkMap in a notebook

This notebook opens `linkmap.rl` with Relate's Python package (`relate-db`), runs the same Cypher the screening memo runs, draws the ownership paths with `neo4j-viz`, finds ownership loops with a graph algorithm, and designates a party inside a transaction that it rolls back.

Setup, from the repo root:

```
pip install -r notebooks/requirements.txt
jupyter lab notebooks/linkmap_tour.ipynb
```

The store opens read-only. The what-if section writes only to a temporary copy. Loading the store takes about 5 seconds and 2 to 3 GB of memory."""),
    new_code_cell("""import collections
import shutil
import sys
import tempfile
from pathlib import Path

import networkx as nx
import relate
from neo4j_viz import Node, Relationship, VisualizationGraph

ROOT = Path.cwd() if (Path.cwd() / "linkmap.rl").exists() else Path.cwd().parent
sys.path.insert(0, str(ROOT / "scripts"))
QUERIES = ROOT / "queries"
db = relate.connect(str(ROOT / "linkmap.rl"), read_only=True)
db.execute("MATCH (n) RETURN labels(n)[0] AS label, count(*) AS nodes ORDER BY nodes DESC").to_df()"""),
    new_markdown_cell("""## 1. The OFAC 50% rule on Robinbest Limited (02873779)

`queries/ofac_50.cypher` walks up to 6 `OWNS` hops from every strongly listed party to the company, multiplies the stake bands along each path and sums them per blocker. The company number is a parameter, never pasted into the statement."""),
    new_code_cell("""ofac = db.execute((QUERIES / "ofac_50.cypher").read_text(), {"number": "02873779"}).single()
{key: ofac[key] for key in ["number", "name", "lo_pct", "hi_pct", "confirmed", "directly_listed"]}, ofac["blockers"]"""),
    new_markdown_cell("""## 2. Draw the paths with neo4j-viz

One helper turns any path query into a `neo4j-viz` graph. Sanctions entries are red, companies blue, people grey, and the company being screened is larger. Each relationship caption is its stake band."""),
    new_code_cell("""COLOURS = {"Sanctioned": "#c42b1c", "UKDesignated": "#c42b1c", "Company": "#3a5bd6", "Person": "#8a8f98"}
PATHS = \"\"\"
MATCH p = {pattern}
UNWIND relationships(p) AS r
WITH DISTINCT r, startNode(r) AS a, endNode(r) AS b
RETURN elementId(a) AS a_id, labels(a)[0] AS a_label, coalesce(a.name, a.number) AS a_name, a.number AS a_number,
       elementId(b) AS b_id, labels(b)[0] AS b_label, coalesce(b.name, b.number) AS b_name, b.number AS b_number,
       type(r) AS type, r.shares_lo AS lo, r.shares_hi AS hi
LIMIT 2000
\"\"\"


def draw(pattern, params=None, focus=None):
    rows = db.execute(PATHS.replace("{pattern}", pattern), params or {}).fetchall()
    nodes, relationships = {}, []
    for row in rows:
        for side in ("a", "b"):
            label = row[f"{side}_label"]
            nodes[row[f"{side}_id"]] = Node(
                id=row[f"{side}_id"], caption=row[f"{side}_number"] or " ".join(str(row[f"{side}_name"]).split()[:2]),
                color=COLOURS.get(label, "#555555"), size=40 if row[f"{side}_number"] == focus else 30, caption_size=2,
                properties={"label": label, "number": row[f"{side}_number"] or ""})
        band = f"{row['lo']}-{row['hi']}%" if row["lo"] is not None else row["type"]
        relationships.append(Relationship(source=row["a_id"], target=row["b_id"], caption=band))
    return VisualizationGraph(nodes=list(nodes.values()), relationships=relationships)


robinbest = draw("(:Sanctioned)<-[:LISTED_AS]-()-[:OWNS*1..6]->(:Company {number: $number})", {"number": "02873779"}, "02873779")
robinbest.render(height="560px")"""),
    new_code_cell("""dental = draw("(:Company {number: $number})<-[:OWNS*1..4]-()", {"number": "07387595"}, "07387595")
print(len(dental.nodes), "nodes,", len(dental.relationships), "relationships behind 32 Dental Care (07387595)")
dental.render(height="560px")"""),
    new_markdown_cell("""## 3. Ownership loops

`queries/ownership_rings.cypher` finds loops of 2 and 3 companies. A strongly connected component finds loops of any length. Every company on a loop must own another company and be owned by one, so the notebook reads only those edges, runs `networkx.strongly_connected_components`, and compares the result with the Cypher list in `results/ownership_rings.tsv`."""),
    new_code_cell("""edges = db.execute(\"\"\"
MATCH (a:Company)-[:OWNS]->(b:Company)
WHERE EXISTS { (:Company)-[:OWNS]->(a) } AND EXISTS { (b)-[:OWNS]->(:Company) }
RETURN a.number AS a, b.number AS b
\"\"\").fetchall()
graph = nx.DiGraph((row["a"], row["b"]) for row in edges)
loops = sorted((sorted(c) for c in nx.strongly_connected_components(graph) if len(c) > 1), key=lambda c: (-len(c), c))
on_loop = {n for c in loops for n in c}
cypher_loop_companies = set()
for line in (ROOT / "results" / "ownership_rings.tsv").read_text().splitlines()[1:]:
    cypher_loop_companies.update(line.split("\\t")[2].split(";"))
print(f"candidate edges: {len(edges)}")
print(f"loops (SCCs of 2 or more companies): {len(loops)}, sizes {dict(sorted(collections.Counter(map(len, loops)).items()))}")
print(f"companies on a loop: {len(on_loop)}; Cypher 2- and 3-loop companies: {len(cypher_loop_companies)}; all found: {cypher_loop_companies <= on_loop}")
print(f"companies only in longer loops: {len(on_loop - cypher_loop_companies)}")"""),
    new_code_cell("""largest = loops[0]
names = {row["number"]: row["name"] for row in db.execute("MATCH (c:Company) WHERE c.number IN $n RETURN c.number AS number, c.name AS name", {"n": largest}).fetchall()}
print(len(largest), "companies in the largest loop:")
for number in largest:
    print(" ", number, names.get(number))
clarion = draw("(a:Company)-[:OWNS]->(b:Company) WHERE a.number IN $members AND b.number IN $members", {"members": largest})
clarion.render(height="560px", initial_zoom=0.55)"""),
    new_markdown_cell("""## 4. What if a party were designated tomorrow?

`scripts/what_if.py` copies the store, opens the copy writable, turns autocommit off, adds one `LISTED_AS` edge for the party, reruns `queries/ofac_50_all.cypher` inside the transaction, then rolls back and checks that the screening matches the one taken before. Harkers Associates Limited (07343707) is the top company in `results/designation_impact.tsv`."""),
    new_code_cell("""import what_if

result = what_if.what_if(ROOT / "linkmap.rl", "07343707", person=False)
print("\\n".join(what_if.report(result, 5)))"""),
    new_markdown_cell("""## Where to go next

- The same graph in Neo4j Browser over Bolt: `relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap`, then upload `scripts/bolt/linkmap_saved_queries.csv` in the Queries panel.
- Neo4j Graph Data Science on the pushed loops and the largest ownership group: `scripts/bolt/neo4j_gds.py`, output in `results/neo4j_gds.txt`.
- An agent over MCP: `relate serve --mcp stdio --database ./linkmap.rl --read-only --safe` (`agent/mcp.json`)."""),
]


def main():
    notebook = new_notebook(cells=CELLS, metadata={"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}})
    OUT.parent.mkdir(exist_ok=True)
    nbformat.write(notebook, OUT)
    print(OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
