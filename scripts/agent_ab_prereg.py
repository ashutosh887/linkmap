import argparse
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from agent_ab_layout import PREREG, QUESTIONS, ROOT, SCORING, SEEDS, answer_key_sha256, file_sha256, git_blob_sha

DIGEST = ROOT / "evals" / "agent_ab" / "questions.sha256"
RUNNER = ROOT / "scripts" / "agent_ab_run.py"
STATS = ROOT / "scripts" / "agent_ab_stats.py"
LAYOUT = ROOT / "scripts" / "agent_ab_layout.py"
SERVER = ROOT / "agent" / "server" / "server.py"
SUMMARIES = {"deepseek.v3.2": ROOT / "results" / "agent_ab_summary_deepseek-v3.2.txt", "zai.glm-5": ROOT / "results" / "agent_ab_summary_glm-5.txt"}
ENDPOINT = "https://bedrock-mantle.us-east-1.api.aws/v1"
TRIALS = 3
DISAGREE_AT_MOST = 6


def earlier_run(model):
    path = SUMMARIES[model]
    if not path.exists():
        return None, None
    found = re.search(r"^model: (\S+) ; endpoint: (\S+)$", path.read_text(), re.MULTILINE)
    return (found.group(1), found.group(2)) if found else (None, None)


def document(models, endpoint, trials, disagree_at_most, questions_sha, key_sha, seeds_sha, count, frozen_at):
    runs = "\n".join(f"LINKMAP_AB_BASE_URL={endpoint} LINKMAP_AB_MODEL={model} python scripts/agent_ab_run.py --arm both --trials {trials} "
                     f"--summary {SUMMARIES[model].relative_to(ROOT)}" for model in models)
    return f"""# LinkMap agent A/B: preregistration

Written {frozen_at} UTC by `scripts/agent_ab_prereg.py`, committed and stamped with OpenTimestamps before any scored model call. `scripts/agent_ab_stats.py` reads the block at the end, compares it with the files it scores and writes `results/agent_ab_prereg_check.txt`.

## Hypotheses

1. With LinkMap's graph tools (arm `graph`), each model answers more of the {count} questions right by per-question majority over {trials} trials than with list search and raw register rows (arm `flat`). Test: exact two-sided McNemar on the per-question majority, paired by question id, one test per model, alpha 0.05. The direction counts only if graph-only questions outnumber flat-only ones.
2. The trials of one arm and model disagree (are not all right or all wrong) on at most {disagree_at_most} of the {count} questions.

## What is fixed

- Questions and answer key: `evals/agent_ab/questions.jsonl`, {count} questions, built by `scripts/agent_ab_build_set.py` from the raw register, the raw GLEIF files and `scripts/ownership_rules.py`. The key is the `key` field of each line; its hash below is over one line per question, `{{"id","key"}}` as JSON with sorted keys and no spaces.
- The strongly listed parties the key starts from: `evals/agent_ab/seeds.json`.
- Scoring: `scripts/agent_ab_scoring.py`, pinned by its git blob sha (`git hash-object scripts/agent_ab_scoring.py`).
- Models, on Amazon Bedrock through the OpenAI-compatible endpoint `{endpoint}` (bedrock-mantle, us-east-1): {", ".join(f"`{m}`" for m in models)}.
- Settings: temperature 0, at most 10 tool turns and 2048 output tokens per model call, tool results cut at 20,000 characters, the same system prompt in both arms (`scripts/agent_ab_run.py`).
- Trials: {trials} per question, arm and model, {count * trials} answers per arm and model.

## How it runs

```
{runs}
```

Trial 1 writes `results/agent_ab/<model>/<arm>/<id>.jsonl`, trial k `results/agent_ab/<model>/<arm>/trial<k>/<id>.jsonl`. A transcript that ended on a model error is re-run by the same command; a finished one is never re-run.

## Analysis plan

`python3 scripts/agent_ab_stats.py` writes, with no model call:

- `results/agent_ab_trials.txt`: per model and arm, the correct count of each trial, the majority-correct count of {count}, the questions the trials disagree on, the Wilson 95% interval over all {count * trials} answers, and the McNemar test on the per-question majority (hypothesis 1).
- `results/agent_ab_stats.txt`: trial 1 alone, as before (Wilson intervals and McNemar by question group).
- `results/agent_ab_prereg_check.txt`: this file's sha256 and every hash below against the files scored.

`python3 scripts/agent_ab_rescore.py` re-scores every saved answer of every trial against the key, and `python3 scripts/citecheck.py` checks every cited record of every trial against the store. Every result is reported whatever it is, including a null or reversed result.

## Fixed values

```
questions_sha256 {questions_sha}
answer_key_sha256 {key_sha}
seeds_sha256 {seeds_sha}
scoring_blob {git_blob_sha(SCORING)}
runner_blob {git_blob_sha(RUNNER)}
stats_blob {git_blob_sha(STATS)}
layout_blob {git_blob_sha(LAYOUT)}
server_blob {git_blob_sha(SERVER)}
trials {trials}
disagree_at_most {disagree_at_most}
models {" ".join(models)}
endpoint {endpoint}
```
"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=PREREG)
    parser.add_argument("--trials", type=int, default=TRIALS)
    parser.add_argument("--disagree-at-most", type=int, default=DISAGREE_AT_MOST)
    parser.add_argument("--no-stamp", action="store_true")
    args = parser.parse_args()
    questions_sha = file_sha256(QUESTIONS)
    frozen = DIGEST.read_text().split()[0] if DIGEST.exists() else None
    if frozen != questions_sha:
        sys.exit(f"evals/agent_ab/questions.jsonl sha256 {questions_sha} differs from evals/agent_ab/questions.sha256 ({frozen}); rebuild the set first")
    models = list(SUMMARIES)
    endpoint = ENDPOINT
    for model in models:
        seen_model, seen_endpoint = earlier_run(model)
        if seen_model is not None and (seen_model != model or seen_endpoint != endpoint):
            sys.exit(f"{SUMMARIES[model].relative_to(ROOT)} ran {seen_model} at {seen_endpoint}, not {model} at {endpoint}")
    count = sum(1 for line in QUESTIONS.read_text().splitlines() if line.strip())
    frozen_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    text = document(models, endpoint, args.trials, args.disagree_at_most, questions_sha, answer_key_sha256(QUESTIONS), file_sha256(SEEDS), count, frozen_at)
    args.output.write_text(text)
    shown = args.output.relative_to(ROOT) if args.output.is_relative_to(ROOT) else args.output
    print(f"wrote {shown}, sha256 {file_sha256(args.output)}")
    stamp = ["ots", "stamp", str(shown)]
    if args.no_stamp:
        print("not stamped (--no-stamp); stamp it with: " + " ".join(stamp))
    elif shutil.which("ots") is None:
        print("ots is not installed (pip install opentimestamps-client); stamp it with: " + " ".join(stamp))
    else:
        subprocess.run(stamp, cwd=ROOT, check=True)
        print(f"stamped: {shown}.ots; commit both files before the first scored call, then ots upgrade {shown}.ots once a Bitcoin block confirms it")


if __name__ == "__main__":
    main()
