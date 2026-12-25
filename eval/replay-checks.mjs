// How the two checks of web/lib/asked.js fare on stored replies, without running a model: for every answer that was
// graded, would the final query have been stopped? node eval/replay-checks.mjs FILE.jsonl ...
// The set a file belongs to is read from its name: books2/words2 the second set, books/words the first, shop the coffee shop.

import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { graded } from "../train/grade.mjs";
import { load, open } from "../scripts/duck.mjs";
import { describe } from "./ask/agent.js";
import { offTime, offValue } from "./ask/asked.js";
import { lockDown } from "../web/lib/engine.js";
import { inspect, tidyView } from "../web/lib/tidy.js";

const setOf = (file) => ({ books: 1, words: 1, books2: 2, words2: 2, shop: 0 })[basename(file, ".jsonl")];
const rows = [];
for (const file of process.argv.slice(2)) {
  if (setOf(file) === undefined) throw new Error(`Unknown set: ${file}`);
  for (const line of (await readFile(file, "utf8")).trim().split("\n")) rows.push({ ...JSON.parse(line), file, set: setOf(file) });
}

const out = [];
async function judge(row, question, tables, run) {
  if (row.kind !== "answer") return;
  const reply = JSON.parse(row.replies.at(-1).replace(/^```(?:json)?\s*|\s*```$/g, ""));
  const time = await offTime(run, reply.sql, question, tables), value = await offValue(run, reply.sql, question, tables);
  out.push({ file: row.file, id: row.id, grade: row.grade, question, sql: reply.sql, time, value });
}

const second = JSON.parse(await readFile(new URL("../train/graded-2.json", import.meta.url), "utf8"));
for (const set of [1, 2]) {
  const mine = rows.filter((r) => r.set === set);
  if (!mine.length) continue;
  const byId = Map.groupBy(mine, (r) => r.id);
  await graded(async ({ q, tables, run }) => {
    for (const row of byId.get(q.id) ?? []) await judge(row, row.ask ?? q.ask, tables, run);
  }, set === 2 ? second : undefined);
}
const shop = rows.filter((r) => r.set === 0);
if (shop.length) {
  const { SHOPS } = await import("./shops.mjs");
  const run = await open(), reports = [];
  for (const table of ["don_hang", "thuc_don", "cua_hang"]) {
    await load(run, `${table}_goc`, new URL(`../web/data/quan-ca-phe/${table}.csv`, import.meta.url));
    const report = { ...(await inspect(run, `${table}_goc`)), view: table };
    await run(tidyView(report, table));
    reports.push(report);
  }
  await lockDown(run);
  const tables = await describe(run, reports);
  const asks = new Map([...SHOPS["quan-ca-phe"].possible, ...SHOPS["quan-ca-phe"].impossible].map((q) => [q.id, q.ask]));
  for (const row of shop) await judge(row, asks.get(row.id), tables, run);
}

const count = (list) => {
  const right = list.filter((r) => r.grade === "right"), wrong = list.filter((r) => r.grade === "wrong"), hit = (r) => r.time || r.value;
  return { answers: list.length, wrong: wrong.length, caught: wrong.filter(hit).length, caughtTime: wrong.filter((r) => r.time).length, caughtValue: wrong.filter((r) => r.value).length, right: right.length, falseAlarms: right.filter(hit).length };
};
console.log(JSON.stringify(count(out)));
for (const r of out.filter((r) => r.grade === "right" && (r.time || r.value))) console.log("FALSE", r.id, "|", r.question, "|", r.sql, "|", r.time ?? r.value);
if (process.env.SHOW) for (const r of out.filter((r) => r.grade === "wrong")) console.log(r.time || r.value ? "CAUGHT" : "MISSED", r.id, "|", r.question, "|", r.sql, "|", r.time ?? r.value ?? "");
