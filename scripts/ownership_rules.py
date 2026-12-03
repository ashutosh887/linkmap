from collections import defaultdict

EXCLUSIVE_LOWER_BOUNDS = (25, 50)
EPSILON = 0.0001


def adjusted_lo(edge):
    lo, hi = edge["shares_lo"], edge["shares_hi"]
    return lo + EPSILON if lo in EXCLUSIVE_LOWER_BOUNDS and hi > lo else float(lo)


def cap(value):
    return 100.0 if value > 100 else value


def index_edges(edges):
    owners_of = defaultdict(list)
    for edge in edges:
        owners_of[edge["owned"]].append(edge)
    return owners_of


def has_shares(edge):
    return edge.get("shares_lo") is not None and edge.get("shares_hi") is not None


def share(edge, bound):
    return edge["shares_lo"] if bound == "lo" else edge["shares_hi"]


def eu_control(edge):
    return edge.get("appoints") == 1 or edge.get("influence") == 1 or (edge.get("voting_lo") or 0) >= 50


def uk_control(edge):
    return eu_control(edge)


def uk_majority_stake(edge):
    return edge.get("appoints") == 1 or (edge.get("voting_lo") or 0) >= 50


def aggregate_fixpoint(owners_of, seeds, bound, control_counts):
    blocked = set(seeds)
    changed = True
    while changed:
        changed = False
        for owned, owner_edges in owners_of.items():
            if owned in blocked:
                continue
            total = sum(share(e, bound) for e in owner_edges if e["owner"] in blocked and has_shares(e))
            controlled = control_counts and any(e["owner"] in blocked and eu_control(e) for e in owner_edges)
            if total >= 50 or controlled:
                blocked.add(owned)
                changed = True
    return blocked


def aggregate_rule(edges, seeds, control_counts):
    owners_of = index_edges(edges)
    blocked_lo = aggregate_fixpoint(owners_of, seeds, "lo", control_counts)
    blocked_hi = aggregate_fixpoint(owners_of, seeds, "hi", control_counts) | blocked_lo
    results = {}
    for owned, owner_edges in owners_of.items():
        stakes = [e for e in owner_edges if e["owner"] in blocked_hi and has_shares(e)]
        controls = [e for e in owner_edges if e["owner"] in blocked_lo and eu_control(e)] if control_counts else []
        if not stakes and not controls:
            continue
        lo = cap(sum(e["shares_lo"] for e in stakes if e["owner"] in blocked_lo))
        hi = cap(sum(e["shares_hi"] for e in stakes))
        results[owned] = {"lo_pct": lo, "hi_pct": hi, "controlled": bool(controls),
                          "blockers": sorted({e["owner"] for e in stakes} | {e["owner"] for e in controls})}
    return results, blocked_lo, blocked_hi


def ofac(edges, seeds):
    results, blocked_lo, blocked_hi = aggregate_rule(edges, seeds, control_counts=False)
    verdicts = {}
    for owned, row in results.items():
        verdict = "blocked" if row["lo_pct"] >= 50 else "possible" if row["hi_pct"] >= 50 else "none"
        verdicts[owned] = dict(row, verdict=verdict)
    return verdicts


def eu(edges, seeds):
    results, _, _ = aggregate_rule(edges, seeds, control_counts=True)
    verdicts = {}
    for owned, row in results.items():
        if row["lo_pct"] >= 50 or row["controlled"]:
            verdict = "owned or controlled"
        elif row["hi_pct"] >= 50:
            verdict = "possible"
        else:
            verdict = "none"
        verdicts[owned] = dict(row, verdict=verdict)
    return verdicts


def uk_holding_set(owners_of, person, bound):
    held = {person}
    changed = True
    while changed:
        changed = False
        for owned, owner_edges in owners_of.items():
            if owned in held:
                continue
            total = sum(adjusted_lo(e) if bound == "lo" else e["shares_hi"]
                        for e in owner_edges if e["owner"] in held and has_shares(e))
            majority = any(e["owner"] in held and uk_majority_stake(e) for e in owner_edges)
            if total > 50 or majority:
                held.add(owned)
                changed = True
    return held


def uk(edges, seeds):
    owners_of = index_edges(edges)
    per_company = defaultdict(list)
    for person in sorted(seeds):
        held_lo = uk_holding_set(owners_of, person, "lo")
        held_hi = uk_holding_set(owners_of, person, "hi") | held_lo
        for owned, owner_edges in owners_of.items():
            stakes = [e for e in owner_edges if e["owner"] in held_hi and has_shares(e)]
            controls = [e for e in owner_edges if e["owner"] in held_lo and uk_control(e)]
            if not stakes and not controls:
                continue
            lo = cap(sum(adjusted_lo(e) for e in stakes if e["owner"] in held_lo))
            hi = cap(sum(e["shares_hi"] for e in stakes))
            per_company[owned].append({"person": person, "lo_pct": lo, "hi_pct": hi, "owned": lo > 50,
                                       "possible": hi > 50, "controls": bool(controls)})
    verdicts = {}
    for owned, holdings in per_company.items():
        if any(h["owned"] or h["controls"] for h in holdings):
            verdict = "owned or controlled"
        elif any(h["possible"] for h in holdings):
            verdict = "possible"
        else:
            verdict = "none"
        verdicts[owned] = {"verdict": verdict, "holdings": holdings}
    return verdicts
