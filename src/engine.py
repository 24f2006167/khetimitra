"""KhetiMitra matching engine. No model runs here except through embedder.embed().

For one farmer message the engine makes four embedding calls (see README):
  1. intent    - message with INTENT_INSTRUCTION, compared with labelled examples (question / complaint)
  2. retrieve  - message with RETRIEVE_INSTRUCTION, compared with advisory documents
  3. classify  - message with ROUTE_INSTRUCTION, compared with labelled complaints per department
  4. duplicate - message with no instruction, compared with the complaint log
All comparisons are dot products of L2-normalised vectors (cosine similarity).
"""

from __future__ import annotations

import json
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

RETRIEVE_INSTRUCTION = "Retrieve text based on user query."
INTENT_INSTRUCTION = "Classify whether the farmer's message asks for advice or reports a grievance that needs action"
ROUTE_INSTRUCTION = "Classify the farmer's grievance by the government department that should handle it"

MAX_LOG = 2000  # in-memory demo log; stops a public demo from growing without limit
DUPLICATE_THRESHOLD = 0.84  # chosen from evaluation/results.md (repeats >= 0.845, new complaints <= 0.831)


@dataclass
class Result:
    text: str
    intent: str
    intent_confidence: float
    advisories: list[dict] = field(default_factory=list)
    departments: list[dict] = field(default_factory=list)
    duplicates: list[dict] = field(default_factory=list)
    nearest_log: dict | None = None
    map_xy: tuple[float, float] | None = None
    model_requests: int = 0  # how many of the four embeddings needed a request (the rest were cached)


def _load(name: str):
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


class KhetiMitra:
    def __init__(self, embedder, duplicate_threshold: float = DUPLICATE_THRESHOLD, k: int = 5):
        self.emb = embedder
        self.k = k
        self.duplicate_threshold = duplicate_threshold
        self.advisories = _load("advisories.json")
        self.departments = _load("departments.json")
        self.dept_by_id = {d["id"]: d for d in self.departments}
        intent = _load("intent_examples.json")
        self.log = list(_load("complaint_log.json"))

        # Documents: embedded once (cached on disk by the embedder).
        self.adv_vecs = self.emb.embed([f"{a['title']}. {a['text']}" for a in self.advisories])

        self.route_texts, self.route_labels = [], []
        for d in self.departments:
            for ex in d["examples"]:
                self.route_texts.append(ex)
                self.route_labels.append(d["id"])
        self.route_vecs = self.emb.embed(self.route_texts, ROUTE_INSTRUCTION)

        self.intent_texts = intent["question"] + intent["complaint"] + self.route_texts
        self.intent_labels = (["question"] * len(intent["question"])
                              + ["complaint"] * (len(intent["complaint"]) + len(self.route_texts)))
        self.intent_vecs = self.emb.embed(self.intent_texts, INTENT_INSTRUCTION)

        self.log_vecs = self.emb.embed([c["text"] for c in self.log]) if self.log else np.zeros((0, 1))
        self._fit_map()

    # ---- meaning map: a 2-D view of the vectors (PCA, plain linear algebra) ----
    def _fit_map(self) -> None:
        """Fit two axes to the advisory and complaint vectors once, at start-up.

        On this data the first axis runs from schemes and money to crop pests and
        diseases, and the second from advice to complaints. Language does not
        separate the points: that is Param 2 Embedding matching meaning.
        """
        X = np.vstack([self.adv_vecs, self.log_vecs]) if len(self.log) else self.adv_vecs
        self._map_mean = X.mean(axis=0)
        _, _, vt = np.linalg.svd(X - self._map_mean, full_matrices=False)
        self._map_axes = vt[:2]
        self._map_scale = float(np.abs((X - self._map_mean) @ self._map_axes.T).max()) or 1.0

    def project(self, vecs: np.ndarray) -> np.ndarray:
        """Place vectors on the meaning map, in roughly [-1, 1] on both axes."""
        return ((vecs - self._map_mean) @ self._map_axes.T) / self._map_scale

    def map_points(self) -> list[dict]:
        adv_xy = self.project(self.adv_vecs)
        pts = [{"kind": "advice", "id": a["id"], "label": a["title"], "lang": a["lang"],
                "x": round(float(x), 4), "y": round(float(y), 4)} for a, (x, y) in zip(self.advisories, adv_xy, strict=True)]
        if self.log:
            for c, (x, y) in zip(self.log, self.project(self.log_vecs), strict=True):
                pts.append({"kind": "complaint", "id": c["id"], "label": c["text"], "dept": c["dept"],
                            "village": c.get("village", ""), "x": round(float(x), 4), "y": round(float(y), 4)})
        return pts

    # ---- the four steps -------------------------------------------------
    def classify_intent(self, text: str) -> tuple[str, float]:
        v = self.emb.embed([text], INTENT_INSTRUCTION)[0]
        sims = self.intent_vecs @ v
        # Balance the classes: compare the mean of each label's k nearest examples.
        scores = {}
        for label in ("question", "complaint"):
            idx = [i for i, l in enumerate(self.intent_labels) if l == label]
            top = np.sort(sims[idx])[::-1][: self.k]
            scores[label] = float(top.mean())
        label = max(scores, key=scores.get)
        margin = scores[label] - min(scores.values())
        confidence = float(1 / (1 + np.exp(-margin * 40)))  # squashes the margin into 0.5-1.0
        return label, confidence

    def search_advisories(self, text: str, top: int = 3) -> list[dict]:
        v = self.emb.embed([text], RETRIEVE_INSTRUCTION)[0]
        sims = self.adv_vecs @ v
        order = np.argsort(-sims)[:top]
        return [{**self.advisories[i], "score": float(sims[i])} for i in order]

    def route(self, text: str) -> list[dict]:
        v = self.emb.embed([text], ROUTE_INSTRUCTION)[0]
        sims = self.route_vecs @ v
        per_dept = defaultdict(list)
        for s, label, ex in zip(sims, self.route_labels, self.route_texts, strict=True):
            per_dept[label].append((float(s), ex))
        ranked = []
        for dept_id, items in per_dept.items():
            items.sort(reverse=True)
            score = float(np.mean([s for s, _ in items[:2]]))  # mean of the 2 closest examples
            ranked.append({"id": dept_id, "name": self.dept_by_id[dept_id]["name"], "score": score,
                           "evidence": items[0][1], "evidence_score": items[0][0]})
        ranked.sort(key=lambda d: -d["score"])
        return ranked

    def find_duplicates(self, text: str) -> tuple[list[dict], dict | None]:
        if not self.log:
            return [], None
        v = self.emb.embed([text])[0]
        sims = self.log_vecs @ v
        order = np.argsort(-sims)
        nearest = {**self.log[order[0]], "score": float(sims[order[0]])}
        dups = [{**self.log[i], "score": float(sims[i])} for i in order if sims[i] >= self.duplicate_threshold]
        return dups, nearest

    # ---- full pipeline --------------------------------------------------
    def analyse(self, text: str) -> Result:
        text = text.strip()
        # The four embedding calls are independent: send them at the same time.
        instructions = [INTENT_INSTRUCTION, RETRIEVE_INSTRUCTION, ROUTE_INSTRUCTION, None]
        is_cached = getattr(self.emb, "is_cached", lambda *_: False)
        misses = sum(not is_cached(text, ins) for ins in instructions)
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(lambda ins: self.emb.embed([text], ins), instructions))
        intent, conf = self.classify_intent(text)
        res = Result(text=text, intent=intent, intent_confidence=conf, model_requests=misses)
        # Always compute both views so the app can offer the other one if the intent guess is wrong.
        res.advisories = self.search_advisories(text)
        res.departments = self.route(text)
        res.duplicates, res.nearest_log = self.find_duplicates(text)
        x, y = self.project(self.emb.embed([text]))[0]  # cached: the duplicate check embedded it
        res.map_xy = (round(float(x), 4), round(float(y), 4))
        return res

    def file_complaint(self, text: str, dept_id: str, village: str = "") -> dict:
        """Add a complaint to the in-memory log so later repeats are caught."""
        if len(self.log) >= MAX_LOG:
            raise OverflowError("The complaint log is full on this demo server.")
        rec = {"id": f"C{101 + len(self.log)}", "dept": dept_id, "village": village, "text": text.strip()}
        # Embed first: if the API call fails, nothing is added, so the log and its vectors stay in step.
        v = self.emb.embed([rec["text"]])
        self.log_vecs = v if self.log_vecs.shape[0] == 0 else np.vstack([self.log_vecs, v])
        self.log.append(rec)
        return rec
