"""TEST ONLY: a stand-in embedder so tests run without an API key or network.

It hashes character n-grams into a vector. It is not a model and is never used by
the product; it only lets the tests check the plumbing and the maths.
"""

import hashlib

import numpy as np


class FakeEmbedder:
    dimensions = 256

    def __init__(self):
        self.api_calls = 0
        self.seen: list[tuple[str, str | None]] = []

    def is_cached(self, text, instruction=None):
        return False

    def _vec(self, text: str) -> np.ndarray:
        v = np.zeros(self.dimensions)
        t = f"  {text.lower()}  "
        for i in range(len(t) - 2):
            h = int(hashlib.md5(t[i:i + 3].encode()).hexdigest(), 16)
            v[h % self.dimensions] += 1 if (h >> 64) & 1 else -1
        return v / (np.linalg.norm(v) or 1)

    def embed(self, texts, instruction=None):
        self.api_calls += 1
        self.seen.extend((t, instruction) for t in texts)
        return np.array([self._vec(t) for t in texts], dtype=np.float32)
