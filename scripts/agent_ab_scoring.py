def pad(value):
    text = str(value).strip().upper()
    return text.zfill(8) if text.isdigit() else text


def verdict_class(value, regime):
    text = " ".join(str(value or "").lower().replace("_", " ").split())
    if not text:
        return None
    if text.startswith("not") or text in ("none", "no", "clear", "clean"):
        return "none"
    if text.startswith("possibl") or text == "possible":
        return "possible"
    if regime == "ofac" and text in ("blocked", "yes"):
        return "positive"
    if regime != "ofac" and text in ("owned or controlled", "owned", "controlled", "yes"):
        return "positive"
    return "other"


def score(key, parsed):
    if not isinstance(parsed, dict) or "answer" not in parsed:
        return False
    answer = parsed["answer"]
    kind = key["kind"]
    try:
        if kind == "verdict":
            return verdict_class(answer, key["regime"]) == verdict_class(key["value"], key["regime"])
        if kind == "band":
            return abs(float(answer["lo_pct"]) - key["lo_pct"]) <= key["tolerance"] and abs(float(answer["hi_pct"]) - key["hi_pct"]) <= key["tolerance"]
        if kind == "set":
            if isinstance(answer, str):
                answer = [] if answer.strip().lower() in ("", "none", "[]") else [answer]
            return {pad(item) for item in answer} == {pad(item) for item in key["value"]}
    except (TypeError, ValueError, KeyError, AttributeError):
        return False
    return False
