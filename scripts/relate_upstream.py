import argparse
import json
import os
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILED = ROOT / "scripts" / "relate_upstream.json"
OUTPUT = ROOT / "results" / "relate_upstream.txt"
API = "https://api.github.com"
AUTHOR = "ashutosh887"


def get(path):
    request = urllib.request.Request(f"{API}{path}", headers={"Accept": "application/vnd.github+json", "User-Agent": "linkmap-upstream-check"})
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def linked_pulls(repo, number):
    pulls = []
    for event in get(f"/repos/{repo}/issues/{number}/timeline?per_page=100"):
        source = (event.get("source") or {}).get("issue") or {}
        if event.get("event") == "cross-referenced" and source.get("pull_request"):
            pulls.append((source["repository"]["full_name"], source["number"]))
    return list(dict.fromkeys(pulls))


def credited(repo, pull):
    for commit in get(f"/repos/{repo}/pulls/{pull}/commits?per_page=100"):
        message = commit["commit"]["message"].lower()
        if "co-authored-by:" in message and AUTHOR in message:
            return True
    return False


ORDER = ["filed", "fix posted by us", "fix open", "fix merged", "co-authored fix merged"]


def describe(entry):
    repo, number = entry["repo"], entry["number"]
    issue = get(f"/repos/{repo}/issues/{number}")
    lines = [f"{repo}#{number} [{entry['id']}] {issue['title']}",
             f"  filed by {issue['user']['login']} on {issue['created_at'][:10]}, state {issue['state']}, {issue['comments']} comment(s)"]
    status = "filed"
    if entry.get("fix_comment"):
        comment = get(f"/repos/{repo}/issues/comments/{entry['fix_comment']}")
        has_diff = "```diff" in comment["body"]
        lines.append(f"  our fix posted as a {'diff' if has_diff else 'comment'} by {comment['user']['login']} on {comment['created_at'][:10]}: {comment['html_url']}")
        status = "fix posted by us"
    if entry.get("diff_in_issue"):
        has_diff = "```diff" in issue["body"]
        lines.append(f"  our fix posted {'as a diff ' if has_diff else ''}in the issue body")
        status = "fix posted by us"
    if entry.get("test_report"):
        report = get(f"/repos/{repo}/issues/comments/{entry['test_report']}")
        lines.append(f"  our test report on the fix, by {report['user']['login']} on {report['created_at'][:10]}: {report['html_url']}")
    for pull_repo, pull_number in linked_pulls(repo, number):
        pull = get(f"/repos/{pull_repo}/pulls/{pull_number}")
        state = "merged" if pull.get("merged_at") else pull["state"]
        credit = credited(pull_repo, pull_number) if state == "merged" else False
        lines.append(f"  fix {pull_repo}#{pull_number} by {pull['user']['login']}: {state}{', co-authored by ' + AUTHOR if credit else ''}: {pull['title']}")
        rank = {"open": "fix open", "closed": status, "merged": "co-authored fix merged" if credit else "fix merged"}[state]
        if ORDER.index(rank) > ORDER.index(status):
            status = rank
    if issue["state"] == "closed" and status == "filed":
        status = "closed"
    lines.insert(1, f"  status: {status}")
    return status, lines


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    filed = json.loads(FILED.read_text())
    out = [f"Relate by Neo4j Hackathon: LinkMap. Issues filed upstream by {AUTHOR}, read from the GitHub API on {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC",
           "status: filed, fix posted by us (our diff in the issue, the route CONTRIBUTING.md names), fix open (a pull request names the issue), fix merged, co-authored fix merged (a merged commit credits the author), closed", ""]
    counts = {}
    for entry in filed:
        status, lines = describe(entry)
        counts[status] = counts.get(status, 0) + 1
        out += lines + [""]
    out.append("issues filed: " + str(len(filed)) + "; " + ", ".join(f"{name} {count}" for name, count in sorted(counts.items())))
    args.output.write_text("\n".join(out) + "\n")
    print("\n".join(out))


if __name__ == "__main__":
    main()
