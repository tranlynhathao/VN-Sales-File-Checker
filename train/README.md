# Training data

A small open model learns to answer in the page's own format. The data is generated here, without any commercial model.

| | |
|---|---|
| Training | 6,912 samples from 576 workbooks, twelve businesses (`--books 192 --each 12 --avoid graded_both.jsonl`, seeds 1 to 3) |
| Validation | 300 samples from 30 workbooks, two other businesses (`--held --books 30 --each 10 --seed 6 --avoid graded_both.jsonl`), only to pick the epoch |
| Grading | 120 questions from 15 other workbooks of those two businesses, fixed by `graded.sha256`; none of their wordings is in the parts above |
| Grading, other words | 118 of the 120, reworded without sight of the templates (`reworded.json`) |
| Second grading set | 120 more questions from 15 more workbooks, drawn after the mistakes on the first set had been read (`graded-2.json`, `--second`); 119 of them reworded (`reworded-2.json`) |
| Third grading set | 120 questions on two kinds of business used for nothing else (a laundry and a vehicle rental), 120 rewordings, and 25 questions drafted in one pass on a third shop. Locked in `third.sha256` before any model answered (`graded-3.json`, `--third`). New data is made with `--avoid train/avoid-third.jsonl` |
| Questions the files cannot answer | 17% of the training samples |
| Replies that repair a mistake | 11.2% (772); in 248 of them the first query looked for a group among the goods and the page says which column holds it |

Every sample passes through the page's own code: the files are tidied, the prompt is the page's prompt, and `ask` must accept the reply. The rows of the query must equal the answer computed from the clean records in JavaScript. Samples that disagree are dropped (totals of nothing: SQL gives an empty result, JavaScript 0).

Limits: the wordings come from templates by one author, so they are narrower than what people type. A good score on the validation part shows that the skill carries over to other businesses, not that it carries over to other people's wording. Wordings are compared with their accents: 12 of the 120 second questions equal a training question once accents are removed.

## A first run on a quarter of an earlier version of the data

The 0.8B model, two epochs, 4-bit GGUF. It failed its thresholds, so the page does not use it.

| | Untrained | A quarter of the data | Needed |
|---|---|---|---|
| Fixed questions, right | 0/97 | 61/97 | 78 |
| Fixed questions, wrong statements | 7/120 | 15/120 | at most 6 |
| Reworded, right | 1/95 | 52/95 | 67 |
| Reworded, wrong statements | 7/118 | 24/118 | at most 9 |
| Coffee shop, right | not asked | 12/20 | 15 |

One-table questions: 50 of 70 right; questions over two tables: 11 of 27.

## Training

`python train/sft.py BASE OUT --train train_*.jsonl --valid valid.jsonl` trains a LoRA adapter on the last reply of every sample and writes the merged model of the best epoch. A cut run goes on after its last full epoch. The training part is 7.6 million tokens per epoch.

`QWEN_TOKENIZER=<folder> python -m pytest train/test_sft.py` checks on a toy-sized model that only the last reply is learned, that padding changes nothing, that a cut run ends where a whole one does, and that half precision works.

`node train/grade.mjs --base URL --model NAME --out FILE [--wording train/reworded.json]` grades a served model on the 120 fixed questions, or with `--second` on the second set, by the sentence a visitor would read. Loss picks the epoch; only this grade and the coffee shop decide whether a model is good enough.

## More wordings

`train/templates.mjs` lists the question templates and fills each one with the words of two businesses that are trained on (never the two watched during training, the two of the third set, or a graded shop). An open model (Qwen3.5 4B, on a free CPU) says each filled sentence in three spoken voices, and `train/filter-rewrites.mjs` turns the real words back into blanks and drops a rewrite that loses one, changes what is asked, repeats another or matches a graded question.

The system prompt, in full:

> Bạn nói lại một câu hỏi về sổ bán hàng theo cách người Việt hỏi hằng ngày. Hỏi ĐÚNG MỘT ĐIỀU như câu gốc: giữ các ý cao nhất, thấp nhất, ít nhất, chưa từng, hơn hay kém, trung bình, phần trăm, tăng giảm nếu câu gốc có; không thêm thời gian, tên hay con số. Các cụm được liệt kê phải giữ đúng từng chữ. Không viết văn báo cáo. Ba giọng, mỗi giọng hai cách khác nhau:
> nhan_tin: chủ tiệm nhắn tin ngắn cho nhân viên, cụt và nhanh;
> noi_mieng: nói miệng khi đang đứng bán;
> lon_tuoi: người lớn tuổi hỏi nhân viên một cách lễ phép.

Each request is `Câu gốc: <filled sentence>` and `Giữ đúng từng chữ: «…», «…».` No graded question and no rewording of one is in any prompt.

### Levels, set on 2026-12-25 before the run

- Every template has at least 3 new wordings. A template still short after two requests is listed, and nothing is added to it outside the model.
- For every kind of question at least 60% of its new wordings are spoken: they hold a word one says aloud (vậy, thế, nhỉ, ạ, nhé, giúp, xem, mấy, sao, a form of address, "nhiêu" without "bao") and none of the words of a written report (con số, giá trị, số lượng, trong khoảng, liên quan, thuộc, đối với, tình trạng, bằng or đạt bao nhiêu, như thế nào). `train/check-wordings.mjs` counts it.
- No new wording is the same as a graded question, also with the accents off.

### What came out

- Every filled sentence was asked once per business; 75 templates that had fewer than six wordings, or belonged to a kind under the spoken level, were asked a second time (538 requests, 3,228 sentences).
- The program dropped 291 that lost a blank, 432 that changed a meaning word, 368 repeats, 249 like a graded question, 4 with a number of their own and 4 not in Vietnamese. Reading dropped 526 more (`train/read-and-rejected.json`). The reader wrote the filter, so this is not an independent reading.
- The meaning-word filter was checked on 60 dropped sentences read one by one: 13 should have stayed (21.7%). It now accepts words between "nhiều ... nhất", a question ending in "chưa", a cost "trên giá" without "tỉ lệ" and "khác bao nhiêu". On 60 new ones, 11 should have stayed (18.3%).
- To reach the spoken level, `check-wordings.mjs --trim train/rewrites.json` left out 56 wordings without a spoken mark in five kinds, keeping at least three per template.
- Left after that: 1,298 wordings for 189 of 198 templates.

### After a second reading (2026-12-25)

- Wrong wordings still in the set were removed by what they say: all nine of one customer-count template (none asked how many any more), lines that lost the period compared with, "with sales" or "price", and a misspelt word (`train/read-and-rejected.json`).
- A template that asks for a number of things now loses every rewrite that became a yes or no question (`train/filter-rewrites.mjs`, "yes or no"): 64 sentences.
- Graded questions are now matched by their core (`train/core.mjs`): accents, punctuation, forms of address and particles are removed and short forms are opened. The filter and the generator both use it, over the three graded sets, their rewordings and the three shops.
- Left: 1,236 new wordings for 186 of 198 templates; 25 templates have fewer than three and were left as they are.

`node train/make.mjs ... --wordings train/rewrites.json --avoid train/avoid-graded.jsonl` uses the wordings. `avoid-graded.jsonl` holds every graded question (three sets, their rewordings, three shops).
