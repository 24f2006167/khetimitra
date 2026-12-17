"""KhetiMitra web server.

    uvicorn src.server:app --port 8000        (from the repo root)

Serves the website (src/static) and a small JSON API. Every AI call goes through
engine.KhetiMitra -> embedder.Param2Embedder (see README, "Every call the product
makes to a model"). Keyword search (BM25) is word counting, not a model.
"""

from __future__ import annotations

import json
import logging
import os
import sys
import threading
import time
from collections import defaultdict, deque
from collections.abc import Callable
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from embedder import Param2Embedder  # noqa: E402
from engine import KhetiMitra  # noqa: E402
from keyword_search import BM25  # noqa: E402

RESULTS = HERE.parent / "evaluation" / "results.json"
ADV_FIELDS = ("id", "title", "topic", "text", "lang", "source")
RATE_LIMIT = int(os.environ.get("KHETIMITRA_RATE_LIMIT", 30))  # model-backed requests per IP per minute
GLOBAL_LIMIT = int(os.environ.get("KHETIMITRA_GLOBAL_LIMIT", 300))  # all clients together, per minute
# Behind a proxy (Render, Docker ingress) set KHETIMITRA_TRUST_PROXY=1. The proxy appends the real
# client address as the LAST X-Forwarded-For entry; earlier entries come from the client and can be faked.
TRUST_PROXY = os.environ.get("KHETIMITRA_TRUST_PROXY", "0") == "1"

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; "
       "frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'")

log = logging.getLogger("khetimitra")


class AnalyseIn(BaseModel):
    text: str = Field(min_length=2, max_length=1000)


class ComplaintIn(BaseModel):
    text: str = Field(min_length=2, max_length=1000)
    dept: str = Field(max_length=40)
    village: str = Field(default="", max_length=80)


class RateLimiter:
    """Sliding-window limit per client, so a public demo cannot drain the API key."""

    def __init__(self, limit: int, window: float = 60.0):
        self.limit, self.window = limit, window
        self.hits: dict[str, deque] = defaultdict(deque)
        self.lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        with self.lock:
            q = self.hits[key]
            while q and now - q[0] > self.window:
                q.popleft()
            if len(q) >= self.limit:
                return False
            q.append(now)
            return True


def client_ip(request: Request, trust_proxy: bool = TRUST_PROXY) -> str:
    if trust_proxy:
        hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
        if hops:
            return hops[-1]
    return request.client.host if request.client else "?"


def create_app(make_embedder: Callable[[], object] = Param2Embedder, rate_limit: int = RATE_LIMIT,
               global_limit: int = GLOBAL_LIMIT, trust_proxy: bool = TRUST_PROXY) -> FastAPI:
    state: dict = {}
    write_lock = threading.Lock()  # only filing a complaint changes state; reads run in parallel
    limiter = RateLimiter(rate_limit)
    everyone = RateLimiter(global_limit)  # caps total use of the API key, whatever the addresses
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

    def eng() -> KhetiMitra:
        if "engine" not in state:
            with write_lock:
                if "engine" not in state:
                    e = KhetiMitra(make_embedder())
                    state["kw_adv"] = BM25([f"{a['title']} {a['text']}" for a in e.advisories])
                    state["kw_route"] = BM25(e.route_texts)
                    state["engine"] = e
        return state["engine"]

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            eng()  # embed the knowledge base before the first visitor arrives
        except Exception as e:  # noqa: BLE001 - keep serving the page; the API reports the error
            print(f"[khetimitra] warm-up failed: {e}", file=sys.stderr)
        yield

    app = FastAPI(title="KhetiMitra", version="1.0", docs_url="/api/docs", lifespan=lifespan)
    app.add_middleware(GZipMiddleware, minimum_size=800)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        t0 = time.perf_counter()
        is_model_call = request.method == "POST" and request.url.path.startswith("/api/")
        if is_model_call and (not limiter.allow(client_ip(request, trust_proxy)) or not everyone.allow("all")):
            log.warning("429 %s %s", request.method, request.url.path)
            return JSONResponse({"detail": "Too many requests. Please wait a minute."}, status_code=429)
        try:
            response = await call_next(request)
        except Exception:
            log.exception("500 %s %s", request.method, request.url.path)
            response = JSONResponse({"detail": "Something went wrong on the server."}, status_code=500)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        if not request.url.path.startswith("/api/docs"):  # the interactive API docs load their own CDN scripts
            response.headers["Content-Security-Policy"] = CSP
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if request.url.path.startswith("/api/"):
            # Log method, path, status and time only: never the farmer's message.
            log.info("%s %s %s %dms", request.method, request.url.path, response.status_code, (time.perf_counter() - t0) * 1000)
        return response

    def public(rec: dict, e: KhetiMitra) -> dict:
        return {**rec, "dept_name": e.dept_by_id[rec["dept"]]["name"]}

    @app.get("/api/health")
    def health():
        return {"ok": "engine" in state}

    @app.get("/api/meta")
    def meta():
        e = eng()
        return {
            "advisories": len(e.advisories),
            "departments": [{"id": d["id"], "name": d["name"], "desc": d["desc"]} for d in e.departments],
            "complaints": [public(c, e) for c in reversed(e.log)],
            "threshold": e.duplicate_threshold,
            "evaluation": json.loads(RESULTS.read_text(encoding="utf-8")) if RESULTS.exists() else None,
        }

    @app.post("/api/analyse")
    def analyse(body: AnalyseIn):
        e = eng()
        t0 = time.perf_counter()
        try:
            res = e.analyse(body.text)
        except RuntimeError as err:
            raise HTTPException(502, str(err)) from None
        ms = round((time.perf_counter() - t0) * 1000)

        # Keyword search on the same data, for the side-by-side comparison (no model).
        a = state["kw_adv"].scores(body.text)
        kw_adv = [{"id": e.advisories[i]["id"], "title": e.advisories[i]["title"], "score": round(float(a[i]), 2)}
                  for i in np.argsort(-a)[:3] if a[i] > 0]
        r = state["kw_route"].scores(body.text)
        kw_dept_id = e.route_labels[int(np.argmax(r))] if r.max() > 0 else None

        near = res.nearest_log
        return {
            "intent": res.intent, "confidence": round(res.intent_confidence, 3),
            "advisories": [{k: x[k] for k in ADV_FIELDS} | {"score": round(x["score"], 3)} for x in res.advisories],
            "departments": [{"id": d["id"], "name": d["name"], "score": round(d["score"], 3),
                             "evidence": d["evidence"], "evidence_score": round(d["evidence_score"], 3)}
                            for d in res.departments],
            "duplicates": [public(d, e) | {"score": round(d["score"], 3)} for d in res.duplicates],
            "nearest": public(near, e) | {"score": round(near["score"], 3)} if near else None,
            "threshold": e.duplicate_threshold,
            "keyword": {"advisories": kw_adv, "dept_id": kw_dept_id,
                        "department": e.dept_by_id[kw_dept_id]["name"] if kw_dept_id else None},
            "map": {"x": res.map_xy[0], "y": res.map_xy[1],
                    "near": [x["id"] for x in res.advisories] + ([near["id"]] if near else [])},
            "timing_ms": ms, "model_requests": res.model_requests,
        }

    @app.get("/api/map")
    def meaning_map():
        """Every advisory and complaint placed by meaning (projection of stored vectors; no model call)."""
        return eng().map_points()

    @app.get("/api/related/{adv_id}")
    def related(adv_id: str, k: int = 3):
        """Advisories closest in meaning to one advisory, from stored vectors (no model call)."""
        e = eng()
        ids = [x["id"] for x in e.advisories]
        if adv_id not in ids:
            raise HTTPException(404, "Unknown advisory")
        i = ids.index(adv_id)
        sims = e.adv_vecs @ e.adv_vecs[i]
        order = [j for j in np.argsort(-sims) if j != i][: max(1, min(k, 10))]
        return [{f: e.advisories[j][f] for f in ADV_FIELDS} | {"score": round(float(sims[j]), 3)} for j in order]

    @app.post("/api/complaints")
    def file_complaint(body: ComplaintIn):
        e = eng()
        if body.dept not in e.dept_by_id:
            raise HTTPException(400, "Unknown department")
        try:
            with write_lock:
                rec = e.file_complaint(body.text, body.dept, body.village.strip())
        except OverflowError as err:
            raise HTTPException(503, str(err)) from None
        except RuntimeError as err:
            raise HTTPException(502, str(err)) from None
        return public(rec, e)

    app.mount("/static", StaticFiles(directory=HERE / "static"), name="static")

    @app.get("/", include_in_schema=False)
    def landing():
        return FileResponse(HERE / "static" / "landing.html")

    @app.get("/app", include_in_schema=False)
    def index():
        return FileResponse(HERE / "static" / "index.html")

    return app


app = create_app()
