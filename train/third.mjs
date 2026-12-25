// Draws the third set and writes what fixes it: train/graded-3.json (seed, wordings to skip, fingerprint). Its
// questions are of two businesses that neither training nor validation has. Questions that the earlier data or sets
// already word the same way, with or without accents, are drawn again.
//
//   node train/third.mjs EARLIER.jsonl ...     files of samples (messages) or of rewordings { id: question }

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { fingerprint, graded } from "./grade.mjs";
import { wording } from "./make.mjs";

if (existsSync(new URL("third.sha256", import.meta.url))) throw new Error("The third set is locked (third.sha256): it is not drawn again.");
const bare = (s) => wording(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
const earlier = new Set();
for (const file of process.argv.slice(2)) {
  const text = await readFile(file, "utf8");
  const asked = file.endsWith(".jsonl") ? text.trim().split("\n").map((l) => JSON.parse(l).messages[1].content) : Object.values(JSON.parse(text));
  for (const q of asked) earlier.add(bare(q));
}
const avoid = new Set(), seed = 9;
let list;
for (;;) {
  list = await graded(undefined, { seed, third: true, avoid: [...avoid] });
  const met = list.filter((q) => earlier.has(bare(q.ask)));
  if (!met.length) break;
  met.forEach((q) => avoid.add(wording(q.ask)));
}
const out = { seed, third: true, avoid: [...avoid], sha256: fingerprint(list) };
await writeFile(new URL("graded-3.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
await writeFile(new URL("third-questions.json", import.meta.url), JSON.stringify(Object.fromEntries(list.map((q) => [q.id, q.ask])), null, 1) + "\n");
const answerable = list.filter((q) => !q.missing).length;
console.log(list.length, "questions,", answerable, "with an answer,", list.length - answerable, "without; skipped wordings", avoid.size);
console.log(JSON.stringify(list.reduce((t, q) => ({ ...t, [q.world]: (t[q.world] ?? 0) + 1 }), {})), JSON.stringify(list.reduce((t, q) => ({ ...t, [q.kind]: (t[q.kind] ?? 0) + 1 }), {})));
