import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUESTIONS = ROOT / "evals" / "agent_ab" / "questions.jsonl"
SEEDS = ROOT / "evals" / "agent_ab" / "seeds.json"
PREREG = ROOT / "evals" / "agent_ab" / "PREREG.md"
SCORING = ROOT / "scripts" / "agent_ab_scoring.py"
TRANSCRIPTS = ROOT / "results" / "agent_ab"
TRIAL_FOLDER = re.compile(r"^trial(\d+)$")


def trial_dir(arm_dir, trial):
    return arm_dir if trial == 1 else arm_dir / f"trial{trial}"


def trials_in(arm_dir):
    if not arm_dir.is_dir():
        return []
    found = [1] if any(arm_dir.glob("q*.jsonl")) else []
    for child in arm_dir.iterdir():
        match = TRIAL_FOLDER.match(child.name)
        if child.is_dir() and match and int(match.group(1)) > 1 and any(child.glob("q*.jsonl")):
            found.append(int(match.group(1)))
    return sorted(found)


def trial_label(trial):
    return "" if trial == 1 else f" trial {trial}"


def majority(flags):
    return sum(bool(flag) for flag in flags) * 2 > len(flags)


def file_sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def git_blob_sha(path):
    data = Path(path).read_bytes()
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def answer_key_body(questions_path=QUESTIONS):
    rows = [json.loads(line) for line in Path(questions_path).read_text().splitlines() if line.strip()]
    return "".join(json.dumps({"id": row["id"], "key": row["key"]}, sort_keys=True, separators=(",", ":")) + "\n" for row in rows)


def answer_key_sha256(questions_path=QUESTIONS):
    return hashlib.sha256(answer_key_body(questions_path).encode()).hexdigest()
