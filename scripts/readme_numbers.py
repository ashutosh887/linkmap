import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
README = ROOT / "README.md"
DOCS = ROOT / "docs"
LINK_TARGET = re.compile(r"\]\([^)\s]*\)")
OUTPUT = RESULTS / "readme_numbers.json"

DOB = "company-and-dob-matched-person-blockers"
ALL = r"\[all-blockers\]"

CHECKS = [
    {
        "name": "OFAC 50% rule: blocked, on no list, found by a list lookup",
        "source": "ofac50_counts.txt",
        "values": {
            "blocked": rf"^{DOB} confirmed \(lo>=50\): (\d+)$",
            "listed": rf"^{DOB} confirmed and directly listed: (\d+)$",
            "no_list": rf"^{DOB} confirmed, blocked but on no list: (\d+)$",
            "company_blocked": r"^company-blockers-only confirmed \(lo>=50\): (\d+)$",
            "company_listed": r"^company-blockers-only confirmed and directly listed: (\d+)$",
        },
        "claims": [
            "{blocked} UK companies are blocked under the OFAC 50% rule. {no_list} of them are on no list, so a list lookup finds {listed} (`results/ofac50_counts.txt`)",
            "| UK companies blocked under the OFAC 50% rule | {blocked}, of which a list lookup finds {listed} (through listed companies only: {company_blocked}, of which {company_listed}) |",
            "A list lookup finds {listed} of the {blocked} because those {listed} are listed themselves. The other {no_list} are blocked and on no list.",
        ],
    },
    {
        "name": "Agent A/B, DeepSeek V3.2",
        "source": "agent_ab_summary_deepseek-v3.2.txt",
        "values": {
            "graph": r"^arm graph: (\d+) of 60 correct",
            "flat": r"^arm flat: (\d+) of 60 correct",
            "graph_cited": r"^arm graph:[\s\S]*?answers with citations (\d+)",
            "flat_cited": r"^arm flat:[\s\S]*?answers with citations (\d+)",
        },
        "claims": [
            "| All 60 questions | **{graph}** | {flat} |",
            "| Answers citing a source | {graph_cited} | {flat_cited} |",
            "(DeepSeek V3.2 on Amazon Bedrock, see [The A/B](#the-ab-one-model-with-and-without-linkmaps-graph-tools)) | {graph} against {flat} |",
        ],
    },
    {
        "name": "Agent A/B, GLM-5",
        "source": "agent_ab_summary_glm-5.txt",
        "values": {
            "graph": r"^arm graph: (\d+) of 60 correct",
            "flat": r"^arm flat: (\d+) of 60 correct",
            "graph_cited": r"^arm graph:[\s\S]*?answers with citations (\d+)",
            "flat_cited": r"^arm flat:[\s\S]*?answers with citations (\d+)",
        },
        "claims": [
            "| **{graph}** | {flat} |\n",
            "| {graph_cited} | {flat_cited} |\n",
            "| The same with GLM-5 on Amazon Bedrock | {graph} against {flat} |",
        ],
    },
    {
        "name": "Agent A/B headline sentence",
        "source": "agent_ab_summary_deepseek-v3.2.txt",
        "also": "agent_ab_summary_glm-5.txt",
        "values": {
            "deepseek": r"^arm graph: (\d+) of 60 correct",
            "deepseek_flat": r"^arm flat: (\d+) of 60 correct",
        },
        "also_values": {
            "glm": r"^arm graph: (\d+) of 60 correct",
            "glm_flat": r"^arm flat: (\d+) of 60 correct",
        },
        "claims": [
            "answered {deepseek} and {glm} right with LinkMap's eight graph tools",
        ],
        "claims_if_different": ["they answered {deepseek_flat} and {glm_flat}."],
        "different": [("deepseek_flat", "glm_flat")],
        "claims_if_same": ["both answered {deepseek_flat}."],
    },
    {
        "name": "Agent A/B intervals and paired tests",
        "source": "agent_ab_stats.txt",
        "values": {
            "ds_g_lo": r"DeepSeek V3\.2 [\s\S]*?All 60 questions \(60\)\n\s+with the graph \d+ of 60 \([\d.]+%\), 95% CI ([\d.]+%)",
            "ds_g_hi": r"DeepSeek V3\.2 [\s\S]*?All 60 questions \(60\)\n\s+with the graph \d+ of 60 \([\d.]+%\), 95% CI [\d.]+% to ([\d.]+%)",
            "ds_f_lo": r"DeepSeek V3\.2 [\s\S]*?All 60 questions \(60\)\n.*\n\s+without it\s+\d+ of 60 \([\d.]+%\), 95% CI ([\d.]+%)",
            "ds_f_hi": r"DeepSeek V3\.2 [\s\S]*?All 60 questions \(60\)\n.*\n\s+without it\s+\d+ of 60 \([\d.]+%\), 95% CI [\d.]+% to ([\d.]+%)",
            "ds_b": r"DeepSeek V3\.2 [\s\S]*?All 60 questions \(60\)\n.*\n.*\n\s+paired: graph only (\d+)",
            "ds_c": r"DeepSeek V3\.2 [\s\S]*?All 60 questions \(60\)\n.*\n.*\n\s+paired: graph only \d+, flat only (\d+)",
            "ds_p": r"DeepSeek V3\.2 [\s\S]*?All 60 questions \(60\)\n.*\n.*\n.*exact McNemar p = ([\d.]+)",
            "glm_g_lo": r"GLM-5 [\s\S]*?All 60 questions \(60\)\n\s+with the graph \d+ of 60 \([\d.]+%\), 95% CI ([\d.]+%)",
            "glm_g_hi": r"GLM-5 [\s\S]*?All 60 questions \(60\)\n\s+with the graph \d+ of 60 \([\d.]+%\), 95% CI [\d.]+% to ([\d.]+%)",
            "glm_f_lo": r"GLM-5 [\s\S]*?All 60 questions \(60\)\n.*\n\s+without it\s+\d+ of 60 \([\d.]+%\), 95% CI ([\d.]+%)",
            "glm_f_hi": r"GLM-5 [\s\S]*?All 60 questions \(60\)\n.*\n\s+without it\s+\d+ of 60 \([\d.]+%\), 95% CI [\d.]+% to ([\d.]+%)",
            "glm_b": r"GLM-5 [\s\S]*?All 60 questions \(60\)\n.*\n.*\n\s+paired: graph only (\d+)",
            "glm_c": r"GLM-5 [\s\S]*?All 60 questions \(60\)\n.*\n.*\n\s+paired: graph only \d+, flat only (\d+)",
            "glm_p": r"GLM-5 [\s\S]*?All 60 questions \(60\)\n.*\n.*\n.*exact McNemar p = ([\d.]+)",
        },
        "claims": [
            "| 95% interval for all 60 (Wilson) | {ds_g_lo} to {ds_g_hi} | {ds_f_lo} to {ds_f_hi} | {glm_g_lo} to {glm_g_hi} | {glm_f_lo} to {glm_f_hi} |",
            "DeepSeek V3.2 got {ds_b} questions right that it got wrong without it, and none the other way (exact McNemar p = {ds_p}); GLM-5 got {glm_b} against {glm_c} (p = {glm_p})",
        ],
        "zero": ["ds_c"],
    },
    {
        "name": "OFAC and UK tests disagree",
        "source": "sanctions_verdict_counts.txt",
        "values": {
            "verdicts": rf"^{ALL} companies with a verdict under either regime: (\d+)$",
            "ofac_not_uk": rf"^{ALL} OFAC blocked and UK not owned or controlled: (\d+)$",
            "both": rf"^{ALL} OFAC blocked and UK owned or controlled: (\d+)$",
            "uk_only": rf"^{ALL} UK owned or controlled and OFAC not blocked: (\d+)$",
            "company_ofac_not_uk": r"^\[company-blockers-only\] OFAC blocked and UK not owned or controlled: (\d+)$",
        },
        "claims": [
            "| {ofac_not_uk} of {verdicts} ({company_ofac_not_uk} of {ofac_not_uk} counting listed companies only) |",
            "{verdicts} companies have a verdict under OFAC or the UK test: {ofac_not_uk} OFAC blocked and not owned or controlled under the UK test, {both} both, {uk_only} UK only",
        ],
    },
    {
        "name": "Three regimes",
        "source": "four_regime_counts.txt",
        "values": {
            "any": rf"^{ALL} companies with a verdict under at least one regime: (\d+)$",
            "ofac": rf"^{ALL} OFAC blocked: (\d+);",
            "uk": rf"^{ALL} UK owned or controlled: (\d+);",
            "eu": rf"^{ALL} EU owned or controlled: (\d+);",
            "eu_only": rf"^{ALL} EU owned or controlled with no verdict under OFAC, UK or UN: (\d+)$",
            "disagree": rf"^{ALL} all four regimes settled: (\d+); regimes disagree: (\d+)$",
            "ofac_only": rf"^{ALL}\s+1000: (\d+)$",
            "ofac_uk": rf"^{ALL}\s+1100: (\d+)$",
            "uk_only": rf"^{ALL}\s+0100: (\d+)$",
            "eu_pattern": rf"^{ALL}\s+0010: (\d+)$",
            "uk_eu": rf"^{ALL}\s+0110: (\d+)$",
            "all_three": rf"^{ALL}\s+1110: (\d+)$",
            "ofac_eu": rf"^{ALL}\s+1010: (\d+)$",
        },
        "claims": [
            "| UK companies owned or controlled under the EU test with no OFAC or UK verdict | {eu_only} |",
            "{any} companies have a verdict under at least one of OFAC, UK and EU: {ofac} OFAC blocked, {uk} UK owned or controlled, {eu} EU owned or controlled. {all_three} have a verdict under all three",
            "{any} UK companies have a verdict under the OFAC, UK or EU rule, and all three reach only {all_three} of them: {ofac_only} are blocked under OFAC only, {ofac_uk} under OFAC and the UK test, {uk_only} under the UK test only, {eu_pattern} under the EU test only, {uk_eu} under the UK and EU tests, {ofac_eu} under OFAC and the EU test, and {all_three} under all three.",
        ],
        "zero": ["disagree"],
    },
    {
        "name": "UK companies in the store",
        "source": "graph_counts.txt",
        "values": {"companies": r"^nodes Company: (\d+)$", "external": r"^nodes Company external=true: (\d+)$"},
        "claims": [
            "On the 8 Dec build, {external} of {companies} Company nodes were foreign or unresolved owners",
        ],
    },
    {
        "name": "UK companies in the store in use",
        "source": "schema_counts.json",
        "values": {"companies": r'"Company": (\d+),', "owns": r'"OWNS": (\d+),'},
        "claims": [
            "| Company | {companies} | `OWNS` (with `shares_lo`, `shares_hi`) | {owns} |",
            "Search any of the {companies} UK companies from the home page (`results/schema_counts.json`)",
            "The whole UK graph ({companies} companies)",
        ],
    },
    {
        "name": "LEI entities with a listed parent",
        "source": "global_listed_parent_counts.txt",
        "values": {"entities": r"^entities with a listed parent: (\d+) \(outside GB: (\d+)\)$"},
        "claims": ["| {entities}, {entities_2} of them outside the UK |"],
    },
    {
        "name": "Hold-out on 500 declarations",
        "source": "eval_results.txt",
        "values": {
            "confirmed": r"^LinkMap confirmed \(eff_lo >= 25\): (\d+) \(([\d.]+)%\)$",
            "overlap": r"^LinkMap computed band overlaps declared band: (\d+) \(([\d.]+)%\)$",
        },
        "claims": [
            "| {confirmed} of 500 ({confirmed_2}%) |",
            "| {overlap} of 500 ({overlap_2}%) |",
        ],
    },
    {
        "name": "Usefulness",
        "source": "usefulness.txt",
        "values": {
            "population": r"^Results \(N = (\d+)\)$",
            "confirmed": r"^Named natural person, confirmed \(eff_lo >= 25\): (\d+) \(([\d.]+)%\)$",
        },
        "claims": [
            "| {confirmed} of {population} ({confirmed_2}%) |",
            "For {population} UK companies, the Companies House page lists only other companies as owners.",
            "names a person holding 25% or more, confirmed, for {confirmed} of them",
        ],
    },
    {
        "name": "Person match hand-check",
        "source": "hand_check_stats.txt",
        "values": {
            "rows": r"^rows checked: (\d+)$",
            "stand": r"^stand as matches to review: (\d+) of \d+ \(([\d.]+)%\)$",
            "low": r"^95% Wilson interval: (\d+)% to \d+%$",
            "high": r"^95% Wilson interval: \d+% to (\d+)%$",
        },
        "claims": [
            "Of {rows} kept matches checked by hand against the list text, {stand} stand, {stand_2}% with a 95% interval of {low}% to {high}%",
        ],
    },
    {
        "name": "The lists never name owned or controlled companies",
        "source": "list_catchup.txt",
        "values": {
            "reached": r"^companies owned or controlled from the day of a UK designation, not the day before: (\d+)$",
            "named": r"^named by the UK list on the day or later: (\d+)$",
            "never": r"^never named by the UK list: (\d+)$",
            "still": r"^never named by the UK list and still owned or controlled today: (\d+)$",
            "years": r"^never named: median days since the designation: \d+ \(([\d.]+) years\)$",
        },
        "claims": [
            "Since 2021, UK designations have reached {reached} UK companies through their owners. The UK list has named {named} of them. The other {never} are still unnamed a median {years} years later, and {still} of those are still owned or controlled today",
        ],
    },
    {
        "name": "Direct-owner screen against the chain",
        "source": "direct_owner_screen.txt",
        "values": {
            "no_list": r"^OFAC blocked, on no list: (\d+)$",
            "direct": r"^on no list, a listed party among its direct owners \(a direct-owner screen catches it\): (\d+)$",
            "chained": r"^on no list, found only through a chain of companies: (\d+)$",
        },
        "claims": [
            "A listed party is among the direct owners of {direct} of those {no_list}, so a screen of each company's direct owners would flag them too. The other {chained} are found only through a chain of companies",
        ],
    },
    {
        "name": "Memo timing",
        "source": "memo_timing.txt",
        "values": {"median": r"^full_memo_median_ms: ([\d.]+)$"},
        "claims": ["| {median} ms |"],
    },
    {
        "name": "Store size",
        "source": "store_info.json",
        "values": {"bytes": r'"bytes": (\d+)'},
        "claims": ["| Store size | {bytes} bytes |"],
    },
    {
        "name": "GLEIF parents missing from the PSC chain",
        "source": "gleif_layer_counts.txt",
        "values": {"absent": r"^matched UK LEIs with at least one GLEIF parent absent from their PSC chain .*: (\d+)$"},
        "claims": ["that their PSC chain does not show | {absent} |"],
    },
    {
        "name": "Rule fixtures",
        "source": "ofac_faq401_check.txt",
        "values": {
            "cases": r"^cases: (\d+); expected verdicts: (\d+)$",
            "python_wrong": r"^python disagreements with the sources: (\d+)$",
            "cypher_wrong": r"^cypher disagreements with the sources: (\d+)$",
        },
        "claims": ["{cases} hand-made trees from OFAC, OFSI and EU guidance, Python and Cypher | {cases_2} of {cases_2} expected verdicts |"],
        "zero": ["python_wrong", "cypher_wrong"],
    },
    {
        "name": "OFAC FAQ 401 worked examples",
        "source": "ofac_faq401_text_check.txt",
        "values": {"examples": r"^examples on the page: (\d+)$", "mismatches": r"^mismatches: (\d+)$"},
        "claims": ["stakes and verdicts | {examples} of {examples} |"],
        "zero": ["mismatches"],
    },
    {
        "name": "Independent walk",
        "source": "independent_walk.txt",
        "values": {"agree": r"^total agree: (\d+) of (\d+)$"},
        "claims": ["| Independent plain-Python walk agrees with the store | {agree} of {agree_2} companies |"],
        "equal": [("agree", "agree_2")],
    },
    {
        "name": "Web parity, UK",
        "source": "web_api_parity.txt",
        "values": {
            "random": r"^memos identical, random sample: (\d+)/(\d+)$",
            "verdict": r"^memos identical, companies with an OFAC, UK or EU verdict .*: (\d+)/(\d+)$",
            "loops": r"^memos identical, every company in an ownership loop .*: (\d+)/(\d+)$",
        },
        "claims": ["| {random} of {random_2} random, {verdict} of {verdict_2} with a verdict, {loops} of {loops_2} in an ownership loop |"],
        "equal": [("random", "random_2"), ("verdict", "verdict_2"), ("loops", "loops_2")],
    },
    {
        "name": "Live Companies House hand-check",
        "source": "handcheck_live.txt",
        "values": {"standing": r"^(\d+) of (\d+) still standing$"},
        "claims": ["| Chains still standing on the live Companies House pages (the country guard now marks the list match behind 18 of them as a lead) | {standing} of {standing_2} |"],
        "equal": [("standing", "standing_2")],
    },
    {
        "name": "Latvian, Estonian and Slovak page memos",
        "source": "lv_web_parity.txt",
        "values": {
            "lv": r"^memos identical, random sample .*: (\d+)/(\d+),",
            "lv_verdict": r"^memos identical, companies with a verdict under some regime .*: (\d+)/(\d+)$",
        },
        "extra": [
            ("ee_web_parity.txt", {
                "ee": r"^memos identical, random sample .*: (\d+)/(\d+),",
                "ee_verdict": r"^memos identical, companies with a verdict under some regime .*: (\d+)/(\d+)$",
            }),
            ("sk_web_parity.txt", {
                "sk": r"^memos identical, random sample .*: (\d+)/(\d+),",
                "sk_verdict": r"^memos identical, companies with a verdict under some regime .*: (\d+)/(\d+)$",
            }),
        ],
        "claims": ["| {lv} and {lv_verdict}, {ee} and {ee_verdict}, {sk} and {sk_verdict}, all equal |"],
        "equal": [("lv", "lv_2"), ("lv_verdict", "lv_verdict_2"), ("ee", "ee_2"), ("ee_verdict", "ee_verdict_2"), ("sk", "sk_2"), ("sk_verdict", "sk_verdict_2")],
    },
    {
        "name": "Browser LEI memo parity",
        "source": "global_parity.txt",
        "values": {"all": r"^all: (\d+)/(\d+) equal; mismatches: (\d+)$"},
        "claims": ["| Browser LEI memo against the CLI | {all} of {all_2} |"],
        "zero": ["all_3"],
    },
    {
        "name": "Cross-border links",
        "source": "crossborder_chains.txt",
        "values": {
            "links": r"links kept \(number in register and name agrees, one per owner and company pair\): (\d+)$",
            "held": r"distinct companies held through a cross-border link .*: (\d+)$",
            "two": r"chains crossing two borders .*: (\d+)$",
        },
        "claims": ["| {links}; {held} companies held through one; {two} chains cross two borders |"],
    },
    {
        "name": "Public contracts",
        "source": "contracts_counts.txt",
        "values": {
            "awards": r"^\[all\] all awards: awards (\d+),",
            "verdict_awards": r"^\[all-blockers\] any verdict: awards (\d+)$",
            "outside": r"^INCOMPLETE, the controlling chain ends at a company registered outside the UK \(headline\): awards (\d+), unique suppliers (\d+),",
        },
        "claims": [
            "| {verdict_awards} of {awards} |",
            "| {outside} awards to {outside_2} companies |",
        ],
    },
    {
        "name": "INCOMPLETE",
        "source": "incomplete_counts.txt",
        "values": {"incomplete": r"^companies INCOMPLETE, branch or root rule: (\d+) \(([\d.]+)%\)$"},
        "claims": ["| Companies labelled INCOMPLETE | {incomplete} ({incomplete_2}%) |"],
    },
    {
        "name": "INCOMPLETE parity",
        "source": "incomplete_parity.txt",
        "values": {"agree": r"^One designation away .*CLI and web identical: (\d+)/(\d+)$"},
        "claims": ["CLI and page identical | {agree} of {agree_2} |"],
        "equal": [("agree", "agree_2")],
    },
    {
        "name": "One designation away",
        "source": "one_away_counts.txt",
        "values": {"shown": r"^companies whose memo shows a One designation away section: (\d+) \(([\d.]+)%\)$"},
        "claims": ["| Companies with a One designation away section | {shown} ({shown_2}%) |"],
    },
    {
        "name": "Ownership loops",
        "source": "ownership_rings.txt",
        "values": {"loops": r"^loops in all: (\d+), on (\d+) distinct companies$"},
        "claims": ["| Ownership loops to review | {loops} on {loops_2} companies |"],
    },
    {
        "name": "Designation what-if",
        "source": "what_if_check.txt",
        "values": {"agree": r"^agree with a clean rollback: (\d+) of (\d+)$"},
        "claims": ["clean rollback | {agree} of {agree_2} top parties |"],
        "equal": [("agree", "agree_2")],
    },
    {
        "name": "Portfolio screening",
        "source": "portfolio_check.txt",
        "values": {"equal": r"^verdicts equal: (\d+) of (\d+)$"},
        "claims": ["| Portfolio screening, page against CLI | {equal} of {equal_2} |"],
        "equal": [("equal", "equal_2")],
    },
    {
        "name": "Cypher gate",
        "source": "cypher_gate.txt",
        "values": {"passed": r"^(\d+) of (\d+) passed$"},
        "claims": ["| Cypher gate, statements and recipes | {passed} of {passed_2} |"],
        "equal": [("passed", "passed_2")],
    },
    {
        "name": "Agent pack recipes",
        "source": "agent_pack_check.txt",
        "values": {"passed": r"^(\d+) of (\d+) passed$"},
        "claims": ["| Agent pack recipes | {passed} of {passed_2} |"],
        "equal": [("passed", "passed_2")],
    },
    {
        "name": "Saved Neo4j Browser queries",
        "source": "saved_queries_check.txt",
        "values": {"passed": r"^passed: (\d+) of (\d+) runnable queries$"},
        "claims": ["| {passed} of {passed_2} runnable |"],
        "equal": [("passed", "passed_2")],
    },
    {
        "name": "Differential statements",
        "source": "diff_summary.txt",
        "values": {"statements": r"^statements run across the engines in all: (\d+)$"},
        "claims": ["| {statements}, finding 13 undocumented Relate 1.5.0 issues |"],
    },
    {
        "name": "Hybrid name search",
        "source": "hybrid_search_eval.txt",
        "values": {
            "full_text": r"^current: three full-text lists fused in Python .*\n\s+top-1 ([\d.]+)%",
            "hybrid": r"^new: SEARCH \.\.\. COMBINE \(full-text fuzzy, vector\) USING WRRF .*\n\s+top-1 ([\d.]+)%",
        },
        "claims": ["| {hybrid}% against {full_text}% |"],
    },
    {
        "name": "Browser name search",
        "source": "name_search_eval.txt",
        "values": {
            "prefix": r"^before: prefix only \(typed search and Enter\)\n\s+overall recall@1 ([\d.]+)%",
            "hybrid": r"^after: prefix, fuzzy RRF fallback \(shipped path\)\n\s+overall recall@1 ([\d.]+)%",
        },
        "claims": ["| {hybrid}% against {prefix}% |"],
    },
    {
        "name": "Live site timing",
        "source": "web_api_timing.txt",
        "values": {
            "cold": r"^cold: navigation to first memo on screen, ms: (\d+)",
            "engine": r"^engine load \(wasm instantiate\), ms: (\d+)$",
            "wasm": r"^memo query time in WASM, ms: median ([\d.]+),",
        },
        "claims": [
            "| {cold} ms (engine load {engine} ms) |",
            "| Memo statements in the browser's WASM engine, median | {wasm} ms |",
        ],
    },
    {
        "name": "Console checks",
        "source": "console_check.txt",
        "values": {"failed": r"^(\d+) failed$"},
        "claims": ["| Console checks | every check passes, {failed} failed |"],
        "zero": ["failed"],
    },
    {
        "name": "Link check",
        "source": "web_link_check.txt",
        "values": {"links": r"^(\d+) of (\d+) linked repo paths and routes exist$"},
        "claims": ["| Linked repo paths and routes that exist | {links} of {links_2} |"],
        "equal": [("links", "links_2")],
    },
    {
        "name": "Extension store",
        "source": "extension_counts.txt",
        "values": {"verdict": r"^verdict: (\w+)$"},
        "claims": ["| Extension store against the reference build | verdict {verdict} |"],
    },
    {
        "name": "Live interaction check",
        "source": "web_interaction_check_live.txt",
        "values": {"passed": r"^(\d+) of (\d+) passed$", "failed": r"^(\d+) failed$"},
        "claims": ["at 390 and 1280 px | {passed} of {passed_2} passed |"],
        "zero": ["failed"],
    },
    {
        "name": "Lighthouse on /",
        "source": "lighthouse.txt",
        "values": {
            "performance": r"^/ \{'performance': (\d+)",
            "accessibility": r"^/ \{.*'accessibility': (\d+)",
            "best_practices": r"^/ \{.*'best-practices': (\d+)",
            "seo": r"^/ \{.*'seo': (\d+)",
        },
        "claims": ["(performance, accessibility, best practices, SEO) | {performance}, {accessibility}, {best_practices}, {seo} |"],
    },
    {
        "name": "Ended-stake parity",
        "source": "ceased_chain_parity.txt",
        "values": {"agree": r"^agreeing: (\d+) of (\d+)$"},
        "claims": [
            "| Owners on the designation date, page against CLI, every company whose chain crosses an ended stake | {agree} of {agree_2} |",
            "For every one of the {agree_2} companies whose chain crosses an ended stake, the page and the CLI give the same owners on the designation date: {agree} of {agree_2}",
        ],
    },
    {
        "name": "Set a record aside",
        "source": "setaside_check.txt",
        "values": {"agree": r"^agreeing: (\d+) of (\d+)$"},
        "claims": ["against the support set | {agree} of {agree_2} blocked companies |", "({agree} of {agree_2}, `scripts/setaside_check.mjs`"],
    },
    {
        "name": "Memo plans",
        "source": "memo_plans.txt",
        "values": {"explain": r"EXPLAIN returned a plan: (\d+) of (\d+);", "profile": r"PROFILE returned a profiled plan: (\d+) of (\d+)$"},
        "claims": ["run in the page | {profile} of {profile_2} |", "{explain} of {explain_2} statements on three companies return a plan and a profile"],
        "equal": [("explain", "profile")],
    },
    {
        "name": "SQL baseline",
        "source": "sql_baseline.txt",
        "values": {
            "relate": r"^relate: blocked \(lo >= 50\) (\d+), hi >= 50 (\d+);",
            "sqlite_unrolled": r"^sqlite unrolled .*: blocked (\d+), hi >= 50 (\d+), same ids as relate: True$",
            "sqlite_fixpoint": r"^sqlite fixpoint .*: blocked (\d+), hi >= 50 (\d+), same ids as relate: True$",
            "duckdb_unrolled": r"^duckdb unrolled .*: blocked (\d+), hi >= 50 (\d+), same ids as relate: True$",
            "duckdb_key": r"^duckdb USING KEY .*: blocked (\d+), hi >= 50 (\d+), same ids as relate: True$",
        },
        "claims": [
            "| {relate} blocked in every SQL form, the same companies as Relate |",
            "SQLite and DuckDB find the same {relate} blocked companies and the same {relate_2} at an upper bound of 50% or more as Relate",
        ],
        "equal": [("relate", "sqlite_unrolled"), ("relate", "sqlite_fixpoint"), ("relate", "duckdb_unrolled"), ("relate", "duckdb_key")],
    },
    {
        "name": "Mutation test",
        "source": "mutation_check.txt",
        "values": {
            "agree": r"^Relate and the independent walk agree on (\d+) of (\d+) controls and mutants",
            "bound": r"^of the (\d+) that disagree, (\d+) match exactly when the walk is cut",
            "unexplained": r"unexplained: (\d+)$",
        },
        "claims": [
            "| {agree} of {agree_2}; the other {bound} sit deeper than the statement's 6 hops |",
            "They agree on {agree} of {agree_2} controls and mutants. All {bound} others",
            "and cut to the same bound the walk agrees on all {bound_2} (`results/mutation_check.txt`)",
        ],
        "zero": ["unexplained"],
        "equal": [("bound", "bound_2")],
    },
    {
        "name": "Citation check",
        "source": "citecheck.txt",
        "values": {
            "graph": r"^  with LinkMap \(graph\), both models: cited (\d+), resolves (\d+), says what was claimed (\d+) \(([\d.]+)%\)",
            "flat": r"^  without LinkMap \(flat\), both models: cited (\d+), resolves (\d+), says what was claimed (\d+) \(([\d.]+)%\)",
        },
        "claims": [
            "With LinkMap, both models cited {graph} records: {graph_2} resolve and {graph_3} say what was claimed ({graph_4}%). Without it, {flat}: {flat_2} resolve and {flat_3} say what was claimed ({flat_4}%).",
        ],
    },
]


def without_link_targets(text):
    return LINK_TARGET.sub("]()", text)


def read_docs(readme, docs):
    paths = [readme] + sorted(docs.glob("*.md")) if docs.is_dir() else [readme]
    return without_link_targets("\n".join(path.read_text() for path in paths)), paths


def number(text):
    if re.fullmatch(r"\d+", text) and len(text) > 3:
        return f"{int(text):,}"
    return text


def extract(text, pattern):
    found = re.search(pattern, text, re.MULTILINE)
    if not found:
        return None
    return list(found.groups())


def read_values(source, patterns, problems, name):
    path = RESULTS / source
    if not path.exists():
        problems.append(f"{name}: results/{source} is missing")
        return {}
    text = path.read_text()
    values = {}
    for key, pattern in patterns.items():
        groups = extract(text, pattern)
        if groups is None:
            problems.append(f"{name}: results/{source} has no line matching {pattern!r}")
            continue
        for index, group in enumerate(groups):
            values[key if index == 0 else f"{key}_{index + 1}"] = group
    return values


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--readme", type=Path, default=README)
    parser.add_argument("--docs", type=Path, default=DOCS)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    readme, read = read_docs(args.readme, args.docs)
    problems = []
    report = []
    claims_checked = 0
    for check in CHECKS:
        name = check["name"]
        raw = read_values(check["source"], check["values"], problems, name)
        sources = [f"results/{check['source']}"]
        if "also" in check:
            raw.update(read_values(check["also"], check["also_values"], problems, name))
            sources.append(f"results/{check['also']}")
        for extra_source, extra_values in check.get("extra", []):
            raw.update(read_values(extra_source, extra_values, problems, name))
            sources.append(f"results/{extra_source}")
        for key in check.get("zero", []):
            if key in raw and raw[key] != "0":
                problems.append(f"{name}: {key} is {raw[key]} in {', '.join(sources)}, the README and docs/ state none")
        claims = list(check["claims"])
        for left, right in check.get("different", []):
            if left in raw and right in raw:
                claims += check["claims_if_same"] if raw[left] == raw[right] else check["claims_if_different"]
        for left, right in check.get("equal", []):
            if left in raw and right in raw:
                if raw[left] == raw[right]:
                    claims += check.get("claims_if_equal", [])
                else:
                    problems.append(f"{name}: {left} {raw[left]} and {right} {raw[right]} differ in {', '.join(sources)}, the README and docs/ state they are equal")
        shown = {key: number(value) for key, value in raw.items()}
        results = []
        for claim in claims:
            try:
                text = claim.format(**shown)
            except KeyError as missing:
                problems.append(f"{name}: no value for {missing} in {', '.join(sources)}")
                continue
            claims_checked += 1
            present = without_link_targets(text) in readme
            results.append({"readme_text": text, "in_readme": present})
            if not present:
                problems.append(f"{name}: neither the README nor docs/ says {text.strip()!r} ({', '.join(sources)})")
        report.append({"name": name, "sources": sources, "values": raw, "claims": results})
    files = [str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path) for path in read]
    summary = {"checks": len(CHECKS), "claims": claims_checked, "files": files, "disagreements": problems, "numbers": report}
    args.output.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(CHECKS)} checks, {claims_checked} statements in README.md and {len(read) - 1} docs/ files read against results/")
    for problem in problems:
        print(f"DISAGREE {problem}")
    print(f"{len(problems)} disagreements")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
