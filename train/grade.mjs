// Grades a model on 120 questions about 15 workbooks of the two businesses that are never trained on, by the
// answer a visitor would read, not by loss.
//
//   node train/grade.mjs --base http://localhost:8080/v1 --file model.gguf --out results.jsonl [--second] [--wording reworded.json]
//
// The questions are drawn again every time and have to match graded.sha256. --wording asks only the questions
// listed in that file, in the words given there: { "id": "question in someone else's words" }.

import { createHash } from "node:crypto";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { connect, DECIDES, OPTIONS, putOne, resume, summary } from "../eval/run.mjs";
import { plain } from "../eval/score.mjs";
import { makeSamples } from "./make.mjs";

const SET = { books: 15, each: 8, seed: 4, held: true }, FIXED = new URL("graded.sha256", import.meta.url);
// A second set of the same make, drawn after the mistakes on the first had been read: { seed, avoid, sha256 }. `avoid`
// holds the wordings that it met and that training, validation or the first set already have.
const SECOND = new URL("graded-2.json", import.meta.url);
// The third set: two businesses used for nothing else, locked before any model answered. It decides about the next model.
const THIRD = new URL("graded-3.json", import.meta.url);

/** The questions with everything needed to ask and grade them. The database of a workbook lives until the next one opens. */
export async function graded(visit, second) {
  const list = [];
  await makeSamples({
    ...SET,
    ...(second && { seed: second.seed, third: Boolean(second.third), avoid: new Set(second.avoid) }),
    visit: async ({ id, sql, kind, world, ask, want, units, missing, tables, notes, run }) => {
      const table = want?.map((row) => row.map(plain));
      const by = kind === "monthly" ? 1 : 0; // by month, the first amount is what the sentence can state
      const q = { id, kind, world, ask, missing, ...(table && { table, units, answer: () => table[0][by] }) };
      list.push(q);
      await visit?.({ q, sql, tables, notes, run });
    },
  });
  return list;
}
export const fingerprint = (list) => createHash("sha256").update(JSON.stringify(list.map(({ id, ask, missing, table }) => [id, ask, missing ?? "", table ?? ""]))).digest("hex");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: a } = parseArgs({
    options: { ...OPTIONS, wording: { type: "string" }, second: { type: "boolean", default: false }, third: { type: "boolean", default: false }, fix: { type: "boolean", default: false } },
  });
  const file = a.third ? THIRD : a.second ? SECOND : null;
  const second = file ? JSON.parse(await readFile(file, "utf8")) : undefined;
  const list = await graded(undefined, second), found = fingerprint(list);
  if (a.fix) await (second ? writeFile(file, JSON.stringify({ ...second, sha256: found }, null, 1) + "\n") : writeFile(FIXED, found + "\n"));
  else if (found !== (second?.sha256 ?? (await readFile(FIXED, "utf8")).trim())) throw new Error("These are not the fixed questions: the generator changed. Models graded before cannot be compared.");
  if (!a.out) process.exit(console.log(list.length, "questions", found));

  const wording = a.wording && JSON.parse(await readFile(a.wording, "utf8"));
  const { talk, used, who } = await connect(a);
  const rows = await resume(a.out, { ...who, questions: found, wording: wording ?? null, ...(a.frame && { frame: true }) }, DECIDES);
  const done = new Set(rows.map((r) => r.id));
  await graded(async ({ q, tables, notes, run }) => {
    if (done.has(q.id) || (wording && !wording[q.id])) return;
    const asked = wording ? { ...q, ask: wording[q.id] } : q;
    const row = { ...(await putOne({ q: asked, run, tables, notes, talk, used, tries: 3, frame: a.frame })), question: q.kind, world: q.world, ask: asked.ask, table: q.table?.slice(0, 3) };
    rows.push(row);
    await appendFile(a.out, JSON.stringify(row, (_, v) => (typeof v === "bigint" ? Number(v) : v)) + "\n");
  }, second);
  const wrong = rows.filter((r) => r.grade !== "right").reduce((t, r) => ({ ...t, [r.question]: (t[r.question] ?? 0) + 1 }), {});
  console.log(JSON.stringify(summary(rows)), "not right, by kind", JSON.stringify(wrong));
}
