"""Every interface language must have every string, with the same {placeholders}."""

import json
import re
from pathlib import Path

SRC = (Path(__file__).resolve().parent.parent / "src" / "static" / "i18n.js").read_text(encoding="utf-8")


def blocks() -> dict[str, dict[str, str]]:
    body = SRC.split("const I18N = {", 1)[1].split("\n};", 1)[0]
    parts = re.split(r"^  (\w\w): \{$", body, flags=re.M)
    out = {}
    for code, text in zip(parts[1::2], parts[2::2], strict=True):
        out[code] = {}
        for line in text.splitlines():  # several pairs can share a line
            for k, v in re.findall(r'"([\w.]+)":\s*"((?:[^"\\]|\\.)*)"', line):
                out[code][k] = v
    return out


def test_all_languages_listed_and_complete():
    langs = blocks()
    listed = re.findall(r'\["(\w\w)", "', SRC.split("const LANGS = [", 1)[1].split("];", 1)[0])
    assert set(listed) == set(langs) and len(langs) >= 6
    en = langs["en"]
    for code, strings in langs.items():
        assert set(strings) == set(en), f"{code}: missing {set(en) - set(strings)}, extra {set(strings) - set(en)}"
        for k, v in strings.items():
            assert sorted(re.findall(r"\{\w+\}", v)) == sorted(re.findall(r"\{\w+\}", en[k])), f"{code} {k}"


def test_every_department_has_a_translated_name():
    import json
    depts = json.loads((Path(__file__).resolve().parent.parent / "data" / "departments.json").read_text(encoding="utf-8"))
    ids = [d["id"] for d in (depts["departments"] if isinstance(depts, dict) else depts)]
    for code, strings in blocks().items():
        assert all(f"dept.{i}" in strings for i in ids), code


def test_every_department_has_an_official_place_to_complain():
    import re
    from pathlib import Path

    js = (Path(__file__).resolve().parents[1] / "src/static/official.js").read_text(encoding="utf-8")
    block = js[js.index("const OFFICIAL"):js.index("};", js.index("const OFFICIAL"))]
    listed = set(re.findall(r"^\s+([A-Z]+): \{", block, re.M))
    depts = {d["id"] for d in json.loads((Path(__file__).resolve().parents[1] / "data/departments.json").read_text())}
    assert depts <= listed
    assert all(u.startswith("https://") and u.endswith(".gov.in") for u in re.findall(r'url: "([^"]+)"', js) if "rbi" not in u)
