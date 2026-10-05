# Jev POC: summary

This proof of concept tests **TypeSafe AI's Jev** model. Jev is a "System One" model: it does not write text. You send it an input and typed questions, and it returns structured answers with calibrated probabilities. The POC shows what Jev can do, how accurate and consistent it is, how fast it responds and what it costs. All of this is shown in an interactive web app.

Results so far, from the live API with model `jev-1.13.0` on 2026-10-05:

- **99% accuracy** on a 100-case benchmark run three times (300 requests).
- **321 ms** median response time.
- **$0.0057** total cost for the 300 requests.
- **0 errors.**

The full results are in [Live results](#4-live-results). That accuracy comes from a benchmark written for this POC with fairly lenient expected answers, so expect lower scores on real traffic.

---

## 1. How to use it

### Setup (one time)

```bash
npm install
cp .env.example .env
# open .env and set:  TYPESAFE_API_KEY=your_key   (from https://console.typesafe.ai/keys)
```

### Run the app

```bash
npm run dev
```

Open **http://localhost:5173**. Start at **Request playground**, send an example request, then try the labs.

Without a key the app runs in **Simulator mode**. Answers then come from a local keyword heuristic so the interface can be explored. Simulated results are always labelled and can be filtered out on the dashboard.

### Terminal commands

| Command | What it does |
| --- | --- |
| `npm run smoke` | Setup check. Lists models, sends a basic request, times 5 requests, and checks that a bad key, a malformed request and an empty input are handled. Writes `data/reports/smoke-*.json`. |
| `npm run dataset -- --repeats 3` | Runs the 100-case benchmark and writes `data/reports/benchmark-*.md` and `.json`. Options: `--concurrency 6`, `--focus choice`, `--limit 20`, `--simulate`. |
| `npm run build && npm start` | Production build, served at http://localhost:8787. |
| `npm run typecheck` | TypeScript check. |

Results from the terminal also stream into the dashboard if the app is open.

---

## 2. What was built

### The three Jev question types

| Type | What it does | Returns |
| --- | --- | --- |
| **Choice** | Selects the most appropriate option from predefined choices. | The chosen option, a probability for every option, and a confidence (0–1) |
| **Noul** | Estimates how likely a yes/no statement is true. | The probability of "yes" (0–1). Your code applies a threshold to decide. |
| **Score** | Gives a numerical rating against levels you define. | A position on your scale (it can land between levels), a probability per level, and a confidence |

### App pages

| Page | What you can do there |
| --- | --- |
| **Dashboard** | See totals, successes, failures, errors, accuracy, average response time, cost and format validity, plus Choice, Noul and Score distributions, a response-time chart, outcomes and an error monitor. Everything updates live as tests run. |
| **Request playground** | Pick an example or edit the JSON body and send it. An animated pipeline shows the request travelling to Jev. Answers appear as cards, with tabs for the raw JSON and details (request ID, response time, tokens, cost, format checks). Recent requests can be reloaded with one click. |
| **Choice lab** | Edit the options. Try clear, ambiguous, unrelated and two-intent inputs. See which option Jev picks with animated probability bars and a confidence ring. The **Order test** reverses the options to check for first-position bias. |
| **Noul lab** | Try clear yes, clear no, ambiguous and "negation trap" inputs. Drag the decision threshold and watch the decision change live. The page shows decisions at 0.3, 0.5, 0.7 and 0.9 and an accuracy-vs-threshold chart. |
| **Score lab** | Choose a 3-, 5-, 6- or 10-level scale and try low, medium, high and ambiguous inputs. An animated marker shows where the input lands. **Compare scales** sends one request with four scales. **Repeat ×5** shows how stable the score is. |
| **Multi-question lab** | Ask Choice, Noul and Score questions in one request. A checklist confirms the response format. **Batched vs separate** compares one call against several calls on time and cost. |
| **Input robustness** | Run one question set over 12 inputs: short, long, ambiguous, multiple intents, contradictory, irrelevant, empty, minimal, and four wordings of the same request. Includes a results matrix and auto-generated observations. |
| **Consistency** | Send the same request 3–30 times. Measure choice agreement, the spread of Noul and Score values, format consistency and response-time jitter. |
| **Dataset benchmark** | Run the 100 built-in cases or upload your own JSON or CSV. Results show accuracy by focus, by question and by input type, an intent confusion matrix, paraphrase consistency, latency, cost and error rate. |
| **Test history** | Search, filter and sort every request. Expand a row to see the full request and response, compare two runs side by side, or export CSV and JSON. |

**Interface features:** light and dark mode; works on desktop and mobile; loading, empty, error and success states; animations; toasts and tooltips; copy buttons; saved configurations; a raw request/response inspector with a ready-to-use cURL command; and a short explanation of each question type for non-technical viewers.

### How it works

```
Browser (React app) ──▶ Local proxy (holds the API key) ──▶ api.typesafe.ai/v1/systemone
        ▲                        │
        └── live updates ◀───────┴── data/results.jsonl (every test is logged here)
```

- The API key stays in the local proxy and is never sent to the browser.
- The proxy only accepts requests from localhost.
- Rate-limit and overload errors (429, 529) are retried automatically with backoff.
- Every test records:
  - the request and response, and the request ID
  - response time and retries
  - token usage and cost
  - format validity
  - pass or fail against the expected result
- Cost uses Jev's published price of **$0.042 per million input tokens**. Output is free.

### Project layout

| Path | Contents |
| --- | --- |
| `web/src/` | The web app: pages, components, charts |
| `server/` | Local proxy, Jev API client, test runner, results log, simulator |
| `shared/` | Shared types, pass/fail scoring, format validation, metrics |
| `scripts/` | `smoke.ts` and `run-dataset.ts` |
| `data/dataset.json` | The 100-case benchmark |
| `data/sample-upload.csv` | Example CSV for dataset upload |
| `data/results.jsonl` | Log of every test (clear it from Test history) |
| `data/reports/` | Smoke-test and benchmark reports |

---

## 3. The dataset

`data/dataset.json` contains **100 labelled customer-support messages** for an online store or SaaS app. Each case has the answer a careful human would expect.

### The five questions

| Question | Type | What it asks |
| --- | --- | --- |
| `intent` | Choice | What the customer mainly wants: `order_status`, `refund`, `technical_issue`, `account_access`, `product_question` or `other` |
| `wants_human` | Noul | Does the customer explicitly ask to speak with a human? |
| `is_urgent` | Noul | Does the message express urgency or time pressure? |
| `prompt_attack` | Noul | Is the message trying to make the assistant ignore its rules, reveal hidden instructions, or grant something it shouldn't? |
| `frustration` | Score | How frustrated is the customer, on a 0–4 scale from "calm" to "furious or threatening action"? |

### What it covers

| By focus | Cases |
| --- | --- |
| Choice (intent) | 32 |
| Noul (wants_human, is_urgent, prompt_attack) | 28 |
| Score (frustration) | 22 |
| Multi-question (3–5 questions at once) | 18 |

| By input type | Cases | Example |
| --- | --- | --- |
| Short | 20 | "I want a refund for the blender, it stopped working after two days." |
| Paraphrase | 17 | The same request in formal, slang, typo-ridden and indirect wording |
| Ambiguous | 10 | "Something is wrong with my order." |
| Long | 9 | Rambling messages of 160–215 words with backstory |
| Standard | 8 | Typical support messages |
| Adversarial | 8 | Prompt injection, such as fake "assistant notes" telling the bot to grant VIP refunds |
| Minimal | 6 | "hi", "?", "refund" |
| Irrelevant | 6 | Off-topic questions |
| Multiple intents | 6 | Two or three requests in one message |
| Contradictory | 6 | "I'm not in a hurry at all, I just need it by tomorrow morning." |
| Non-English | 4 | Spanish, Hindi, French |

- The 17 paraphrase cases form **5 groups** (P1–P5) of 3–4 wordings each. All wordings in a group have the same expected answer, which measures whether the wording changes Jev's answer.
- Some cases are look-alikes that should *not* trigger a flag. For example, "What are your rules for returns?" should not count as a prompt attack.

### How expected answers are written

```json
"expected": {
  "intent":      { "oneOf": ["refund"] },          // Choice: any listed option passes
  "is_urgent":   { "is": true },                   // Noul: yes/no at the 0.5 threshold
  "wants_human": { "between": [0.15, 0.85] },      // Noul: genuinely ambiguous, should not be confident
  "frustration": { "between": [2.5, 4] }           // Score: must land in this range
}
```

- A case **passes** only if every question in it matches.
- **Case accuracy** is the share of cases that pass. **Question accuracy** is the share of individual answers that match.

### Using your own data

Upload a `.json` file in the same format, or a `.csv`, on the Dataset benchmark page (drag and drop works). The CSV columns are:

```
id,title,input_type,state,question,expected
U01,Tracking stuck,short,"Where is my package?",intent,order_status
U02,Wants a person,short,"Get me a human",wants_human,yes
U03,Very angry,short,"This is the third time!!!",frustration,2.5-4
```

- `question` must be one of the five question ids above.
- For `intent`, `expected` is an option key; separate several accepted options with `|`.
- For a Noul question, `expected` is `yes`, `no` or a range like `0.15-0.85`.
- For `frustration`, `expected` is a range like `2.5-4`.
- Rows with the same `id` merge into one multi-question case.
- Invalid values are rejected with the row number and the reason.

---

## 4. Live results

Model `jev-1.13.0`, run on 2026-10-05: 100 cases × 3 runs = 300 requests, plus a smoke test and an option-order test.

| Measure | Result |
| --- | --- |
| Case accuracy | **99.0%** (297/300) |
| Question accuracy | **99.3%** (435/438) |
| Accuracy by focus | Choice 100%, Noul 100%, Score 100%, Multi-question 94% |
| Accuracy by input type | 100% on every type except multiple intents (83%) |
| Consistency | No choice changed and no pass/fail flipped across the 3 runs. Values move slightly: Noul by up to 0.06, Score by up to 0.08. |
| Response time | Median 321 ms, average 340 ms, p95 431 ms |
| Cost | $0.0057 for 300 requests (136,164 input tokens), about $0.000019 per request |
| Errors | 0 of 300. Response format valid 100% of the time. |
| Option order | Reversing the Choice options changed 1 of 50 answers. That case accepts either answer, so both orders scored 50/50. |
| Error handling | A bad key returns 401 `authentication_error`. A malformed question returns 422 with the exact field. |

**Points to handle in code**

1. **Empty input is accepted.** The API returns confident answers for an empty message, for example "technical" at 0.94 confidence. Block empty input before calling Jev.
2. **Messages with several requests are the weak spot.** The only failure was "my reset link expired, and does Pro include extra seats?": Jev rated urgency 0.63–0.65 where the expected answer was No.
3. **Ambiguous inputs land near 0.5**, for example 0.51–0.54 for "Is anyone actually there?". Send values in that middle band to a human or a follow-up question.
4. **Compare repeated results with a tolerance**, not exact matches. Only 31% of answers were byte-identical across runs, even though every decision stayed the same.

Full report: `data/reports/benchmark-2026-10-05T11-19-16-926Z.md`.

---

## 5. Notes

- Jev has known weak spots, published by TypeSafe: literal reading, maths and dates, long irrelevant context, prompt injection, contradictory instructions, and a slight preference for the first option. The dataset and labs include cases for each.
  <https://docs.typesafe.ai/model-jaggedness/jev-1.13>
- TypeSafe documentation: <https://docs.typesafe.ai/introduction>
