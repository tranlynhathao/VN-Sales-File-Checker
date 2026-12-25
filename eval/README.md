# Evaluation

`node eval/run.mjs --base URL --model NAME --out FILE` asks the questions of one shop to any server that speaks the OpenAI chat format and grades the sentence a visitor would read.

| Grade | Meaning |
|---|---|
| right | the sentence states the value computed from the clean records, within 0.1%, with the right direction and nothing false beside it, and a list has every row; or the model declined a question the files cannot answer |
| wrong | a value is stated and it is not the right one: wrong without warning |
| declined | the model said the files cannot answer, and they can |
| gave_up | no usable query after the allowed tries, or an empty result; the visitor is told so |

Two things are counted beside the grade: `unchecked`, right answers that also state a figure for which nobody noted the true value, and `reasoned`, refusals whose reason names the missing thing. A result file belongs to one model, one version of the code and one set of questions; a run under other conditions is refused.

The page no longer uses a model; the code that asked one is in `ask/` and `browser/model.js`. Speed and bridge scripts under `browser/` were run at commit `b0b08dd`, when that code was part of the page; they also need `npm i --no-save @wllama/wllama@4.1.0 @wllama/wllama-compat@4.1.0`. The third run (`results/2026-12-25_hoc-mot-phan-tu-loi-moi`: `loi-moi` with new wordings, `loi-cu` the old ones on the same page) did not reach its bar, and the model direction is closed.

The comment at the top of `shops/thu-cung.mjs` was reworded after closing; its questions are unchanged and `train/third.sha256` holds the digest of the reworded file.

## Choosing a model (written on 2026-12-23, before any result)

1. The first measure is **wrong**, over all 25 questions. The second is **right**, over the 20 that have an answer.
2. A model is good enough for the page with at most 2 wrong and at least 15 right. Among those, the smallest wins, because a visitor has to download it.
3. If none is good enough, the smallest promising one is trained further on other shops and other questions.
4. These 25 questions guide the choice of model and wording, so they are a development set. Any figure that is published comes from a second shop and questions that were not used for a decision.

Twenty-five questions are few: one question is 4 points, and a difference of two or three questions between models can be chance.

## The two checks of the question (2026-12-25, for reference only)

`web/lib/asked.js` was written after the mistakes of the trained model on sets one and two had been read, so these figures cannot decide anything. Same 0.8B model trained on all the data, same questions; `results/2026-12-24_hoc-toan-bo-du-lieu` against `results/2026-12-25_hai-bo-kiem-moi`.

| Questions | Right, before → after | Wrong, before → after |
|---|---|---|
| Set two | 87 → 91 of 104 | 9 → 5 of 120 |
| Set two reworded | 72 → 77 of 104 | 25 → 17 of 119 |
| Coffee shop | 10 → 10 of 20 | 3 → 3 of 25 |
| Set one | 73 → 73 of 97 | 8 → 6 of 120 |
| Set one reworded | 67 → 68 of 95 | 17 → 14 of 118 |

`node eval/replay-checks.mjs FILE.jsonl ...` applies the two checks to stored replies without a model.

## Three shops

| Shop | Questions | Use |
|---|---|---|
| `quan-ca-phe`, a coffee chain (files in `shops/quan-ca-phe/`; the page now ships an English copy of it) | 20 with an answer, 5 without | choosing the model, the wording and the checks |
| `quan-ao`, clothes sold online | 25 with an answer, 7 without | final figures only; fixed by `shops/quan-ao.sha256` on 2026-12-23, before any model saw it. Never opened |
| `thu-cung`, pet supplies | 20 with an answer, 5 without | part of the third set; fixed by `train/third.sha256` on 2026-12-25, before any model saw it |

## Changes of the prompt

- **First wording, 2026-12-23.** The reply began with `can_answer`. No model came near the rule above (coffee shop, 4-bit files, 4 CPU threads, up to three tries, one run each):

  | Model | Right, of 20 | Wrong, of 20 | Declined | Gave up | Right to decline, of 5 | Seconds per question |
  |---|---|---|---|---|---|---|
  | Qwen3.5 0.8B | 0 | 0 | 0 | 20 | 2 | 109 |
  | Qwen3.5 2B | 0 | 0 | 14 | 6 | 5 | 139 |
  | Qwen3.5 4B | 4 | 13 | 1 | 2 | 4 | 93 |
  | Gemma 4 E2B | 0 | 0 | 19 | 1 | 5 | 23 |

  The 4B model does write queries, but 13 of its 20 amounts are wrong, mostly because it misuses the discount column or drops the status filter. The page would have shown them without a warning.
- **Second wording, 2026-12-23.** The reply begins with a plan, and the decision follows from what is missing. The description says how tables join and that a share is a fraction. The rules name the date functions, and two examples come from a library. Every change was made for a reason seen in the coffee shop. Gemma 4 E2B now writes queries, and 14 of its 20 amounts are wrong, 2 right, 4 given up; it declines 4 of 5 correctly. The Qwen3.5 models, right / wrong / declined or given up of 20, then declined correctly of 5: 0.8B 0 / 2 / 18, then 1; 2B 1 / 4 / 15, then 1, with two amounts stated for questions the files cannot answer; 4B 7 / 11 / 2, then 2 of the 3 it reached. The 4B run is two questions short: a reply ran on for more than five minutes and the connection was cut.
- **Check for empty cells, 2026-12-23.** `price * (1 - discount)` is empty where no discount was noted, so the row drops out of the total without a word. The page now finds this in the syntax tree and sends the query back. Replayed on the stored replies, it stops 12 of Gemma's 14 wrong answers, 1 of the 13 of Qwen3.5 4B, and one answer that was right only because the question asked for a name and not for the amount beside it. Graded again with the check in place, Gemma has 7 right instead of 2, 12 wrong, 1 given up, and declines 4 of 5 correctly.
- **Repeated codes, 2026-12-23.** Several wrong answers of the 4B model count rows where the question asks for orders, although a note of the shop says that a row is one item of an order. Visitors with their own files seldom write such notes, so the description now states how many different values a code has and that it repeats, and one rule says to count them with `count(DISTINCT c)`. Replies are cut at 600 tokens.
- **Last day and shares, 2026-12-23.** Two more mistakes run without an error. `sold_at <= '2026-06-30'` means midnight and loses the whole last day. A share that the query multiplies by 100 and the page then shows as a percentage reads 480.7% instead of 4.8%. Both are now sent back to the model.

The three checks together stop 27 of the 59 wrong answers stored so far and one answer that was right by luck. They stop none of the 7,212 correct queries of the training and validation data. They do not touch the replies of the 0.8B and 2B models, so the untrained figures of those two from the version before stay valid; the 4B model and Gemma have to be graded again before they are compared.

## Untrained models (2026-12-23, final grader)

Every model gets the same page, prompt, checks and options (temperature 0, no thinking, 4-bit weights). "Declined" and "gave up" in the last column are the unanswerable questions: declining is right, a stated figure is made up.

| Model | Questions | Right | Wrong | Declined or gave up | Without an answer: declined, made up, gave up |
|---|---|---|---|---|---|
| Qwen3.5 0.8B | 120 fixed questions | 0 of 97 | 6 | 91 | 6, 1, 16 |
| Qwen3.5 0.8B | the same, other wording | 1 of 95 | 6 | 88 | 6, 1, 16 |
| Qwen3.5 0.8B | `quan-ca-phe` | 0 of 20 | 1 | 19 | 3, 1, 1 |
| Qwen3.5 2B | 120 fixed questions | 6 of 97 | 27 | 64 | 2, 9, 12 |
| Qwen3.5 2B | the same, other wording | 3 of 95 | 35 | 57 | 2, 4, 17 |
| Qwen3.5 2B | `quan-ca-phe` | 0 of 20 | 4 | 16 | 1, 1, 3 |
| Qwen3.5 4B | `quan-ca-phe` | 7 of 20 | 10 | 3 | 4, 1, 0 |
| Gemma 4 E2B | `quan-ca-phe` | 4 of 20 | 10 | 6 | 2, 3, 0 |

Three replies of the 2B model name the right winner beside a false figure. They were read one by one and are wrong: one counts cancelled visits, one counts tickets instead of units, one ranks single orders instead of products.

No model meets the rule, so the smallest ones are trained.

## Training and the graded questions

The training questions (`train/`) come from fourteen other businesses, twelve to learn from and two to watch progress. A training question that shares seven words in ten with a graded one is thrown away.

The same author wrote the graded questions and the training generator, so many graded questions are of a **kind** that training contains. Five questions of `quan-ao` are of a kind that it does not contain: `shipping`, `ads`, `return-on-ads`, `days` and `after-ads`. They are reported separately. This was written before any model was trained.

## Speed in the browser (2026-12-23, untrained models, CPU only)

`eval/browser` loads a GGUF file with [wllama](https://github.com/ngxson/wllama) 4.1.0 in headless Chromium and asks three of the graded questions in the page's reply format. The machine was a Kaggle notebook: 4 threads on 2 cores of a 2.2 GHz Xeon, no GPU. Speed does not depend on training; the length of a reply does (115 tokens on average in the training data, up to the limit of 300 here).

| Model, 4 bits | Threads | Download | Memory | Reads | Writes | A first question |
|---|---|---|---|---|---|---|
| Qwen3.5 0.8B | 4 | 0.53 GB | 1.5 GB | 21 tokens/s | 10 tokens/s | 55 to 87 s |
| Qwen3.5 0.8B | 1 | 0.53 GB | 1.7 GB | 10 tokens/s | 5 tokens/s | 114 to 180 s |
| Qwen3.5 2B | 4 | 1.28 GB | 4.2 GB | 9 tokens/s | 5 tokens/s | 132 to 178 s |

Most of the wait is reading the description of the tables, about 1,000 tokens that are the same for every question about one set of files. wllama keeps them: with a tiny model of the same structure the second and third question read 22 and 19 new tokens instead of 962. So the page should read the description once, when the files are opened. From these rates a reply of 115 tokens would then take the 0.8B model about 12 s on this machine; that is a calculation, not yet a measurement. WebGPU has not been measured.

    node eval/browser/serve.mjs FOLDER_OF_WLLAMA FOLDER_OF_GGUF    # then open /?model=FILE.gguf&threads=4&gpu=0
