# 🌾 KhetiMitra: a farmer helpdesk in every Indian language

**Live demo:** https://khetimitra-mwa4.onrender.com (landing page) · https://khetimitra-mwa4.onrender.com/app (the tool). Free hosting: the first visit after 15 idle minutes takes about 50 seconds to wake.

A farmer types one message, in their own language. KhetiMitra works out whether it is a **question** or a **complaint**:

- **Question** → it shows the closest farm advisories, even when they are written in another language.
  For example, a Marathi question about pink bollworm (*"माझ्या कापसाच्या बोंडात गुलाबी अळी दिसत आहे"*) is matched against every advisory, including the Hindi one on that pest.
- **Complaint** → it picks the government department that should handle it and **flags repeats**: an English complaint about a dry canal in Rampur is checked against complaints already filed in any language, such as the same one filed earlier in Hindi.

The only AI model inside is **BharatGen Param 2 Embedding**. KhetiMitra never writes text. Everything it shows was written by a person and found by meaning.

Built for the BharatGen Embeddathon 2026 (sample problems 2, *Farmer questions*, and 3, *Complaint routing*, combined).

## Who it is for

- **Farmers** who speak Marathi, Tamil, Punjabi or any other Indian language, while most advisories exist only in Hindi or English.
- **Helpline and grievance staff** (Kisan Call Centre, district agriculture offices, CM helplines) who sort thousands of messages by hand and miss repeats because they arrive in different languages and words.

## How it works

1. Advisories, labelled example complaints for 8 departments, and the complaint log are embedded once and cached.
2. A new message is embedded and compared with them by cosine similarity:
   - **Question or complaint:** mean similarity to the 5 closest labelled examples of each kind.
   - **Advice:** the 3 closest advisories.
   - **Department:** mean similarity to the 2 closest labelled complaints of each department.
   - **Repeat:** any earlier complaint at or above the repeat threshold.
3. The website shows the likely view first and keeps the other one a tab away, in case the guess is wrong. A filed complaint joins the log, so its repeats are caught.

The four message calls are independent, so they are sent at the same time.

## Every call the product makes to a model

There is **one** model and **one** endpoint. All calls go through `src/embedder.py` (`Param2Embedder.embed`):

`POST {BHARATGEN_API_BASE}/embeddings` with body `{"model": "param2-embedding", "input": [...], "dimensions": 1024, "instruction": "..."}`

| # | Where (src/engine.py) | Text embedded | `instruction` | When |
|---|---|---|---|---|
| 1 | `__init__` | Advisories (title + text) | none (documents) | Once, then cached |
| 2 | `__init__` | Labelled department examples | `ROUTE_INSTRUCTION` | Once, then cached |
| 3 | `__init__` | Question/complaint examples | `INTENT_INSTRUCTION` | Once, then cached |
| 4 | `__init__`, `file_complaint` | Complaint log entries | none | Once per complaint |
| 5 | `classify_intent` | The user's message | `INTENT_INSTRUCTION` | Each message |
| 6 | `search_advisories` | The user's message | `RETRIEVE_INSTRUCTION` (`"Retrieve text based on user query."`, from the model card) | Each message |
| 7 | `route` | The user's message | `ROUTE_INSTRUCTION` | Each message |
| 8 | `find_duplicates` | The user's message | none (symmetric match with the log) | Each message |

The meaning map (`/api/map`), its position for a new message, and "related advice" (`/api/related/{id}`) reuse vectors from the calls above: they make no extra model call.

No other model, LLM, embedding model or re-ranker runs anywhere. The keyword-search comparison (`src/keyword_search.py`, BM25), used in the website and the evaluation, is plain word counting with no model. Script detection in the website is a Unicode-range lookup. `tests/fakes.py` is a test-only stand-in that returns hashed character counts (no model), so the tests run without a key. The product never uses it.

## Run it

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt     (requirements-dev.txt for tests and lint)
Dockerfile, pyproject.toml, .github/workflows/ci.yml
cp .env.example .env        # then put your key after BHARATGEN_API_KEY=
uvicorn src.server:app --port 8000
```

Open http://localhost:8000 for the landing page, or http://localhost:8000/app for the tool. The first start embeds the knowledge base once (about 10 API requests); after that each message takes 4 requests, sent in parallel (about 2 seconds).

Run the evaluation: `python evaluation/run_eval.py`

**Deploy (e.g. Render, free tier):** new Web Service from this repo, build command `pip install -r requirements.txt`, start command `uvicorn src.server:app --host 0.0.0.0 --port $PORT`, and add the environment variable `BHARATGEN_API_KEY`. The key stays on the server; the browser never sees it.

## The website

- **Ask or complain** in any language, or tap one of six examples (Marathi, Tamil, Punjabi, Hindi, Telugu, English). A badge shows the script you are typing in (a Unicode lookup, not a model).
- **Advice tab:** the three closest advisories with match bars, marked when they were found across languages.
- **Complaint routing tab:** the department, the past complaint that decided it, every department ranked, a side-by-side view of any repeat with its match score, and a button to file the complaint.
- **Complain on the official site:** KhetiMitra cannot file with the government, so for every complaint it shows where the complaint officially goes: the right portal for the department (PM-KISAN, PMFBY, RBI's complaint portal, or CPGRAMS, the Government of India grievance portal) and the helpline to call (for example 155261 for PM-KISAN, 14447 for crop insurance, 1912 for electricity, 1800-180-1551 for the Kisan Call Centre). It also builds a ready-to-paste complaint letter. The farmer picks the letter language (any of the six interface languages), adds a name and village, can change the department if ours is wrong, edits the letter if they like, and copies or shares it in one tap. The letter comes from fixed templates (`src/static/official.js` and the `off.*` strings); **the farmer's own words are kept exactly as typed, and no model translates or writes anything**. A test checks every department has an official place to complain.
- **vs keyword search tab:** what plain keyword search (BM25) finds for the same message, live.
- **Complaint board:** complaints by department, with filtering. A newly filed complaint appears at once, and the same complaint sent again in another language is flagged as a repeat.
- **Landing page (`/`):** opens in English (one tap on **EN | हिं** switches, and four more languages are in the menu) and tells the story in one scroll:
  - a dark hero whose demo shows four messages in Hindi, Tamil, Bengali and English all finding "Yellow rust in wheat", with the real Param 2 Embedding scores (0.73, 0.72, 0.75, 0.82) measured on the live API;
  - **Try it right here:** a live box that sends the text to the same `/api/analyse` endpoint as the app and shows the closest advice and the department;
  - an animated preview of the meaning map (stored vectors, no model call);
  - **Not plugged in blindly:** what we engineered around the model, with a slider that replays the real repeat-threshold test from `evaluation/results.json`;
  - the evaluation numbers, how it follows the rules, and who it is for.

  The tool itself is at **`/app`**.
- **Interface in six languages:** a 🌐 switcher at the top changes every label, button, message, department name and Sahayak reply between English, हिन्दी, मराठी, தமிழ், తెలుగు and বাংলা (remembered on the device, and picked from the browser language on first visit). These are fixed translations written in advance (`src/static/i18n.js`); **no model translates anything at run time**. The advisories themselves stay in the language they were written in, because finding them across languages is the point. A test checks that every language has every string; adding a language means adding one block.
- **Meaning map:** every advisory and complaint drawn where Param 2 Embedding places it (a 2-D projection of the stored vectors, plain linear algebra). On this data one axis runs from schemes and money to crop pests and diseases, the other from advice to complaints, and **Hindi and English advisories on the same topic sit side by side**: the model sees meaning, not language. A new message drops onto the map with lines to its closest matches.
- **Results:** the evaluation below, as charts.

### Sahayak, the chat helper (no LLM)

A chat window (the **Ask Sahayak** button) for farmers who prefer a conversation. It is **not a chatbot that writes replies**. Each Sahayak message is one of two things:

1. **A fixed phrase written in advance**, in whichever of the six interface languages is chosen, such as "Here is the closest advice I found:" (the `p.*` strings in `src/static/i18n.js`), or
2. **Content found by Param 2 Embedding:** an advisory, a department, or a complaint already on file.

Its flow is a few `if` rules over the matching scores:
- If it isn't sure whether you want advice or want to complain (confidence below 62%), it asks you.
- For advice, it offers "Show another", "Related advice" and "Call an expert".
- For a complaint, it names the department, warns about repeats, asks for the village and files it.

"Related advice" compares the stored advisory vectors with each other (`GET /api/related/{id}`), so it makes **no new model call**. Every other Sahayak step uses the same `/api/analyse` call as the main page.

### Voice

Farmers who find typing hard can speak: the 🎤 button explains how to use **their own phone's or computer's keyboard dictation** (the keyboard mic on phones, Fn twice on a Mac, Windows + H on Windows). The speech is turned into text by the device, outside KhetiMitra, exactly as if it had been typed. KhetiMitra runs no speech model, so Param 2 Embedding stays the only AI model in the product.

## Results

<!-- RESULTS -->
Measured on 44 held-out test messages in 10 languages, using the real Param 2 Embedding API (1,024 dimensions):

| Task | KhetiMitra (Param 2 Embedding) | Keyword search (BM25) |
|---|---|---|
| Question or complaint, correct | **41/44 (93%)** | 31/44 (70%) |
| Right advisory ranked 1st | **20/22 (91%)** | 0/22 (0%) |
| Right advisory in top 3 | **21/22 (95%)** | 0/22 (0%) |
| Same, non-English questions only | **14/15 (93%)** | 0/15 (0%) |
| Complaint sent to right department | **20/22 (91%)** | 11/22 (50%) |
| Repeat complaint: right earlier complaint found | **8/8 (100%)** | 1/8 (12%) |

Keyword search finds no right advisory at all: the questions and the advisories share almost no words, because they are in different languages, scripts or phrasings. It does better at departments (50%) only where a complaint shares words with a labelled example in the same language. Param 2 Embedding matches by meaning. (The keyword tokenizer keeps Indic vowel signs inside words, so the baseline is fair to Indian scripts; an automated test checks this.)

**Repeat threshold.** Every real repeat scored 0.845 or more against its original, and every new complaint scored 0.831 or less against its nearest one, so the threshold is set at 0.84 (no misses, no false alarms on this set). The gap is narrow, and the threshold was chosen on these same test messages, so expect some errors on new data. The app only flags a possible repeat; a person decides what to do with it. Complaints that score between 0.78 and 0.84 are shown as "similar complaint on file: is it the same problem?" instead of being silently treated as new. For example, an English complaint about the Kherdi transformer scored 0.81 against the earlier one and was missed by the 0.84 threshold, but it is surfaced this way.

**What it got wrong** (all listed in [outputs.csv](evaluation/outputs.csv)):
- 3 questions were judged complaints, all with confidence near 50% (two about PM-KISAN payments, which sound like complaints). The app still shows the Advice tab, one click away.
- 2 pest questions ranked a neighbouring pest advisory first (fall armyworm, yellow rust). In one the right one was 2nd, in the other it missed the top 3.
- 2 complaints went to a related department: a Bengali complaint about the *bank* deducting an *insurance* premium went to the bank, and a rigged weighing scale went to the input-quality department instead of procurement.

Full tables: [evaluation/results.md](evaluation/results.md). Every query and both systems' outputs: [evaluation/outputs.csv](evaluation/outputs.csv).
<!-- /RESULTS -->

The test set (`evaluation/test_queries.json`) has 44 messages that appear nowhere in the product's data: 22 questions, 14 new complaints and 8 complaints that repeat an earlier one in different words or another language. The evaluation compares KhetiMitra with keyword search (BM25) on the same data.

## Languages tested

English, Hindi, Marathi, Tamil, Telugu, Bengali, Gujarati, Punjabi, Kannada and Odia (10). Advisories are in English and Hindi. Example complaints and the log also include those languages.

## Engineering

- **Tests:** `pytest` runs 24 tests (engine, API, keyword search, the exact request sent to the model, rate limits, security headers, and that every interface language is complete) with a stand-in embedder, so they need no API key. `ruff check .` keeps the code clean. Both run on every push in GitHub Actions (`.github/workflows/ci.yml`), and Dependabot opens weekly updates for outdated packages.
- **Speed:** the four calls for a message go out in parallel (about 2 seconds), the knowledge base is embedded once at start-up, and every embedding is cached on disk, so the evaluation reruns with no API calls.
- **Deploy anywhere:** `docker build -t khetimitra . && docker run -e BHARATGEN_API_KEY=... -p 8000:8000 khetimitra`, or one click on Render with `render.yaml`.
- **Accessible:** keyboard focus styles, ARIA labels, reduced-motion support, and a layout that works on a phone.

### Checked against the usual reasons quickly built apps fail

| Risk | In KhetiMitra |
|---|---|
| API key in the front end, or `.env` on GitHub | The key is read only on the server; the browser never sees it. `.env` is in `.gitignore`; only `.env.example` (names, no values) is committed. |
| No rate limit | Every model-backed request is limited per client (30 a minute) **and** in total (300 a minute), so nobody can burn the event key. Behind a proxy only the address the proxy adds is trusted; a faked `X-Forwarded-For` does not reset the limit (tested). |
| XSS | Everything typed by a user is escaped before display, and a strict Content-Security-Policy allows scripts only from this site (no inline scripts). |
| SQL injection | No SQL: data is read-only JSON and an in-memory log. |
| CORS open to all | No CORS headers at all: only the site itself can call the API from a browser. |
| Clickjacking, sniffing, device access | `X-Frame-Options`, `nosniff`, a referrer policy, and a Permissions-Policy that turns off camera, microphone and location. |
| Unchecked input | Pydantic checks every request (text length, department must exist). |
| No error handling | Model or network errors return a clear message (502) instead of a crash; a failed filing leaves the complaint log unchanged (tested). Unexpected errors are logged and return a plain 500. |
| No logs | Each API request is logged with method, path, status and time. The farmer's message is never logged. |
| Memory growing forever | The in-memory complaint log is capped (2,000 on the demo). |
| No tests, no structure | 24 tests and lint in CI; engine, embedder, keyword baseline and web server are separate modules. |

**What this demo deliberately does not have:** user accounts and a database. It is a single public helpdesk demo with no personal data, so there is nothing to log in to; filed complaints live in memory and reset on restart. A real deployment would add staff login with roles, and a database with backups (see *Limits and what's next*).

## Data and credits

- Advisories are short summaries written for this project from public information by the Department of Agriculture and Farmers Welfare, PM-KISAN, PMFBY, PMKSY, e-NAM, IMD and ICAR institutes (sources are listed on each advisory). They are not official text. For decisions, follow your KVK or agriculture officer.
- Example complaints, the complaint log and the test messages are **synthetic**: written for this project and not real grievances. The translations should be checked by native speakers.
- Model: [Param 2 Embedding](https://huggingface.co/bharatgenai/Param2-Embedding-1.4B) by BharatGen (Apache 2.0).
- Libraries: [FastAPI](https://fastapi.tiangolo.com), [Uvicorn](https://www.uvicorn.org), [NumPy](https://numpy.org), [certifi](https://github.com/certifi/python-certifi). Fonts: Fraunces and Inter (Google Fonts).

## Limits and what's next

- **Limits:** a small hand-written knowledge base (22 advisories, 8 departments); the complaint log lives in memory and resets when the app restarts; the repeat threshold was tuned on a small test set, and the same problem in two different villages can score just above it (a Telugu urea-overcharging complaint from Tenali scored 0.847 against a Marathi one from Shirpur), so the village is shown beside every match for a person to judge.
- **Next:**
  - Load official advisories from KVKs and the Kisan Call Centre's answered questions, and real grievance data from CPGRAMS or state portals.
  - Add a WhatsApp or IVR front end.
  - Group open complaints into hotspots by village and department.
  - Let staff correct a routing, then use the correction as a new labelled example.

## Repository layout

```
README.md            this file
.env.example         variable names only
requirements.txt
src/                 embedder.py (the model call), engine.py (matching), keyword_search.py (BM25 baseline),
                     server.py (web API), static/ (the website and Sahayak chat)
data/                advisories, departments with labelled examples, complaint log
evaluation/          test_queries.json, run_eval.py, results.md, results.json, outputs.csv
tests/               pytest suite and fakes.py (test-only stand-in embedder, no model)
extra/               screenshots
Dockerfile, render.yaml   container and one-click Render deploy
.github/             CI (tests + lint) and Dependabot
```
