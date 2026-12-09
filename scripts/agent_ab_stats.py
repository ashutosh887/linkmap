import argparse
import json
import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from agent_ab_layout import (PREREG, QUESTIONS, SCORING, SEEDS, answer_key_sha256, file_sha256, git_blob_sha, majority, trial_dir,
                             trials_in)

ROOT = Path(__file__).resolve().parent.parent
TRANSCRIPTS = ROOT / "results" / "agent_ab"
OUTPUT = ROOT / "results" / "agent_ab_stats.txt"
TRIALS_OUTPUT = ROOT / "results" / "agent_ab_trials.txt"
PREREG_OUTPUT = ROOT / "results" / "agent_ab_prereg_check.txt"
SUMMARIES = {"deepseek.v3.2": ROOT / "results" / "agent_ab_summary_deepseek-v3.2.txt", "zai.glm-5": ROOT / "results" / "agent_ab_summary_glm-5.txt"}
PREREG_FIELDS = ("questions_sha256", "answer_key_sha256", "seeds_sha256", "scoring_blob", "trials", "disagree_at_most", "models")
ALPHA = 0.05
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


def load(model, arm, trial=1):
    folder = trial_dir(TRANSCRIPTS / model / arm, trial)
    return {path.stem: score_row(path) for path in sorted(folder.glob("q*.jsonl"))}


def setup_digests(model, arm, trial):
    found = set()
    for path in sorted(trial_dir(TRANSCRIPTS / model / arm, trial).glob("q*.jsonl")):
        first = json.loads(path.read_text().splitlines()[0])
        found.add(first.get("questions_sha256"))
    return found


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


def trial_report():
    lines = [
        "command: python3 scripts/agent_ab_stats.py",
        "input: the score event at the end of every transcript; trial 1 in results/agent_ab/<model>/<arm>/<id>.jsonl, "
        "trial k in results/agent_ab/<model>/<arm>/trial<k>/<id>.jsonl; no model is called",
        "results/agent_ab_stats.txt is unchanged by trials: it covers trial 1 only; this file covers every trial",
        "majority: a question counts as right when more than half of its trials are right; trials disagree on a question when they are not all right or all wrong",
        "interval: Wilson score, 95% (z = 1.959964), over every answer of the arm (questions x trials); answers to the same question are not independent, "
        "so this interval is narrower than one that treats each question as a cluster",
        "test: exact two-sided McNemar on the per-question majority, graph against flat, paired by question id",
        "",
    ]
    stated = prereg_values(PREREG.read_text()) if PREREG.exists() else {}
    bound = int(stated["disagree_at_most"]) if (stated.get("disagree_at_most") or "").isdigit() else None
    found_any = False
    for model, label in MODELS.items():
        trials = {arm: trials_in(TRANSCRIPTS / model / arm) for arm in ARMS}
        if max(len(t) for t in trials.values()) < 2:
            continue
        found_any = True
        if trials["graph"] != trials["flat"]:
            raise SystemExit(f"{model}: the arms ran different trials ({trials['graph']} and {trials['flat']})")
        numbers = trials["graph"]
        if numbers != list(range(1, len(numbers) + 1)):
            raise SystemExit(f"{model}: trials {numbers} are not 1 to {len(numbers)}")
        rows = {arm: {t: load(model, arm, t) for t in numbers} for arm in ARMS}
        ids = sorted(rows["graph"][1])
        for arm in ARMS:
            for t in numbers:
                if sorted(rows[arm][t]) != ids:
                    raise SystemExit(f"{model} {arm} trial {t}: answered different question ids from graph trial 1, the pairing does not hold")
        lines.append(f"model {label} ({model}), {len(ids)} questions x {len(numbers)} trials per arm")
        voted = {}
        for arm, arm_label in (("graph", "with the graph"), ("flat", "without it")):
            per_trial = ", ".join(f"trial {t} {sum(bool(r['correct']) for r in rows[arm][t].values())} of {len(ids)}" for t in numbers)
            flags = {q: [bool(rows[arm][t][q]["correct"]) for t in numbers] for q in ids}
            voted[arm] = {q: majority(flags[q]) for q in ids}
            split = [q for q in ids if len(set(flags[q])) > 1]
            hits = sum(sum(flags[q]) for q in ids)
            n = len(ids) * len(numbers)
            lo, hi = wilson(hits, n)
            lines.append(f"  {arm_label} ({arm})")
            lines.append(f"    correct per trial: {per_trial}")
            lines.append(f"    majority correct {sum(voted[arm].values())} of {len(ids)}")
            lines.append(f"    trials disagree on {len(split)} of {len(ids)} questions{': ' + ' '.join(split) if split else ''}")
            if bound is not None:
                lines.append(f"    hypothesis 2 (trials disagree on at most {bound}): {'holds' if len(split) <= bound else 'does not hold'}")
            lines.append(f"    all answers {hits} of {n} ({pct(hits / n)}), 95% CI {pct(lo)} to {pct(hi)}")
        b = sum(voted["graph"][q] and not voted["flat"][q] for q in ids)
        c = sum(voted["flat"][q] and not voted["graph"][q] for q in ids)
        p = exact_mcnemar(b, c)
        lines.append(f"  majority paired: graph only {b}, flat only {c}, exact McNemar p = {plain(p)}")
        if PREREG.exists():
            lines.append(f"  hypothesis 1 (graph beats flat on the majority, p < {ALPHA}): {'holds' if b > c and p < ALPHA else 'does not hold'}")
        lines.append("")
    return lines if found_any else None


def shown(path):
    return str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path)


def prereg_values(text):
    values = {}
    for field in PREREG_FIELDS:
        match = re.search(rf"^{field} (.+)$", text, re.MULTILINE)
        values[field] = match.group(1).strip() if match else None
    return values


def summary_digest(path):
    if path is None or not path.exists():
        return None
    match = re.search(r"^question set: .*sha256 ([0-9a-f]{64})$", path.read_text(), re.MULTILINE)
    return match.group(1) if match else None


def prereg_report():
    lines = ["command: python3 scripts/agent_ab_stats.py",
             f"preregistration: {shown(PREREG)}, written by scripts/agent_ab_prereg.py and stamped with OpenTimestamps before the run"]
    if not PREREG.exists():
        lines.append("no PREREG.md: the transcripts scored here were not preregistered; nothing to check")
        return lines, 0
    stated = prereg_values(PREREG.read_text())
    proof = PREREG.with_name(PREREG.name + ".ots")
    lines += [f"PREREG.md sha256 {file_sha256(PREREG)}",
              f"OpenTimestamps proof {shown(proof)}: {'present; check it with ots verify ' + shown(proof) if proof.exists() else 'absent'}",
              ""]
    today = {"questions_sha256": file_sha256(QUESTIONS), "answer_key_sha256": answer_key_sha256(QUESTIONS),
             "seeds_sha256": file_sha256(SEEDS), "scoring_blob": git_blob_sha(SCORING)}
    titles = {"questions_sha256": "evals/agent_ab/questions.jsonl sha256", "answer_key_sha256": "answer key sha256 (id and key of every question)",
              "seeds_sha256": "evals/agent_ab/seeds.json sha256", "scoring_blob": "scripts/agent_ab_scoring.py git blob sha"}
    checks = [(titles[field], stated[field], value) for field, value in today.items()]
    models = (stated["models"] or "").split()
    want_trials = int(stated["trials"]) if (stated["trials"] or "").isdigit() else None
    for model in models:
        checks.append((f"{model}: question set sha256 in its summary", stated["questions_sha256"], summary_digest(SUMMARIES.get(model))))
        for arm in ARMS:
            found = trials_in(TRANSCRIPTS / model / arm)
            checks.append((f"{model} {arm}: trials run", str(want_trials), str(len(found))))
            for t in found:
                digests = setup_digests(model, arm, t)
                checks.append((f"{model} {arm} trial {t}: question set sha256 recorded in every transcript", stated["questions_sha256"],
                               digests.pop() if len(digests) == 1 else " ".join(sorted(str(d) for d in digests))))
    failed = 0
    for title, want, got in checks:
        same = want is not None and want == got
        failed += not same
        lines.append(f"{'match' if same else 'MISMATCH'}: {title}: preregistered {want}, found {got}")
    lines += ["", f"mismatches: {failed}"]
    return lines, failed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--trials-output", type=Path, default=TRIALS_OUTPUT)
    parser.add_argument("--prereg-output", type=Path, default=PREREG_OUTPUT)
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
    trial_lines = trial_report()
    if trial_lines is None:
        print(f"no model has more than one trial; {args.trials_output.name} not written")
    else:
        trial_text = "\n".join(trial_lines).rstrip() + "\n"
        args.trials_output.write_text(trial_text)
        print(trial_text, end="")
    prereg_lines, failed = prereg_report()
    args.prereg_output.write_text("\n".join(prereg_lines) + "\n")
    print("\n".join(prereg_lines))
    if failed:
        sys.exit(f"{failed} preregistration mismatches, see {args.prereg_output}")


if __name__ == "__main__":
    main()
