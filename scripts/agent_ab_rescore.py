import argparse
import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from agent_ab_layout import trial_dir, trial_label, trials_in
from agent_ab_scoring import pad, score, verdict_class

ROOT = Path(__file__).resolve().parent.parent
QUESTIONS = ROOT / "evals" / "agent_ab" / "questions.jsonl"
TRANSCRIPTS = ROOT / "results" / "agent_ab"
OUTPUT = ROOT / "results" / "agent_ab_rescore.txt"
VERDICTS = ROOT / "results" / "four_regime_verdicts.tsv"
NONE = {"ofac": "not blocked", "uk": "not owned or controlled", "eu": "not owned or controlled"}
MODELS = {"deepseek.v3.2": "DeepSeek V3.2", "zai.glm-5": "GLM-5"}
ARMS = ("graph", "flat")


def score_row(path):
    for line in reversed(path.read_text().splitlines()):
        item = json.loads(line)
        if item.get("event") == "score":
            return item
    raise SystemExit(f"no score event in {path}")


def rescore(row, key):
    answer = row.get("answer")
    return score(key, None if answer is None else {"answer": answer})


def store_verdicts():
    rows = [line.split("\t") for line in VERDICTS.read_text().splitlines()]
    header = rows[0]
    return {pad(row[0]): dict(zip(header, row)) for row in rows[1:]}


def key_against_store(questions):
    verdicts = store_verdicts()
    stale = []
    for qid, question in sorted(questions.items()):
        key = question["key"]
        if key["kind"] != "verdict":
            continue
        regime = key["regime"]
        today = verdicts.get(pad(question["number"]), {}).get(f"{regime}_verdict", NONE[regime])
        if verdict_class(today, regime) != verdict_class(key["value"], regime):
            stale.append(f"{qid} ({regime} {question['number']}: key {key['value']}, store {today})")
    return stale


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    questions = {item["id"]: item for item in map(json.loads, QUESTIONS.read_text().splitlines())}
    digest = hashlib.sha256(QUESTIONS.read_bytes()).hexdigest()
    lines = ["re-score of the saved A/B transcripts against today's answer key; no model or tool call is made",
             f"answer key: evals/agent_ab/questions.jsonl, {len(questions)} questions, sha256 {digest}",
             "for each saved answer: the score recorded at run time, and scripts/agent_ab_scoring.py score() on the same answer against today's key",
             "scoring drift: a question whose key changed since the run, or whose recorded score differs from the re-score"]
    if any(len(trials_in(TRANSCRIPTS / model / arm)) > 1 for model in MODELS for arm in ARMS):
        lines.append("transcripts: trial 1 in results/agent_ab/<model>/<arm>/<id>.jsonl, trial k in results/agent_ab/<model>/<arm>/trial<k>/<id>.jsonl")
    drift = 0
    for model, label in MODELS.items():
        for arm, trial in [(arm, trial) for arm in ARMS for trial in (trials_in(TRANSCRIPTS / model / arm) or [1])]:
            rows = {path.stem: score_row(path) for path in sorted(trial_dir(TRANSCRIPTS / model / arm, trial).glob("q*.jsonl"))}
            missing = sorted(set(questions) - set(rows))
            recorded = sum(1 for row in rows.values() if row["correct"])
            today = sum(1 for qid, row in rows.items() if qid in questions and rescore(row, questions[qid]["key"]))
            key_changed = sorted(qid for qid, row in rows.items() if qid in questions and row.get("key") != questions[qid]["key"])
            score_changed = sorted(qid for qid, row in rows.items() if qid in questions and bool(row["correct"]) != rescore(row, questions[qid]["key"]))
            drift += len(key_changed) + len(score_changed) + len(missing)
            lines.append(f"{label} {arm}{trial_label(trial)}: recorded {recorded} of {len(rows)}, re-scored {today} of {len(rows)}; "
                         f"key changed {len(key_changed)}{' (' + ' '.join(key_changed) + ')' if key_changed else ''}; "
                         f"score changed {len(score_changed)}{' (' + ' '.join(score_changed) + ')' if score_changed else ''}; "
                         f"questions with no transcript {len(missing)}")
    stale = key_against_store(questions)
    verdict_questions = sum(1 for question in questions.values() if question["key"]["kind"] == "verdict")
    lines.append(f"verdict questions whose key disagrees with today's store verdict (results/four_regime_verdicts.tsv): {len(stale)} of {verdict_questions}")
    lines += [f"  {item}" for item in stale]
    lines.append(f"scoring drift (fails the check): {drift}")
    lines.append(f"store drift (the run's answer key against today's store; a rerun on today's store replaces it): {len(stale)}")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    sys.exit(1 if drift else 0)


if __name__ == "__main__":
    main()
