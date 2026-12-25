# VN Sales File Checker

Open a sales file in CSV or Excel and see what would make its totals wrong: rows pasted twice, one shop spelled three ways, `45.000` read as forty-five. The page repairs the file, shows every repair in red, and shows how a figure changes without it. Then you set your own question with a short form: what to work out (the total of quantity × unit_price), how to split it (by store), which rows to keep (status is Completed) and for which period (Mar 2026). The page writes the query, shows it, and gives the figure. Everything runs in the browser tab. No file is uploaded and no language model is used. The page is in English. Files with Vietnamese headings, with or without accents, are read the same way as files with English ones.

**Live demo:** https://tranlynhathao.github.io/VN-Sales-File-Checker/

![The page on one screen. Left: the problems found in the sample coffee shop's file, each with a switch, and sample questions. Middle: the rows of the file with other spellings struck through and the kept spelling in red. Right: the question as a short form, the answer with a bar for each store, how far off it would be without each fix, and the query](docs/img/demo.png)

<p align="center"><img src="docs/diagrams/overview.svg" width="830" alt="How a figure is made, all in the visitor's browser. CSV or Excel files are opened on the visitor's machine and nothing is uploaded. DuckDB builds tidy views that repair repeated rows, spellings and numbers such as 45.000; each repair can be switched off. The page lists the columns, values and months that the files hold. The visitor fills the gaps: what to compute, how to split it, which rows to keep. From the gaps the page puts together one read-only SELECT, checks it and runs it on the tidy views. The answer comes with its query and with what each repair changes."></p>

## What the page does

- **Finds and repairs** repeated rows, different spellings of one value, and numbers written with dots as thousands. Each repair is counted and can be switched off.
- **Offers only what is in the file.** Columns, values and months in the gaps come from the file itself.
- **Borrows a column from another table** only when the two tables share a column that names exactly one row there, so a line is never counted twice. Codes with no match are kept and reported.
- **Says what it leaves out.** An empty discount counts as no discount. Other empty cells are skipped. Both are stated with the number of rows.
- **Checks every query** on DuckDB's own syntax tree: one `SELECT`, only over the opened tables, with network and file access switched off.

## Results

The figures of the gap questions are compared with the same figures worked out in plain JavaScript from the repaired rows, without the query builder (`tests/build.test.mjs`): 300 random questions on each of four shops with a fixed seed, plus awkward files (one column, no number, no date, column names with quotes and SQL words, values with apostrophes, empty cells). All of them match.

This checks that the query matches the choices. It does not check that the repairs are right for your file. That is why each repair is listed and can be switched off.

## Limits

- **The questions have a fixed shape:** one figure, one split, up to three equality conditions and one period. Ratios, growth between periods and top ten lists cannot be asked.
- **Money is guessed from the column name** (in Vietnamese or English) or from a currency sign, and only when the column has no fractions. A wrong guess changes only whether "₫" is written after the figure.
- **A dot between groups of three digits is read as a thousands mark,** the Vietnamese way: `1.500` becomes 1500. Switch the repair off for files that use the dot as a decimal mark with three places.
- **Repairs follow simple rules.** Two different shops whose names differ only in capitals would be merged. Switch the repair off to see the difference.
- **Excel files are read from their first sheet.** A file may hold at most 50 MB.
- **The sample shop sells in Vietnamese dong,** so its prices are written with a dot for thousands: `45.000` is forty-five thousand.
- **The sample shops are invented,** and so is the rate at which each kind of untidiness occurs. They show what a repair changes, not how often real files need it.
- **No real user has tried the page yet.**

## The model that was tried and why it is not used

The first plan was to ask the file a question in free Vietnamese: a small language model writes the query, and the page runs it. Qwen3.5 0.8B was trained with LoRA on generated data and stored in 4 bits (535 MB). "Wrong" below means a figure was stated and it was not the right one. Each bar was written before the run it judges.

**First two runs**, a quarter of the data and all of it. Neither passed. Brackets are 95% Wilson intervals.

| Questions | Trained on | Right | Declined when the files cannot say | Wrong, without warning |
|---|---|---|---|---|
| Set two, 120 | a quarter | 82 of 104 (70 to 86%) | 11 of 16 | 14 (7 to 19%) |
| | all | 87 of 104 (75 to 90%) | 13 of 16 | 9 (4 to 14%) |
| | **needed** | **84** | **13** | **at most 6** |
| Set two reworded, 119 | a quarter | 69 of 104 (57 to 75%) | 10 of 15 | 21 (12 to 25%) |
| | all | 72 of 104 (60 to 77%) | 10 of 15 | 25 (15 to 29%) |
| | **needed** | **74** | **11** | **at most 9** |
| Coffee shop, 25 | a quarter | 12 of 20 (39 to 78%) | 4 of 5 | 4 |
| | all | 10 of 20 (30 to 70%) | 4 of 5 | 3 |
| | **needed** | **15** | | **at most 2** |

The quarter-data model's coffee shop figures come from the page before its last hint. The model failed mostly when a question was worded differently from its training: of 37 reworded questions that the larger run did not get right, 18 had succeeded in the original wording and none went the other way.

**Third run**: a quarter of the data, with new spoken wordings added by an open model. The main measure was the reworded set: at least 7 more right answers than the same model size trained on the old wordings, graded on the same page. It got **0 more**, so the run stops here: the new data is not enough.

| Questions | New wordings: right, declined, wrong | Old wordings: right, declined, wrong | Right, new minus old (95% paired bootstrap) |
|---|---|---|---|
| Set two reworded | 68 of 104, 10 of 15, 18 of 119 | 68 of 104, 10 of 15, 19 of 119 | 0 (-9 to +9) |
| Set two | 79 of 104, 10 of 16, 11 of 120 | 83 of 104, 11 of 16, 11 of 120 | -4 (-13 to +5) |
| Set one | 64 of 97, 20 of 23, 16 of 120 | 63 of 97, 22 of 23, 13 of 120 | +1 (-9 to +11) |
| Coffee shop | 8 of 20, 2 of 5, 5 of 25 | 12 of 20, 4 of 5, 2 of 25 | -4 (-8 to 0) |

One seed per run. With about 100 questions, a difference smaller than about 9 questions cannot be told from chance. A third set of questions, locked before any model saw it, was never used to grade a model.

Two other ways out were tried on untrained models and closed: a model of about 2B is too slow in the browser (37 s to a first answer on an Apple M1, `eval/browser/`), and filling a fixed form instead of writing SQL got 4 of 97 right (`eval/frames.mjs`).

The trials were run in Vietnamese, on a Vietnamese copy of the coffee shop kept in `eval/shops/`. Every graded answer is in `eval/results/`. The data generator, the training script and the graded sets are in `train/`. The question templates were drafted in one pass for this project and have not been checked by a second person or a real user.

## Run

```bash
npm ci
npm run vendor            # DuckDB and the fonts go to web/vendor
node scripts/serve.mjs    # http://localhost:8124
npm test                  # add playwright to include the tests of the page
```

| Path | What it does |
| --- | --- |
| `web/lib/tidy.js` | Finds and repairs what would make a total wrong |
| `web/lib/build.js` | What can be chosen in a file, and the query for one set of choices |
| `web/lib/maker.js` | The form that sets a question |
| `web/lib/engine.js` | DuckDB without network or file access, and the checks on a query |
| `eval/` | Questions, the grader, every graded run and the code that asked the model |
| `train/` | The generator of the training data and the training script |

## Sources and licences

- Code: Apache-2.0, see `LICENSE`.
- DuckDB-Wasm and its `json` and `excel` extensions (MIT), served by the page. Their licence is in `web/vendor/LICENCES.txt` after `npm run vendor`.
- Font Andika (OFL-1.1), see `web/fonts` and `web/vendor/LICENCES.txt`.
- Icons in the diagram: Tabler Icons (MIT).
- The sample coffee shop and the other test shops are invented by programs in this repository.
- Qwen3.5 (Apache-2.0) was used for the trials and for rewording training questions. No model or model file is part of the page.
