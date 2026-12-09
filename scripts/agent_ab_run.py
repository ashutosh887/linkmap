import argparse
import asyncio
import hashlib
import json
import math
import os
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

import httpx
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

sys.path.insert(0, str(Path(__file__).resolve().parent))
from agent_ab_layout import majority, trial_dir
from agent_ab_scoring import score

ROOT = Path(__file__).resolve().parent.parent
SERVER = ROOT / "agent" / "server" / "server.py"
QUESTIONS = ROOT / "evals" / "agent_ab" / "questions.jsonl"
DIGEST = ROOT / "evals" / "agent_ab" / "questions.sha256"
TRANSCRIPTS = ROOT / "results" / "agent_ab"
SUMMARY = ROOT / "results" / "agent_ab_summary.txt"
DRYRUN = ROOT / "results" / "agent_ab_dryrun.txt"
ESTIMATE = ROOT / "results" / "agent_ab_estimate.txt"
ARMS = ("graph", "flat")
CHAIN_TYPES = {"ofac_verdict", "ofac_band", "ofac_blockers", "uk_verdict", "eu_verdict"}
TOOL_TEXT_LIMIT = 20000
CHARS_PER_TOKEN = 4
ASSUMED_TOOL_TURN_OUTPUT = 150
ASSUMED_FINAL_OUTPUT = 300
ASSUMED_EXTRA_RESULT_TOKENS = 400

SYSTEM_PROMPT = """You are a sanctions screening investigator working on UK companies. Answer the question using only the tools you are given; do not answer from memory.

The rules:
- OFAC 50 Percent Rule (OFAC FAQ 398, 399, 401): a company owned 50% or more in aggregate, directly or indirectly, by one or more blocked parties is blocked. A company blocked this way counts as a blocked party for the companies it owns, with its stakes counted in full. Stakes held by different blocked parties add up.
- UK (OFSI general guidance 4.1): a company is owned or controlled by a designated party when that one party holds more than 50% of the shares or voting rights, directly or through companies it owns or controls, or can appoint or remove a majority of the board, or has significant influence or control. Holdings of different designated parties are not added together.
- EU (EU Best Practices 11623/24, paras 63 and 64): owned means 50% or more of the proprietary rights, with the holdings of listed parties aggregated; control includes the right to appoint or remove a majority of the board, a majority of voting rights, or dominant influence.
- The UK register of persons with significant control gives stakes as bands (more than 25% to 50%, more than 50% to 75%, 75% to 100%). Use the lower bounds for a confirmed result and the upper bounds for a possible one: "blocked" or "owned or controlled" when the lower-bound aggregate meets the test, "possibly" when only the upper-bound aggregate does.
- A party counts as listed only on a registration-number match or an unambiguous full-name match.

When you are done, reply with one JSON object and nothing else, in the shape the question asks for, with "citations" listing the source record ids from tool results that support the answer. If the tools cannot settle the question, give your best answer in the same shape."""


FINAL_NUDGE = "The tool budget for this question is used up. Reply now with the JSON object only."


def load_questions(path):
    body = path.read_text()
    digest = hashlib.sha256(body.encode()).hexdigest()
    return [json.loads(line) for line in body.splitlines() if line.strip()], digest


def tokens_of(text):
    return math.ceil(len(text) / CHARS_PER_TOKEN)


def openai_tools(listed):
    return [{"type": "function", "function": {"name": tool.name, "description": tool.description or "", "parameters": tool.inputSchema}}
            for tool in listed.tools]


def user_message(question):
    return f"{question['question']}\n\nReply with JSON in this shape: {question['answer_format']}"


class Model:
    def __init__(self, base_url, model, api_key, max_tokens, temperature):
        self.url = base_url.rstrip("/") + "/chat/completions"
        self.model = model
        self.headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        self.max_tokens = max_tokens
        self.temperature = temperature
        self.client = httpx.AsyncClient(timeout=300)

    async def __call__(self, messages, tools, final):
        body = {"model": self.model, "messages": messages, "tools": tools, "tool_choice": "none" if final else "auto",
                os.environ.get("LINKMAP_AB_MAX_TOKENS_FIELD", "max_tokens"): self.max_tokens}
        if self.temperature is not None:
            body["temperature"] = self.temperature
        for attempt in range(6):
            try:
                response = await self.client.post(self.url, headers=self.headers, json=body)
            except httpx.TransportError as error:
                if attempt < 5:
                    await asyncio.sleep(min(60, 2 ** attempt * 3))
                    continue
                raise RuntimeError(f"model endpoint unreachable: {type(error).__name__}: {error}") from error
            if response.status_code == 400 and "tool_choice" in response.text and "tool_choice" in body:
                body.pop("tool_choice")
                continue
            if response.status_code in (429, 500, 502, 503, 529) and attempt < 5:
                await asyncio.sleep(min(60, 2 ** attempt * 3))
                continue
            if response.status_code >= 400:
                raise RuntimeError(f"model endpoint {response.status_code}: {response.text[:500]}")
            data = response.json()
            message = data["choices"][0]["message"]
            usage = data.get("usage") or {}
            clean = {"role": "assistant", "content": message.get("content")}
            if message.get("tool_calls"):
                clean["tool_calls"] = [{"id": call["id"], "type": "function",
                                        "function": {"name": call["function"]["name"], "arguments": call["function"].get("arguments") or "{}"}}
                                       for call in message["tool_calls"]]
            return clean, {"input_tokens": usage.get("prompt_tokens", 0), "output_tokens": usage.get("completion_tokens", 0), "measured": True}


def first(history, name):
    for call, result in history:
        if call == name:
            return result
    return None


def graph_oracle(question, history):
    number = question["params"]["number"]
    kind = question["type"]
    plan = {"ofac_verdict": ("sanctions_rulings", {"number": number}), "ofac_band": ("sanctions_rulings", {"number": number}),
            "ofac_blockers": ("sanctions_rulings", {"number": number}), "uk_verdict": ("sanctions_rulings", {"number": number}),
            "eu_verdict": ("sanctions_rulings", {"number": number}), "loop_members": ("loops", {"number": number}),
            "declared_parents": ("declared_parents", {"number": number}), "what_if": ("what_if_designate", {"number": number})}
    tool, args = plan[kind]
    payload = first(history, tool)
    if payload is None:
        return "call", tool, args
    result = payload["result"]
    citations = payload["source_record_ids"][:12]
    if kind in ("ofac_verdict", "uk_verdict", "eu_verdict"):
        answer = result[kind.split("_")[0]]["verdict"]
    elif kind == "ofac_band":
        answer = {"lo_pct": result["ofac"].get("lo_pct", 0.0), "hi_pct": result["ofac"].get("hi_pct", 0.0)}
    elif kind == "ofac_blockers":
        answer = sorted(b["id"] for b in result["ofac"]["blockers"] if b.get("id"))
    elif kind == "loop_members":
        answer = sorted({m for loop in result["loops"] for m in loop["members"] if m != number})
    elif kind == "declared_parents":
        answer = sorted({row["parent_lei"] for row in result["parents"]})
    else:
        answer = sorted(row["number"] for row in result["newly_blocked_confirmed"])
    return "answer", {"answer": answer, "citations": citations}, None


def flat_oracle(question, history):
    number = question["params"]["number"]
    kind = question["type"]
    regime = {"uk_verdict": "uk", "eu_verdict": "eu"}.get(kind, "ofac")
    if kind in ("declared_parents", "what_if"):
        return "answer", {"answer": [], "citations": []}, None
    owners_of = {}
    searched = {}
    for name, result in history:
        if name == "psc_direct_owners":
            owners_of[result["params"]["company_number"]] = result["result"]["direct_owners"]
        elif name == "sanctions_list_search":
            searched[result["params"]["name"]] = [m for m in result["result"]["matches"] if m["match"] in ("exact normalised name", "registration number")]
    if number not in owners_of:
        return "call", "psc_direct_owners", {"company_number": number}
    if kind == "loop_members":
        frontier = [o["registration_number"].zfill(8) if o["registration_number"].isdigit() else o["registration_number"]
                    for o in owners_of[number] if o["kind"] == "corporate"]
        for owner in frontier[:4]:
            if owner not in owners_of:
                return "call", "psc_direct_owners", {"company_number": owner}
        members = set()
        for owner in frontier[:4]:
            for o in owners_of.get(owner, []):
                reg = o["registration_number"].zfill(8) if o["registration_number"].isdigit() else o["registration_number"]
                if reg == number:
                    members.add(owner)
        return "answer", {"answer": sorted(members), "citations": [o["record"] for o in owners_of[number]][:12]}, None
    owners = [o for o in owners_of[number] if o["kind"] in ("corporate", "individual")][:6]
    for owner in owners:
        if owner["name"] not in searched:
            return "call", "sanctions_list_search", {"name": owner["name"], "regime": regime}
    hit = [o for o in owners if searched.get(o["name"])]
    lo = sum(int(o["shares"].split("-")[0]) for o in hit if o["shares"])
    hi = sum(int(o["shares"].split("-")[1].rstrip("%")) for o in hit if o["shares"])
    control = any(o["appoints_directors"] or o["significant_influence"] for o in hit)
    citations = [o["record"] for o in hit] + [m["record"] for o in hit for m in searched[o["name"]]]
    if kind == "ofac_band":
        answer = {"lo_pct": min(lo, 100), "hi_pct": min(hi, 100)}
    elif kind == "ofac_blockers":
        answer = sorted(o["registration_number"].zfill(8) if o["registration_number"].isdigit() else o["registration_number"] for o in hit if o["kind"] == "corporate")
    elif regime == "ofac":
        answer = "blocked" if lo >= 50 else "possibly blocked" if hi >= 50 else "not blocked"
    elif regime == "uk":
        answer = "owned or controlled" if lo > 50 or control else "possibly owned or controlled" if hi > 50 else "not owned or controlled"
    else:
        answer = "owned or controlled" if lo >= 50 or control else "possibly owned or controlled" if hi >= 50 else "not owned or controlled"
    return "answer", {"answer": answer, "citations": citations[:12]}, None


ORACLES = {"graph": graph_oracle, "flat": flat_oracle}


class Oracle:
    def __init__(self, arm):
        self.arm = arm
        self.question = None
        self.history = []
        self.counter = 0

    def start(self, question):
        self.question = question
        self.history = []

    def record(self, name, payload):
        self.history.append((name, payload))

    async def __call__(self, messages, tools, final):
        step = ORACLES[self.arm](self.question, self.history)
        if step[0] == "call" and not final:
            self.counter += 1
            message = {"role": "assistant", "content": None,
                       "tool_calls": [{"id": f"call_{self.counter}", "type": "function", "function": {"name": step[1], "arguments": json.dumps(step[2])}}]}
        else:
            answer = step[1] if step[0] == "answer" else {"answer": None, "citations": []}
            message = {"role": "assistant", "content": json.dumps(answer)}
        request = json.dumps(messages) + json.dumps(tools)
        return message, {"input_tokens": tokens_of(request), "output_tokens": tokens_of(json.dumps(message)), "measured": False}


def parse_answer(content):
    if not content:
        return None
    text = content.strip()
    fenced = re.findall(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    candidates = fenced + [text]
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        candidates.append(text[start:end + 1])
    for candidate in candidates:
        try:
            value = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if isinstance(value, dict):
            return value
    return None


def transcript_state(path, question, digest):
    if not path.exists():
        return "missing", None
    try:
        events = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    except json.JSONDecodeError:
        return "incomplete", None
    setup = next((e for e in events if e.get("event") == "setup"), None)
    scored = next((e for e in reversed(events) if e.get("event") == "score"), None)
    if setup is None or scored is None:
        return "incomplete", None
    if setup.get("questions_sha256") != digest or setup.get("user") != user_message(question) or scored.get("key") != question["key"]:
        return "stale", None
    if any(e.get("event") == "model_error" for e in events):
        return "incomplete", None
    return "done", {k: v for k, v in scored.items() if k != "event"}


def plan_states(arms, trials, questions, label, digest):
    states = {}
    for arm in arms:
        for trial in range(1, trials + 1):
            for question in questions:
                path = trial_dir(TRANSCRIPTS / label / arm, trial) / f"{question['id']}.jsonl"
                states[(arm, trial, question["id"])] = (path, transcript_state(path, question, digest)[0])
    return states


def with_parseable_arguments(message):
    calls = message.get("tool_calls") or []
    for call in calls:
        try:
            json.loads(call["function"].get("arguments") or "{}")
        except json.JSONDecodeError:
            call["function"]["arguments"] = "{}"
    return message


async def run_arm(arm, questions, brain, arm_dir, trials, max_turns, python, digest):
    params = StdioServerParameters(command=python, args=[str(SERVER), "--toolset", arm], cwd=str(ROOT))
    rows = {trial: [] for trial in range(1, trials + 1)}
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = openai_tools(await session.list_tools())
            tools_chars = len(json.dumps(tools))
            for trial in range(1, trials + 1):
                out_dir = trial_dir(arm_dir, trial)
                out_dir.mkdir(parents=True, exist_ok=True)
                tag = f"{arm}{'' if trial == 1 else ' trial%d' % trial}"
                for question in questions:
                    state, saved = transcript_state(out_dir / f"{question['id']}.jsonl", question, digest)
                    if state == "done":
                        rows[trial].append(saved)
                        print(f"{tag} {question['id']} {question['type']}: {'right' if saved['correct'] else 'wrong'} (saved)", flush=True)
                        continue
                    row = await run_question(arm, question, brain, session, tools, tools_chars, out_dir, max_turns, trial, digest)
                    rows[trial].append(row)
                    print(f"{tag} {question['id']} {question['type']}: {'right' if row['correct'] else 'wrong'} "
                          f"({row['model_calls']} model calls, {row['tool_calls']} tool calls)", flush=True)
    return rows


async def run_question(arm, question, brain, session, tools, tools_chars, out_dir, max_turns, trial, digest):
    if isinstance(brain, Oracle):
        brain.start(question)
    messages = [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user_message(question)}]
    log = [{"event": "setup", "arm": arm, "question_id": question["id"], "trial": trial, "questions_sha256": digest,
            "type": question["type"], "system_chars": len(SYSTEM_PROMPT),
            "tools_chars": tools_chars, "tools": [t["function"]["name"] for t in tools], "user": messages[1]["content"]}]
    usage = {"input_tokens": 0, "output_tokens": 0}
    model_calls = tool_calls = 0
    parsed = None
    hit_limit = False
    started = time.time()
    for turn in range(max_turns + 1):
        final = turn == max_turns
        if final:
            messages.append({"role": "user", "content": FINAL_NUDGE})
        try:
            message, used = await brain(messages, tools, final)
        except RuntimeError as error:
            log.append({"event": "model_error", "turn": turn, "error": str(error)[:1000]})
            hit_limit = True
            break
        message = with_parseable_arguments(message)
        model_calls += 1
        usage["input_tokens"] += used["input_tokens"]
        usage["output_tokens"] += used["output_tokens"]
        messages.append(message)
        log.append({"event": "model", "turn": turn, "final_forced": final, "message": message, "usage": used})
        calls = message.get("tool_calls") or []
        if not calls:
            parsed = parse_answer(message.get("content"))
            hit_limit = final
            break
        for call in calls:
            tool_calls += 1
            name = call["function"]["name"]
            try:
                args = json.loads(call["function"]["arguments"] or "{}")
            except json.JSONDecodeError:
                args = {}
            tick = time.time()
            try:
                result = await session.call_tool(name, args)
                text = "".join(getattr(part, "text", "") for part in result.content)
            except Exception as error:
                text = json.dumps({"error": str(error)})
            if isinstance(brain, Oracle):
                try:
                    brain.record(name, json.loads(text))
                except json.JSONDecodeError:
                    brain.record(name, {"error": text})
            shown = text if len(text) <= TOOL_TEXT_LIMIT else text[:TOOL_TEXT_LIMIT] + " [truncated]"
            messages.append({"role": "tool", "tool_call_id": call["id"], "content": shown})
            log.append({"event": "tool", "name": name, "arguments": args, "chars": len(text), "shown_chars": len(shown),
                        "seconds": round(time.time() - tick, 3), "content": shown})
    correct = score(question["key"], parsed)
    citations = parsed.get("citations") if isinstance(parsed, dict) else None
    row = {"id": question["id"], "type": question["type"], "negative": question["negative"], "hops": question.get("hops"), "correct": correct,
           "model_calls": model_calls, "tool_calls": tool_calls, "hit_turn_limit": hit_limit,
           "cited": bool(citations), "input_tokens": usage["input_tokens"], "output_tokens": usage["output_tokens"],
           "measured_tokens": not isinstance(brain, Oracle), "seconds": round(time.time() - started, 2),
           "answer": parsed.get("answer") if isinstance(parsed, dict) else None, "key": question["key"]}
    log.append({"event": "score", **row})
    target = out_dir / f"{question['id']}.jsonl"
    partial = out_dir / f"{question['id']}.jsonl.partial"
    partial.write_text("".join(json.dumps(item, default=str) + "\n" for item in log))
    os.replace(partial, target)
    return row


def summarise(rows_by_arm, header):
    lines = list(header)
    for arm, rows in rows_by_arm.items():
        if not rows:
            continue
        right = sum(r["correct"] for r in rows)
        positives = [r for r in rows if not r["negative"]]
        negatives = [r for r in rows if r["negative"]]
        lines += ["", f"arm {arm}: {right} of {len(rows)} correct ({100.0 * right / len(rows):.1f}%)",
                  f"  positives {sum(r['correct'] for r in positives)} of {len(positives)}, negatives {sum(r['correct'] for r in negatives)} of {len(negatives)}",
                  f"  model calls {sum(r['model_calls'] for r in rows)}, tool calls {sum(r['tool_calls'] for r in rows)}, "
                  f"hit the turn limit {sum(r['hit_turn_limit'] for r in rows)}, answers with citations {sum(r['cited'] for r in rows)}",
                  f"  tokens in {sum(r['input_tokens'] for r in rows)}, out {sum(r['output_tokens'] for r in rows)} "
                  f"({'reported by the endpoint' if rows[0]['measured_tokens'] else 'estimated at 4 characters per token, no model was called'})"]
        chained = [r for r in positives if r["type"] in CHAIN_TYPES and r.get("hops")]
        one = [r for r in chained if r["hops"] == 1]
        more = [r for r in chained if r["hops"] >= 2]
        lines.append(f"  sanctions positives one register hop from a listed party {sum(r['correct'] for r in one)} of {len(one)}, "
                     f"two or more hops {sum(r['correct'] for r in more)} of {len(more)}")
        by_type = defaultdict(list)
        for r in rows:
            by_type[r["type"]].append(r)
        for kind in sorted(by_type):
            group = by_type[kind]
            lines.append(f"  {kind}: {sum(r['correct'] for r in group)} of {len(group)}")
    for arm, rows in rows_by_arm.items():
        wrong = [r for r in rows if not r["correct"]]
        if wrong:
            lines.append(f"\nwrong in arm {arm}:")
            lines += [f"  {r['id']} {r['type']}: answered {json.dumps(r['answer'])}, key {json.dumps(r['key'].get('value', r['key']))}" for r in wrong]
    return lines


def summarise_trials(rows_by_trial_by_arm, trials, label):
    lines = ["", f"trials: {trials} per question and arm; trial 1 is the block above, trial k is in results/agent_ab/{label}/<arm>/trial<k>/<id>.jsonl",
             "majority: a question counts as right when more than half of its trials are right; trials disagree when they are not all right or all wrong"]
    for arm, by_trial in rows_by_trial_by_arm.items():
        by_question = defaultdict(list)
        for trial in range(1, trials + 1):
            for row in by_trial[trial]:
                by_question[row["id"]].append(row)
        ids = sorted(by_question)
        per_trial = ", ".join(f"trial {t} {sum(r['correct'] for r in by_trial[t])} of {len(by_trial[t])}" for t in range(1, trials + 1))
        answers = [r for t in range(1, trials + 1) for r in by_trial[t]]
        voted = sum(majority([r["correct"] for r in by_question[q]]) for q in ids)
        split = [q for q in ids if len({bool(r["correct"]) for r in by_question[q]}) > 1]
        lines += ["", f"trials arm {arm}: {per_trial}; all answers {sum(r['correct'] for r in answers)} of {len(answers)}; "
                      f"majority {voted} of {len(ids)}; trials disagree on {len(split)} of {len(ids)}",
                  f"  majority by question (trial 1 to {trials}):"]
        for q in ids:
            marks = " ".join("right" if r["correct"] else "wrong" for r in by_question[q])
            lines.append(f"  {q} {by_question[q][0]['type']}: {marks} -> {'right' if majority([r['correct'] for r in by_question[q]]) else 'wrong'}")
    return lines


def estimate(questions, digest, max_turns, dry_dir, price_in, price_out, trials):
    lines = [f"command: python scripts/agent_ab_run.py --estimate{' --price-in %s --price-out %s' % (price_in, price_out) if price_in else ''}"
             f"{' --trials %d' % trials if trials > 1 else ''}",
             f"question set: {len(questions)} questions, sha256 {digest}; max tool turns per question {max_turns}",
             f"basis: the dry-run transcripts in {dry_dir.relative_to(ROOT)} (real tool results from the real MCP servers), tokens at {CHARS_PER_TOKEN} characters per token",
             f"assumptions: a model makes the oracle's tool calls plus one more (a search, about {ASSUMED_EXTRA_RESULT_TOKENS} tokens of result); "
             f"{ASSUMED_TOOL_TURN_OUTPUT} output tokens per tool-calling turn and {ASSUMED_FINAL_OUTPUT} for the answer; "
             "the whole conversation is resent on every call (no prompt caching assumed)",
             "ceiling: every question uses all its turns and every turn adds the largest tool result that question's arm returned in the dry run"]
    if trials > 1:
        lines.append(f"trials: {trials}; every figure below is {trials} times one pass over the questions, since each trial resends every question")
    totals = {"expected": [0, 0, 0], "ceiling": [0, 0, 0]}
    for arm in ARMS:
        files = sorted((dry_dir / arm).glob("q*.jsonl"))
        if not files:
            lines.append(f"arm {arm}: no dry-run transcripts; run --dry-run first")
            continue
        expected = [0, 0, 0]
        ceiling = [0, 0, 0]
        for path in files:
            events = [json.loads(line) for line in path.read_text().splitlines()]
            setup = events[0]
            base = tokens_of(SYSTEM_PROMPT) + math.ceil(setup["tools_chars"] / CHARS_PER_TOKEN) + tokens_of(setup["user"])
            results = [math.ceil(e["shown_chars"] / CHARS_PER_TOKEN) for e in events if e["event"] == "tool"]
            results = [ASSUMED_EXTRA_RESULT_TOKENS] + results
            context = base
            for result in results:
                expected[0] += 1
                expected[1] += context
                expected[2] += ASSUMED_TOOL_TURN_OUTPUT
                context += result + ASSUMED_TOOL_TURN_OUTPUT
            expected[0] += 1
            expected[1] += context
            expected[2] += ASSUMED_FINAL_OUTPUT
            largest = max(results)
            context = base
            for _ in range(max_turns):
                ceiling[0] += 1
                ceiling[1] += context
                ceiling[2] += ASSUMED_TOOL_TURN_OUTPUT
                context += largest + ASSUMED_TOOL_TURN_OUTPUT
            ceiling[0] += 1
            ceiling[1] += context
            ceiling[2] += ASSUMED_FINAL_OUTPUT
        expected = [value * trials for value in expected]
        ceiling = [value * trials for value in ceiling]
        for label, value in (("expected", expected), ("ceiling", ceiling)):
            lines.append(f"arm {arm} {label}: {value[0]} model calls, {value[1]:,} input tokens, {value[2]:,} output tokens")
            for i in range(3):
                totals[label][i] += value[i]
    for label, value in totals.items():
        lines.append(f"both arms {label}: {value[0]} model calls, {value[1]:,} input tokens, {value[2]:,} output tokens")
        if price_in is not None and price_out is not None:
            cost = value[1] / 1e6 * price_in + value[2] / 1e6 * price_out
            lines.append(f"  at ${price_in} per million input and ${price_out} per million output tokens: ${cost:.2f}")
    lines.append("cost = input tokens / 1e6 x input price + output tokens / 1e6 x output price, at the provider's current price page")
    return lines


async def main_async(args):
    questions, digest = load_questions(args.questions)
    frozen = DIGEST.read_text().split()[0] if DIGEST.exists() else None
    if args.questions == QUESTIONS and frozen != digest:
        sys.exit(f"question set changed: sha256 {digest}, frozen {frozen}")
    if args.estimate:
        lines = estimate(questions, digest, args.max_turns, TRANSCRIPTS / "dryrun", args.price_in, args.price_out, args.trials)
        ESTIMATE.write_text("\n".join(lines) + "\n")
        print("\n".join(lines))
        return
    if args.limit:
        questions = questions[:args.limit]
    arms = ARMS if args.arm == "both" else (args.arm,)
    if args.dry_run:
        label = "dryrun"
    else:
        base_url = args.base_url or os.environ.get("LINKMAP_AB_BASE_URL")
        model = args.model or os.environ.get("LINKMAP_AB_MODEL")
        key = (os.environ.get("LINKMAP_AB_API_KEY") or os.environ.get("AWS_BEARER_TOKEN_BEDROCK") or os.environ.get("OPENAI_API_KEY")
               or os.environ.get("ANTHROPIC_API_KEY"))
        if not (base_url and model and key):
            sys.exit("set LINKMAP_AB_BASE_URL, LINKMAP_AB_MODEL and LINKMAP_AB_API_KEY (or pass --base-url and --model), or use --dry-run")
        temperature = os.environ.get("LINKMAP_AB_TEMPERATURE", "0")
        label = re.sub(r"[^A-Za-z0-9._-]+", "_", model)
    states = plan_states(arms, args.trials, questions, label, digest)
    stale = sorted(str(path.relative_to(ROOT)) for path, state in states.values() if state == "stale")
    if stale and not args.replace_stale:
        sys.exit(f"{len(stale)} saved transcripts come from another question set or from a run before transcripts recorded the set's sha256, "
                 f"for example {stale[0]}; move them aside, or pass --replace-stale to overwrite them as the run reaches them")
    for arm in arms:
        for trial in range(1, args.trials + 1):
            counts = defaultdict(int)
            for (a, t, _), (_, state) in states.items():
                if a == arm and t == trial:
                    counts[state] += 1
            print(f"plan {arm}{'' if trial == 1 else ' trial%d' % trial}: saved {counts['done']}, to run {counts['missing'] + counts['incomplete'] + counts['stale']} "
                  f"(incomplete {counts['incomplete']}, stale {counts['stale']})", flush=True)
    rows_by_trial_by_arm = {}
    for arm in arms:
        brain = Oracle(arm) if args.dry_run else Model(base_url, model, key, args.max_tokens, float(temperature) if temperature != "" else None)
        rows_by_trial_by_arm[arm] = await run_arm(arm, questions, brain, TRANSCRIPTS / label / arm, args.trials, args.max_turns, args.python, digest)
    rows_by_arm = {arm: by_trial[1] for arm, by_trial in rows_by_trial_by_arm.items()}
    errored = sorted(str(path.relative_to(ROOT)) for path, state in plan_states(arms, args.trials, questions, label, digest).values() if state != "done")
    command = "python scripts/agent_ab_run.py " + " ".join(sys.argv[1:])
    header = [f"command: {command}",
              f"question set: evals/agent_ab/questions.jsonl, {len(questions)} questions{' (first %d)' % args.limit if args.limit else ''}, sha256 {digest}",
              f"model: {'scripted oracle, no model called (--dry-run)' if args.dry_run else model} ; endpoint: {'none' if args.dry_run else base_url}",
              "arms: graph = agent/server/server.py --toolset graph (8 fixed-Cypher tools over linkmap.rl); flat = --toolset flat (sanctions list name search, raw PSC rows for one company)",
              f"same system prompt in both arms; max tool turns {args.max_turns}; tool results cut at {TOOL_TEXT_LIMIT} characters; transcripts in results/agent_ab/{label}/<arm>/<id>.jsonl",
              "answer key: evals/agent_ab/questions.jsonl, computed by scripts/agent_ab_build_set.py from the raw register, raw GLEIF files and scripts/ownership_rules.py, never from the graph tools"]
    if args.dry_run:
        header.append("dry run: the graph oracle calls the one right tool and reads its answer off the result, so its score is the agreement between "
                      "the graph tools and the independent key; the flat oracle is a scripted list-lookup policy (direct owners, then each owner's name on the list), "
                      "not a model")
    if args.trials > 1:
        header.append(f"trials: {args.trials}; the arm blocks below are trial 1, the trials section after them covers every trial")
    lines = summarise(rows_by_arm, header)
    if args.trials > 1:
        lines += summarise_trials(rows_by_trial_by_arm, args.trials, label)
    if errored:
        lines += ["", f"incomplete: {len(errored)} transcripts ended on a model error and count as wrong above; "
                      "the same command re-runs only those and keeps every finished transcript"]
        lines += [f"  {path}" for path in errored]
    target = DRYRUN if args.dry_run else (args.summary or SUMMARY)
    if args.limit and not args.dry_run and not args.summary:
        target = ROOT / "results" / f"agent_ab_summary_{label}_first{args.limit}.txt"
    target.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--arm", choices=["graph", "flat", "both"], default="both")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--estimate", action="store_true")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--trials", type=int, default=1)
    parser.add_argument("--replace-stale", action="store_true")
    parser.add_argument("--max-turns", type=int, default=10)
    parser.add_argument("--max-tokens", type=int, default=2048)
    parser.add_argument("--base-url")
    parser.add_argument("--model")
    parser.add_argument("--questions", type=Path, default=QUESTIONS)
    parser.add_argument("--summary", type=Path)
    parser.add_argument("--price-in", type=float)
    parser.add_argument("--price-out", type=float)
    parser.add_argument("--python", default=sys.executable)
    args = parser.parse_args()
    if args.trials < 1:
        parser.error("--trials must be 1 or more")
    asyncio.run(main_async(args))


if __name__ == "__main__":
    main()
