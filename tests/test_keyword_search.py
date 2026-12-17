from keyword_search import BM25, tokenize


def test_tokenize_handles_indian_scripts():
    assert tokenize("PM-KISAN की किस्त") == ["pm", "kisan", "की", "किस्त"]


def test_bm25_ranks_shared_words_first_and_scores_zero_otherwise():
    bm = BM25(["canal water not released", "urea price too high", "cotton pink bollworm"])
    s = bm.scores("no canal water")
    assert s.argmax() == 0 and s[1] == 0 and s[2] == 0
    assert bm.scores("गेहूँ").max() == 0  # different language: keyword search finds nothing
