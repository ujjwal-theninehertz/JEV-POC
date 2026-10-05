# Jev Lab: TypeSafe Jev proof of concept

This app tests TypeSafe AI's **Jev** model end to end. It covers:

- the three question types: Choice, Noul and Score
- several questions in one request
- input robustness and consistency
- a 100-case labelled benchmark

A live dashboard tracks accuracy, latency, cost and errors.

Jev is a "System One" model. It does not write text. It answers typed questions about an input (the `state`) and returns calibrated probabilities. Docs: <https://docs.typesafe.ai/introduction>.

## Quick start

```bash
npm install
cp .env.example .env        # then set TYPESAFE_API_KEY=… (from console.typesafe.ai/keys)
npm run dev                 # API proxy on :8787 + web app on http://localhost:5173
```

Open <http://localhost:5173> and start at **Request playground**.

Without a key, the app runs in **Simulator mode**:

- Answers come from a local keyword heuristic, so you can explore the UI.
- Every simulated result is tagged `simulated` and labelled in the UI.
- The dashboard can filter simulated results out.

The app uses **one shared key**: `TYPESAFE_API_KEY` on the server (`.env` locally, or the host's environment variables when deployed). Everyone using the app tests with it, and it is never sent to the browser. Settings only switches Live/Simulator mode and the default model; there is no way to enter a key in the app.

Other commands:

| Command | What it does |
| --- | --- |
| `npm run smoke` | Terminal setup check: lists models, sends a basic request, then a latency sample, an invalid key, a malformed request and an empty state. Writes `data/reports/smoke-*.json`. |
| `npm run dataset -- [--repeats 3] [--concurrency 6] [--focus choice] [--limit 20] [--simulate]` | Headless benchmark over `data/dataset.json`. Writes `data/reports/benchmark-*.{json,md}`. Results also stream into an open dashboard. |
| `npm run build && npm start` | Production build, served by the proxy on :8787. |
| `npm run typecheck` | TypeScript check across server, shared code and web. |

## What each section tests

| Section | POC requirement | What you can do |
| --- | --- | --- |
| Request playground | 1. Basic setup | Pick an example or edit the JSON body, send it, and watch it travel through the pipeline. See every answer as a card, the raw JSON, and details: request ID, latency, tokens, cost and format checks. Run `npm run smoke` for the auth and model-listing checks. |
| Choice | 2. Choice | Edit the options and try correct, ambiguous, unrelated and two-intent inputs. See the selected option, the probability per option and the confidence. The **order test** reverses the options to check first-position bias. |
| Noul | 2. Noul | Try clear yes, clear no, ambiguous and negation-trap inputs. Read the yes probability and drag the decision threshold. The page shows the decision at 0.3, 0.5, 0.7 and 0.9 and an accuracy-vs-threshold curve. |
| Score | 2. Score | Compare 3-, 5-, 6- and 10-level scales and low, medium, high and ambiguous inputs. **Compare scales** puts 4 scales in one request. **Repeat ×5** shows the spread. |
| Multi-question | 3. Multiple questions | Choice, Noul and Score in one request, with a format checklist and a JSON view. **Batched vs separate** compares one call with N calls on time, tokens and cost. |
| Input robustness | 4. Inputs | Short, long, ambiguous, multiple intents, contradictory, irrelevant, empty, minimal, and 4 paraphrases. Results matrix plus auto-generated observations. |
| Consistency | 5. Consistency | Send the same request 3–30 times. See the identical-response rate, choice agreement, Noul and Score spread, format consistency and latency jitter. |
| Dataset benchmark | 6. Dataset | 100 labelled cases, or upload your own JSON or CSV. Shows accuracy by focus, question and input type, an intent confusion matrix, paraphrase consistency, p50/p95 latency, cost and error rate. |
| Dashboard | 7. Results dashboard | Totals, accuracy, latency, cost, the three answer distributions, the latency timeline, outcomes and an error monitor. Updates live over SSE. |
| Test history | Advanced UI | Search, filter and sort every test. Compare two runs side by side and export CSV or JSON. |

## Architecture

```
browser (React) ──/api──▶ local proxy (Express, holds the key) ──▶ api.typesafe.ai/v1/systemone
      ▲                         │
      └──── SSE /api/events ◀───┴── data/results.jsonl (append-only log, also tailed for CLI runs)
```

- `shared/` holds the API types, pass/fail evaluation, response-format validation, cost and metrics. The server, the CLI and the UI all use it, so the numbers match everywhere.
- `server/typesafe.ts` is the HTTP client. It retries with backoff on 429, 5xx and 529, honours `retry-after`, times out after 30 s and normalises errors.
- `server/engine.ts` turns each call into a `TestRecord`: request, response, latency, retries, usage, cost, format issues, expectations and pass/fail. It also runs batches with a bounded worker pool.
- Cost uses the published Jev 1.13 price: $0.042 per million input tokens, output free. You can override it with `JEV_PRICE_INPUT_PER_MTOK`.

## Dataset format

`data/dataset.json` defines `questionSets` (5 support-triage questions) and `cases`. Each case is `{ id, focus, inputType, title, state, expected, paraphraseGroup? }`. Expectations:

- Choice: `{ "oneOf": ["refund"] }`. Any of the listed keys passes.
- Noul: `{ "is": true }` at the dataset `noulThreshold`, or `{ "between": [0.15, 0.85] }` for genuinely ambiguous cases.
- Score: `{ "between": [lo, hi] }` on the scale.

CSV upload uses the columns `id,title,input_type,state,question,expected`; see `data/sample-upload.csv`. Rows with the same `id` merge into one multi-question case.

## Notes and known limits

- Results persist in `data/results.jsonl`. Clear them from Test history or delete the file.
- Saved lab configurations live in browser `localStorage`.
- TypeSafe's published weak spots for jev-1.13 are probed by the dataset and labs: literal reading, maths and dates, distracting context, prompt injection, contradictions, and first-option bias. See <https://docs.typesafe.ai/model-jaggedness/jev-1.13>.
- The proxy binds to `127.0.0.1` by default. Set `HOST` only if you mean to expose it.
