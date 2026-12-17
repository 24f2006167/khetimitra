"""Evaluate KhetiMitra against a keyword-search baseline (BM25).

    python evaluation/run_eval.py            # uses Param 2 Embedding (needs .env)

Writes evaluation/outputs.csv (every query, what each system returned) and
evaluation/results.md (summary tables).
"""

from __future__ import annotations

import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))
from engine import KhetiMitra  # noqa: E402

OUT = Path(__file__).resolve().parent


from keyword_search import BM25  # noqa: E402


def keyword_baseline(engine: KhetiMitra):
    adv = BM25([f"{a['title']} {a['text']}" for a in engine.advisories])
    route = BM25(engine.route_texts)
    intent = BM25(engine.intent_texts)
    log = BM25([c["text"] for c in engine.log])

    def run(text):
        s = intent.scores(text)
        per = defaultdict(float)
        for sc, lab in zip(s, engine.intent_labels, strict=True):
            per[lab] = max(per[lab], sc)
        intent_label = "question" if per["question"] >= per["complaint"] else "complaint"
        a = adv.scores(text)
        adv_ids = [engine.advisories[i]["id"] for i in np.argsort(-a)[:3]] if a.max() > 0 else []
        r = route.scores(text)
        dept = engine.route_labels[int(np.argmax(r))] if r.max() > 0 else None
        ls = log.scores(text)
        nearest = engine.log[int(np.argmax(ls))]["id"] if ls.max() > 0 else None
        return intent_label, adv_ids, dept, nearest
    return run


# ---------------- evaluation ------------------------------------------------
def evaluate(engine: KhetiMitra) -> None:
    tests = json.loads((OUT / "test_queries.json").read_text(encoding="utf-8"))
    kw = keyword_baseline(engine)
    # Embed all test messages up front, one batched request per instruction (fills the cache).
    from engine import INTENT_INSTRUCTION, RETRIEVE_INSTRUCTION, ROUTE_INSTRUCTION
    texts = [t["text"].strip() for t in tests]
    for instruction in (INTENT_INSTRUCTION, RETRIEVE_INSTRUCTION, ROUTE_INSTRUCTION, None):
        engine.emb.embed(texts, instruction)
    rows = []
    for t in tests:
        r = engine.analyse(t["text"])
        k_intent, k_adv, k_dept, k_near = kw(t["text"])
        rows.append({
            "id": t["id"], "lang": t["lang"], "text": t["text"],
            "gold_intent": t["intent"], "gold_advisory": t.get("advisory", ""),
            "gold_dept": t.get("dept", ""), "gold_dup": t.get("dup") or "",
            "p2_intent": r.intent, "p2_intent_conf": round(r.intent_confidence, 3),
            "p2_advisories": " ".join(a["id"] for a in r.advisories),
            "p2_adv_score": round(r.advisories[0]["score"], 3),
            "p2_dept": r.departments[0]["id"], "p2_dept_score": round(r.departments[0]["score"], 3),
            "p2_nearest_log": r.nearest_log["id"], "p2_nearest_score": round(r.nearest_log["score"], 3),
            "kw_intent": k_intent, "kw_advisories": " ".join(k_adv),
            "kw_dept": k_dept or "", "kw_nearest_log": k_near or "",
        })

    with (OUT / "outputs.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

    def pct(n, d):
        return f"{n}/{d} ({100 * n / d:.0f}%)" if d else "n/a"

    qs = [r for r in rows if r["gold_intent"] == "question"]
    cs = [r for r in rows if r["gold_intent"] == "complaint"]
    ds = [r for r in cs if r["gold_dup"]]
    nd = [r for r in cs if not r["gold_dup"]]
    nonen_q = [r for r in qs if r["lang"] != "en"]

    def hit(r, sys_, k):
        return r["gold_advisory"] in r[f"{sys_}_advisories"].split()[:k]

    table = [
        ("Question or complaint, correct", pct(sum(r["p2_intent"] == r["gold_intent"] for r in rows), len(rows)),
         pct(sum(r["kw_intent"] == r["gold_intent"] for r in rows), len(rows))),
        ("Right advisory ranked 1st", pct(sum(hit(r, "p2", 1) for r in qs), len(qs)), pct(sum(hit(r, "kw", 1) for r in qs), len(qs))),
        ("Right advisory in top 3", pct(sum(hit(r, "p2", 3) for r in qs), len(qs)), pct(sum(hit(r, "kw", 3) for r in qs), len(qs))),
        ("  same, non-English questions only", pct(sum(hit(r, "p2", 3) for r in nonen_q), len(nonen_q)),
         pct(sum(hit(r, "kw", 3) for r in nonen_q), len(nonen_q))),
        ("Complaint sent to right department", pct(sum(r["p2_dept"] == r["gold_dept"] for r in cs), len(cs)),
         pct(sum(r["kw_dept"] == r["gold_dept"] for r in cs), len(cs))),
        ("Repeat complaint: right earlier complaint found", pct(sum(r["p2_nearest_log"] == r["gold_dup"] for r in ds), len(ds)),
         pct(sum(r["kw_nearest_log"] == r["gold_dup"] for r in ds), len(ds))),
    ]

    # Threshold sweep for flagging repeats (Param 2 only; BM25 scores are not comparable across queries).
    sweep = []
    for th in [0.7, 0.75, 0.8, 0.82, 0.84, 0.86, 0.9]:
        caught = sum(r["p2_nearest_log"] == r["gold_dup"] and r["p2_nearest_score"] >= th for r in ds)
        false_alarm = sum(r["p2_nearest_score"] >= th for r in nd)
        sweep.append((th, caught, false_alarm))

    by_lang = defaultdict(lambda: [0, 0])
    for r in rows:
        ok = hit(r, "p2", 3) if r["gold_intent"] == "question" else r["p2_dept"] == r["gold_dept"]
        by_lang[r["lang"]][0] += ok
        by_lang[r["lang"]][1] += 1

    lines = [
        "# Evaluation results", "",
        f"{len(rows)} held-out test messages ({len(qs)} questions, {len(cs)} complaints of which {len(ds)} repeat an "
        f"earlier complaint), in {len(by_lang)} languages. None of them appear in the data the product matches against.",
        "", "| Task | KhetiMitra (Param 2 Embedding) | Keyword search (BM25) |", "|---|---|---|",
        *[f"| {a} | {b} | {c} |" for a, b, c in table],
        "", "## Flagging repeats: choosing the threshold", "",
        f"A complaint is flagged as a repeat when its closest earlier complaint scores at or above the threshold. "
        f"{len(ds)} test complaints are real repeats; {len(nd)} are new.", "",
        "| Threshold | Repeats caught | New complaints wrongly flagged |", "|---|---|---|",
        *[f"| {th:.2f} | {pct(c, len(ds))} | {pct(fa, len(nd))} |" for th, c, fa in sweep],
        "", "## By language (KhetiMitra)", "",
        "Question: right advisory in top 3. Complaint: right department.", "",
        "| Language | Correct |", "|---|---|",
        *[f"| {lang} | {pct(ok, n)} |" for lang, (ok, n) in sorted(by_lang.items())],
        "", "Every query and both systems' outputs: [outputs.csv](outputs.csv).", "",
    ]
    (OUT / "results.md").write_text("\n".join(lines), encoding="utf-8")
    summary = {
        "n": len(rows), "languages": len(by_lang),
        "tasks": [{"task": a.strip(), "param2": b, "keyword": c} for a, b, c in table],
        "threshold_sweep": [{"threshold": th, "caught": c, "repeats": len(ds), "false_alarms": fa, "new": len(nd)} for th, c, fa in sweep],
        "by_language": {k: {"correct": ok, "total": n} for k, (ok, n) in sorted(by_lang.items())},
    }
    (OUT / "results.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\n".join(lines))
    calls = getattr(engine.emb, "api_calls", None)
    if calls is not None:
        print(f"Param 2 Embedding API requests this run: {calls}")


if __name__ == "__main__":
    from embedder import Param2Embedder
    evaluate(KhetiMitra(Param2Embedder()))
