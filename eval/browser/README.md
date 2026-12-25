# Speed in the browser

`serve.mjs` and `index.html` load a GGUF file with wllama and time a few fixed questions. `measure.mjs` asks 30 questions of the first graded set with the page's own prompt and also records the peak memory of the browser.

## Rule for a model of about 2B, written on 2026-12-25 before measuring

Model: Qwen3.5 2B, not trained, 4 bits (`Qwen3.5-2B-Q4_K_M.gguf`, `unsloth/Qwen3.5-2B-GGUF` at `f6d5376`). Speed and memory do not depend on training. Machine: the developer's Apple M1 with 16 GB, headless Chromium. Questions: every fourth of the 120 questions of the first set.

On WebGPU all four must hold, or a model of this size is not trained for the page:

| Measure | Bar |
|---|---|
| First question, after the model has loaded | at most 30 s |
| Median of one reply over the other questions | at most 12 s |
| Peak memory of the browser | at most 3 GB |
| First replies identical to those of `llama-server` on the same file | at least 26 of 30 |

The CPU run is reported for visitors without WebGPU and has no bar.

```
PLAYWRIGHT=/path/to/node_modules/playwright node eval/browser/measure.mjs --models FOLDER --file model.gguf --replies graded.jsonl --gpu 1 --out result.json
```

## Added on 2026-12-25, after the WebGPU run of the 2B model and before any result of the fixed-form trial

Identical wording is a poor measure for an untrained model: the first replies part at the choice between near synonyms ("cao nhất", "lớn nhất"). 4 of 30 alone does not show that WebGPU answers wrongly. It is replaced by a direct check:

- **Do CPU grades hold in the browser?** The 0.8B model trained on all the data answers the 120 questions of the first set on WebGPU, through the page's own model code, and each answer is compared with the CPU grading (73 of 97 right, 22 of 23 declined, 8 wrong). If right and wrong each differ by at most 3, CPU grades may stand for the browser. If they differ by more, every later decision has to be graded on WebGPU.
- **A second look at 2B, only if the fixed form passes its rule.** Replies through the form are shorter, so the 2B model is timed once more that way: first question at most 30 s, median at most 12 s, peak memory at most 3 GB. Pass: the 2B branch is considered again. Fail, or the form does not pass: it is dropped for good.

The machine was not idle during the runs of 2026-12-25: other builds and tests were running on it.
