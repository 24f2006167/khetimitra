import contextlib

import numpy as np

from engine import INTENT_INSTRUCTION, RETRIEVE_INSTRUCTION, ROUTE_INSTRUCTION


def test_analyse_returns_every_view(engine):
    r = engine.analyse("  Canal water has not come to Rampur for weeks  ")
    assert r.text == "Canal water has not come to Rampur for weeks"
    assert r.intent in {"question", "complaint"}
    assert 0.5 <= r.intent_confidence <= 1.0
    assert len(r.advisories) == 3
    assert [a["score"] for a in r.advisories] == sorted((a["score"] for a in r.advisories), reverse=True)
    assert len(r.departments) == len(engine.departments)
    assert r.nearest_log is not None and r.map_xy is not None


def test_query_side_uses_instructions_and_documents_do_not(fake, engine):
    fake.seen.clear()
    engine.analyse("How do I check PM-KISAN status?")
    used = {ins for _, ins in fake.seen}
    assert used == {INTENT_INSTRUCTION, RETRIEVE_INSTRUCTION, ROUTE_INSTRUCTION, None}


def test_filed_complaint_is_caught_as_a_repeat(engine):
    text = "The village well pump in Testpur has been broken for ten days"
    assert not any(d["text"] == text for d in engine.analyse(text).duplicates)
    rec = engine.file_complaint(text, "IRRIGATION", "Testpur")
    assert rec["id"] == f"C{100 + len(engine.log)}"
    dups = engine.analyse(text).duplicates
    assert dups and dups[0]["id"] == rec["id"] and dups[0]["score"] >= 0.99


def test_route_returns_each_department_once_with_evidence(engine):
    ranked = engine.route("Transformer burnt, no electricity for the pumps")
    assert len({d["id"] for d in ranked}) == len(ranked) == len(engine.departments)
    assert all(d["evidence"] for d in ranked)


def test_meaning_map_points_are_in_range(engine):
    pts = engine.map_points()
    assert len(pts) == len(engine.advisories) + len(engine.log)
    xy = np.array([[p["x"], p["y"]] for p in pts])
    assert np.abs(xy).max() <= 1.0 + 1e-6
    assert {p["kind"] for p in pts} == {"advice", "complaint"}


def test_failed_embedding_does_not_corrupt_the_log(engine, fake, monkeypatch):
    before = len(engine.log)

    def boom(*a, **k):
        raise RuntimeError("API down")

    monkeypatch.setattr(fake, "embed", boom)
    with contextlib.suppress(RuntimeError):
        engine.file_complaint("Pump broken in Testpur", "IRRIGATION", "Testpur")
    assert len(engine.log) == before == engine.log_vecs.shape[0]
