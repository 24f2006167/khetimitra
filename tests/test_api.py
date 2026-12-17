import pytest
from fakes import FakeEmbedder
from fastapi.testclient import TestClient

from server import create_app


@pytest.fixture
def client():
    with TestClient(create_app(FakeEmbedder, rate_limit=100)) as c:
        yield c


def test_health_and_page(client):
    assert client.get("/api/health").json() == {"ok": True}
    page = client.get("/")
    assert page.status_code == 200 and "KhetiMitra" in page.text and 'href="/app"' in page.text
    assert page.headers["x-content-type-options"] == "nosniff"
    tool = client.get("/app")
    assert tool.status_code == 200 and 'id="msg"' in tool.text


def test_meta_lists_departments_and_complaints(client):
    m = client.get("/api/meta").json()
    assert len(m["departments"]) == 8 and m["complaints"] and m["advisories"] == 22


def test_analyse_shape(client):
    d = client.post("/api/analyse", json={"text": "My wheat leaves have yellow stripes"}).json()
    for key in ("intent", "confidence", "advisories", "departments", "duplicates", "nearest", "keyword", "map", "timing_ms"):
        assert key in d
    assert len(d["map"]["near"]) == 4


@pytest.mark.parametrize("body", [{"text": "x"}, {"text": "a" * 1001}, {}])
def test_analyse_rejects_bad_input(client, body):
    assert client.post("/api/analyse", json=body).status_code == 422


def test_file_then_repeat_is_flagged(client):
    text = "Ration of urea not given at the Sonpur cooperative for a month"
    assert client.post("/api/complaints", json={"text": text, "dept": "NOPE"}).status_code == 400
    rec = client.post("/api/complaints", json={"text": text, "dept": "INPUTS", "village": "Sonpur"}).json()
    assert rec["dept_name"].startswith("Agriculture department")
    d = client.post("/api/analyse", json={"text": text}).json()
    assert d["duplicates"][0]["id"] == rec["id"]
    assert any(p["id"] == rec["id"] for p in client.get("/api/map").json())


def test_related_advice(client):
    rel = client.get("/api/related/A08").json()
    assert len(rel) == 3 and all(r["id"] != "A08" for r in rel)
    assert client.get("/api/related/NOPE").status_code == 404


def test_rate_limit():
    with TestClient(create_app(FakeEmbedder, rate_limit=2)) as c:
        codes = [c.post("/api/analyse", json={"text": "hello farmer"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_security_headers():
    with TestClient(create_app(FakeEmbedder, rate_limit=100)) as c:
        h = c.get("/").headers
    assert "default-src 'self'" in h["content-security-policy"] and "script-src 'self'" in h["content-security-policy"]
    assert h["x-frame-options"] == "SAMEORIGIN" and "microphone=()" in h["permissions-policy"]


def test_faked_forwarded_for_cannot_dodge_the_limit():
    # Not behind a proxy: the header is ignored, so changing it on every request does not help.
    with TestClient(create_app(FakeEmbedder, rate_limit=2, trust_proxy=False)) as c:
        codes = [c.post("/api/analyse", json={"text": "hello farmer"}, headers={"x-forwarded-for": f"10.0.0.{i}"}).status_code
                 for i in range(3)]
    assert codes == [200, 200, 429]
    # Behind a proxy: only the last hop (added by the proxy) counts, not what the client wrote first.
    with TestClient(create_app(FakeEmbedder, rate_limit=2, trust_proxy=True)) as c:
        codes = [c.post("/api/analyse", json={"text": "hello farmer"}, headers={"x-forwarded-for": f"6.6.6.{i}, 1.2.3.4"}).status_code
                 for i in range(3)]
    assert codes == [200, 200, 429]


def test_global_limit_caps_total_use_of_the_key():
    with TestClient(create_app(FakeEmbedder, rate_limit=100, global_limit=2, trust_proxy=True)) as c:
        codes = [c.post("/api/analyse", json={"text": "hello farmer"}, headers={"x-forwarded-for": f"9.9.9.{i}"}).status_code
                 for i in range(3)]
    assert codes == [200, 200, 429]
