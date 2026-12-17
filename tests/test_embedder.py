import io
import json

import numpy as np
import pytest

import embedder


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


@pytest.fixture
def captured(monkeypatch, tmp_path):
    monkeypatch.setattr(embedder, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(embedder, "load_env", lambda *a, **k: None)
    calls = []

    def fake_urlopen(req, timeout=None, context=None):
        body = json.loads(req.data)
        calls.append({"url": req.full_url, "headers": dict(req.header_items()), "body": body})
        data = [{"index": i, "embedding": [3.0, 4.0] + [0.0] * 6} for i, _ in enumerate(body["input"])]
        return FakeResponse(json.dumps({"data": data}).encode())

    monkeypatch.setattr(embedder.urllib.request, "urlopen", fake_urlopen)
    return calls


def test_request_format_cache_and_normalisation(captured):
    e = embedder.Param2Embedder(api_base="https://example.test/v1", api_key="test-key", dimensions=8)
    v = e.embed(["a document"])
    assert np.allclose(np.linalg.norm(v, axis=1), 1.0) and np.allclose(v[0][:2], [0.6, 0.8])
    req = captured[0]
    assert req["url"] == "https://example.test/v1/embeddings"
    assert req["headers"]["Authorization"] == "Bearer test-key"
    assert "instruction" not in req["body"] and req["body"]["dimensions"] == 8
    assert req["body"]["model"] == "param2-embedding"

    e.embed(["a query"], "Retrieve text based on user query.")
    assert captured[1]["body"]["instruction"] == "Retrieve text based on user query."

    e.embed(["a document", "a query"][:1])  # cached: no new request
    assert len(captured) == 2 and e.is_cached("a document")
