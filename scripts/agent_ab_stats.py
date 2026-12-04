import argparse
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TRANSCRIPTS = ROOT / "results" / "agent_ab"
OUTPUT = ROOT / "results" / "agent_ab_stats.txt"
MODELS = {"deepseek.v3.2": "DeepSeek V3.2", "zai.glm-5": "GLM-5"}
ARMS = ("graph", "flat")
CHAIN_TYPES = {"ofac_verdict", "ofac_band", "ofac_blockers", "uk_verdict", "eu_verdict"}
Z = 1.959963984540054

ROWS = [
    ("All 60 questions", lambda r: True, "correct"),
    ("Sanctions verdicts two or more hops from a listed party", lambda r: not r["negative"] and r["type"] in CHAIN_TYPES and (r.get("hops") or 0) >= 2, "correct"),
    ("What one designation would reach", lambda r: r["type"] == "what_if", "correct"),
    ("Declared parents from GLEIF", lambda r: r["type"] == "declared_parents", "correct"),
    ("Questions with no positive answer", lambda r: r["negative"], "correct"),
    ("Answers citing a source", lambda r: True, "cited"),
]


def score_row(path):
    for line in reversed(path.read_text().splitlines()):
        item = json.loads(line)
        if item.get("event") == "score":
            return item
    raise SystemExit(f"no score event in {path}")


def load(model, arm):
    folder = TRANSCRIPTS / model / arm
    return {path.stem: score_row(path) for path in sorted(folder.glob("q*.jsonl"))}


def wilson(k, n):
    p = k / n
    denominator = 1 + Z * Z / n
    centre = (p + Z * Z / (2 * n)) / denominator
    half = Z * math.sqrt(p * (1 - p) / n + Z * Z / (4 * n * n)) / denominator
    return max(0.0, centre - half), min(1.0, centre + half)


def exact_mcnemar(b, c):
    n = b + c
    if n == 0:
        return 1.0
    tail = sum(math.comb(n, i) for i in range(min(b, c) + 1)) / 2 ** n
    return min(1.0, 2 * tail)


def plain(p):
    if p >= 1:
        return "1"
    digits = max(2, 1 - math.floor(math.log10(p)))
    return f"{p:.{digits}f}"


def pct(value):
    return f"{100 * value:.1f}%"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    lines = [
        "command: python3 scripts/agent_ab_stats.py",
        "input: the score event at the end of every transcript in results/agent_ab/<model>/<arm>/<id>.jsonl; no model is called",
        "interval: Wilson score, 95% (z = 1.959964)",
        "pairing: both arms answered the same 60 question ids, so each model is a paired design; the test is the exact two-sided McNemar test on the discordant pairs (binomial, p = 0.5)",
        "",
    ]
    for model, label in MODELS.items():
        rows = {arm: load(model, arm) for arm in ARMS}
        graph_ids, flat_ids = set(rows["graph"]), set(rows["flat"])
        if graph_ids != flat_ids:
            raise SystemExit(f"{model}: the arms answered different question ids, the pairing does not hold")
        ids = sorted(graph_ids)
        lines.append(f"model {label} ({model}), {len(ids)} paired questions")
        for title, keep, field in ROWS:
            chosen = [q for q in ids if keep(rows["graph"][q])]
            n = len(chosen)
            graph_hits = sum(bool(rows["graph"][q][field]) for q in chosen)
            flat_hits = sum(bool(rows["flat"][q][field]) for q in chosen)
            b = sum(bool(rows["graph"][q][field]) and not rows["flat"][q][field] for q in chosen)
            c = sum(bool(rows["flat"][q][field]) and not rows["graph"][q][field] for q in chosen)
            g_lo, g_hi = wilson(graph_hits, n)
            f_lo, f_hi = wilson(flat_hits, n)
            lines.append(f"  {title} ({n})")
            lines.append(f"    with the graph {graph_hits} of {n} ({pct(graph_hits / n)}), 95% CI {pct(g_lo)} to {pct(g_hi)}")
            lines.append(f"    without it     {flat_hits} of {n} ({pct(flat_hits / n)}), 95% CI {pct(f_lo)} to {pct(f_hi)}")
            lines.append(f"    paired: graph only {b}, flat only {c}, exact McNemar p = {plain(exact_mcnemar(b, c))}")
        lines.append("")
    text = "\n".join(lines).rstrip() + "\n"
    args.output.write_text(text)
    print(text, end="")


if __name__ == "__main__":
    main()
