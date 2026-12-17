"""The only AI model call in KhetiMitra: Param 2 Embedding.

Every embedding in the product goes through `Param2Embedder.embed`, which sends
POST {BHARATGEN_API_BASE}/embeddings with an OpenAI-style body:

    {"model": ..., "input": [...], "dimensions": 1024, "instruction": "..."}

`instruction` is left out for documents, as the model card asks. Results are
cached on disk by (text, instruction, dimensions), so each text is embedded once.
"""

from __future__ import annotations

import hashlib
import json
import os
import ssl
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import certifi
import numpy as np

DEFAULT_MODEL = "param2-embedding"
DEFAULT_API_BASE = "https://api-3cf4b59f.bharatgen.com/v1"  # Embeddathon gateway, OpenAI-compatible
_SSL = ssl.create_default_context(cafile=certifi.where())
CACHE_DIR = Path(__file__).resolve().parent.parent / ".cache"


def load_env(path: Path | None = None) -> None:
    """Read KEY=value lines from .env into os.environ (no extra dependency)."""
    path = path or Path(__file__).resolve().parent.parent / ".env"
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


class Param2Embedder:
    def __init__(self, api_base: str | None = None, api_key: str | None = None,
                 model: str | None = None, dimensions: int | None = None,
                 batch_size: int = 32, send_instruction: bool | None = None):
        load_env()
        self.api_base = (api_base or os.environ.get("BHARATGEN_API_BASE") or DEFAULT_API_BASE).rstrip("/")
        self.api_key = api_key or os.environ.get("BHARATGEN_API_KEY", "")
        self.model = model or os.environ.get("BHARATGEN_MODEL", DEFAULT_MODEL)
        self.dimensions = int(dimensions or os.environ.get("BHARATGEN_DIMENSIONS", 1024))
        self.batch_size = batch_size
        if send_instruction is None:
            send_instruction = os.environ.get("BHARATGEN_SEND_INSTRUCTION", "1") != "0"
        self.send_instruction = send_instruction
        if not self.api_base:
            raise RuntimeError("Set BHARATGEN_API_BASE (and BHARATGEN_API_KEY) in .env; see .env.example")
        CACHE_DIR.mkdir(exist_ok=True)
        self._cache_path = CACHE_DIR / f"emb_{hashlib.sha1((self.api_base + self.model).encode()).hexdigest()[:10]}_{self.dimensions}.jsonl"
        self._cache: dict[str, list[float]] = {}
        if self._cache_path.exists():
            for line in self._cache_path.read_text(encoding="utf-8").splitlines():
                rec = json.loads(line)
                self._cache[rec["k"]] = rec["v"]
        self.api_calls = 0  # HTTP requests made to the model in this process
        self._lock = threading.Lock()  # cache and counter are shared between threads

    def _key(self, text: str, instruction: str | None) -> str:
        return hashlib.sha1(f"{instruction or ''}\x00{text}".encode()).hexdigest()

    def is_cached(self, text: str, instruction: str | None = None) -> bool:
        return self._key(text, instruction) in self._cache

    def embed(self, texts: list[str], instruction: str | None = None) -> np.ndarray:
        """Return L2-normalised embeddings, shape (len(texts), dimensions)."""
        keys = [self._key(t, instruction) for t in texts]
        missing = list(dict.fromkeys(t for t, k in zip(texts, keys, strict=True) if k not in self._cache))
        for i in range(0, len(missing), self.batch_size):
            batch = missing[i:i + self.batch_size]
            vectors = self._request(batch, instruction)
            with self._lock, self._cache_path.open("a", encoding="utf-8") as f:
                for t, v in zip(batch, vectors, strict=True):
                    k = self._key(t, instruction)
                    self._cache[k] = v
                    f.write(json.dumps({"k": k, "v": v}) + "\n")
        arr = np.array([self._cache[k] for k in keys], dtype=np.float32)
        arr = arr[:, : self.dimensions]
        return arr / np.clip(np.linalg.norm(arr, axis=1, keepdims=True), 1e-12, None)

    def _request(self, batch: list[str], instruction: str | None) -> list[list[float]]:
        body = {"model": self.model, "input": batch, "dimensions": self.dimensions}
        if instruction and self.send_instruction:
            body["instruction"] = instruction
        # The gateway's firewall rejects Python's default User-Agent (Cloudflare error 1010).
        headers = {"Content-Type": "application/json", "Accept": "application/json",
                   "User-Agent": "KhetiMitra/1.0 (+https://github.com)"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        req = urllib.request.Request(f"{self.api_base}/embeddings", data=json.dumps(body).encode(),
                                     headers=headers, method="POST")
        for attempt in range(5):
            try:
                with urllib.request.urlopen(req, timeout=60, context=_SSL) as resp:
                    data = json.loads(resp.read())
                with self._lock:
                    self.api_calls += 1
                items = sorted(data["data"], key=lambda d: d.get("index", 0))
                return [d["embedding"] for d in items]
            except urllib.error.HTTPError as e:
                detail = e.read().decode(errors="replace")[:300]
                if e.code in (429, 500, 502, 503, 504) and attempt < 4:
                    time.sleep(2 ** attempt)
                    continue
                raise RuntimeError(f"Param 2 Embedding API error {e.code}: {detail}") from None
            except urllib.error.URLError as e:
                if attempt < 4:
                    time.sleep(2 ** attempt)
                    continue
                raise RuntimeError(f"Cannot reach Param 2 Embedding API at {self.api_base}: {e.reason}") from None
        raise RuntimeError("unreachable")
