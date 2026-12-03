import re

SEQUENCE = "123456789"
NON_ALPHANUMERIC = re.compile(r"[^0-9A-Z]")


def is_placeholder(raw):
    compact = NON_ALPHANUMERIC.sub("", raw.strip().upper())
    if not compact or not any(character.isdigit() for character in compact):
        return True
    if not compact.isdigit():
        return False
    significant = compact.lstrip("0")
    return len(significant) <= 1 or (len(significant) >= 4 and SEQUENCE.startswith(significant))


def clean(text):
    return " ".join(re.sub(r"[^0-9A-Z]+", " ", text.upper()).split())


def owner_key(number, name, country):
    return f"{number}~{clean(name)}~{clean(country)}"
