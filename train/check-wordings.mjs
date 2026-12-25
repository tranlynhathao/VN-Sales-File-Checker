// Is there enough to train on? The levels are set in train/README.md.
//
//   node train/check-wordings.mjs templates.json --rewrites train/rewrites.json --graded graded-questions.json [--short short.json] [--trim trimmed.json]
//
// --trim: in a kind of question under the spoken level, leave out wordings without a spoken mark, never
// taking a template under three, then report on (and write) what is left.

import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { cores } from "./core.mjs";
import { gradedList, spoken } from "./filter-rewrites.mjs";

const { values: a, positionals: [file] } = parseArgs({ allowPositionals: true, options: { rewrites: { type: "string" }, graded: { type: "string" }, short: { type: "string" }, trim: { type: "string" } } });
const json = async (f) => JSON.parse(await readFile(f, "utf8"));
const templates = await json(file), rewrites = await json(a.rewrites), graded = new Set((await gradedList(a.graded)).flatMap(cores));
const of = (t) => rewrites[t.template] ?? [];
if (a.trim) {
  let left = 0;
  for (const kind of new Set(templates.flatMap((t) => t.kinds))) {
    const mine = templates.filter((t) => t.kinds.includes(kind));
    for (;;) {
      const all = mine.flatMap(of);
      if (all.filter(spoken).length >= 0.6 * all.length) break;
      const t = mine.filter((t) => of(t).length > 3 && !of(t).every(spoken)).sort((x, y) => of(y).length - of(x).length)[0];
      if (!t) break;
      of(t).splice(of(t).findLastIndex((f) => !spoken(f)), 1);
      left++;
    }
  }
  await writeFile(a.trim, JSON.stringify(rewrites, null, 1) + "\n");
  console.log("left out for the spoken level:", left);
}
const short = templates.filter((t) => of(t).length < 3);
console.log("templates", templates.length, "new wordings", templates.reduce((n, t) => n + of(t).length, 0), "with fewer than 3:", short.length);
for (const t of short) console.log("  short", of(t).length, t.template);
const kinds = {};
for (const t of templates) for (const k of t.kinds) {
  const x = (kinds[k] ??= { templates: 0, wordings: 0, spoken: 0 });
  x.templates++;
  x.wordings += of(t).length;
  x.spoken += of(t).filter(spoken).length;
}
console.log("kind templates wordings spoken share");
for (const [k, x] of Object.entries(kinds)) console.log(k, x.templates, x.wordings, x.spoken, x.wordings ? `${Math.round((100 * x.spoken) / x.wordings)}%` : "-", x.spoken < 0.6 * x.wordings || !x.wordings ? "BELOW" : "");
console.log("same core as a graded question:", Object.values(rewrites).flat().filter((f) => cores(f).some((c) => graded.has(c))).length);
if (a.short) await writeFile(a.short, JSON.stringify(short, null, 1));
