// Writes the training and validation samples.
//
//   node train/make.mjs --books 700 --each 11 --seed 1 --out FOLDER
//
// Every sample goes through the same code as the page: the files are tidied, the prompt is the page's
// prompt, and the reply must be accepted by `ask`. Its rows must equal the ones computed in JavaScript.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { open } from "../scripts/duck.mjs";
import { random } from "../scripts/make_shop.mjs";
import { ask, describe, instructions } from "../eval/ask/agent.js";
import { name } from "../web/lib/engine.js";
import { inspect, tidyView } from "../web/lib/tidy.js";
import { plain } from "../eval/score.mjs";
import { SHOPS } from "../eval/shops.mjs";
import { makeBook } from "./book.mjs";
import { cores } from "./core.mjs";
import { helpers, INTENTS, Skip } from "./intents.mjs";
import { finder, reworded } from "./reword.mjs";
import { WORLDS } from "./worlds.mjs";

const tidyText = (s) => s.replace(/\s+/g, " ").replace(/\s+([?.,;])/g, "$1").trim();
const plainLetters = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D");

const words = (s) => new Set(plainLetters(s.toLowerCase()).match(/[a-z0-9]+/g));
// The two shops that existed when the data was made. Questions of the third set are kept out with --avoid instead
// (train/avoid-third.jsonl), so that the earlier data can still be made again sample for sample.
const graded = [SHOPS["quan-ca-phe"], SHOPS["quan-ao"]].flatMap((s) => [...s.possible, ...s.impossible]).map((x) => words(x.ask));
/** Shares at least seven words in ten with a question that is used for grading. */
export function tooClose(question) {
  const mine = words(question);
  return graded.some((g) => {
    const both = [...mine].filter((x) => g.has(x)).length;
    return both / (mine.size + g.size - both) >= 0.7;
  });
}

/** "bao nhiêu" as it is said: "nhiêu" at the end or before "tiền", "mấy" before a share or a thing that is counted. */
const spokenCount = (s) => s
  .replace(/(?<!\p{L})[Bb]ao nhiêu(?=\s+tiền(?!\p{L})|\s*(?:[?.]|$)|\s+(?:vậy|thế)(?!\p{L}))/gu, "nhiêu")
  .replace(/(?<!\p{L})[Bb]ao nhiêu(?=\s+(?:phần trăm|%))/gu, "mấy")
  .replace(/(?<!\p{L})([Cc]ó|[Đđ]ược) bao nhiêu(?=\s+\p{L})/gu, "$1 mấy");

/** People do not type like a manual. `more` draws the short forms added later from a stream of its own, so
 *  that data made without it comes out sample for sample as before. */
export function asTyped(text, rnd, more) {
  let s = tidyText(text);
  if (more && more() < 0.1) s = s.replace(/(?<!\p{L})[Qq]uý (\d)(?: năm |\/)(\d{4})/gu, "q$1/$2").replace(/(?<!\p{L})[Qq]uý (\d)/gu, "q$1");
  if (more && more() < 0.1) s = spokenCount(s);
  if (rnd() < 0.1) s = s.replace(/bao nhiêu/g, "bn").replace(/không/g, "ko").replace(/được/g, "đc").replace(/tháng (\d)/g, "t$1");
  if (rnd() < 0.2) s = s.toLocaleLowerCase("vi");
  if (rnd() < 0.12) s = plainLetters(s);
  if (rnd() < 0.25) s = s.replace(/\?$/, "");
  return s;
}

async function openBook(run, book) {
  const reports = [];
  for (const [i, t] of book.tables.entries()) {
    const text = (v) => (v === "" ? "NULL" : `'${v.replaceAll("'", "''")}'`);
    await run(`CREATE OR REPLACE TABLE goc_${i} AS SELECT * FROM (VALUES ${t.rows.map((r) => `(${r.map(text).join(",")})`).join(",")}) x(${t.head.map(name).join(",")})`);
    const report = { ...(await inspect(run, `goc_${i}`)), view: t.name };
    await run(tidyView(report, `v_${i}`));
    await run(`CREATE TABLE ${name(t.name)} AS SELECT * FROM v_${i}`);
    reports.push(report);
  }
  return describe(run, reports);
}

function equal(rows, want) {
  if (rows.length !== want.length) return false;
  return rows.every((row, i) => Object.values(row).length === want[i].length && Object.values(row).every((v, k) => {
    const a = plain(v), b = plain(want[i][k]);
    return typeof b === "number" ? typeof a === "number" && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)) : a === b;
  }));
}

/** A reply with one mistake that small models make; the database or the page then complains. */
function spoil(reply, h) {
  const draw = h.rnd(), kind = Math.floor(draw * 4);
  return (draw < 0.5 && misplace(reply, h)) || spoilAt(kind, reply, h);
}
/** The group looked for among the goods themselves, the mistake that small models make most; null where no group is asked for. */
function misplace(reply, { c: { group, item, list } }) {
  if (!reply.sql.includes(`${group} = '`)) return null;
  const sql = reply.sql.replaceAll(`${group} = '`, `${item} = '`), alone = sql.replace(` JOIN ${list} USING (${item})`, "");
  return { ...reply, sql: alone.includes(group) ? sql : alone };
}
function spoilAt(kind, reply, h) {
  if (kind === 0) return { ...reply, sql: reply.sql.replaceAll(h.c.qty, h.c.qty === "so_luong" ? "soluong" : "so_luong_ban") };
  if (kind === 1) return { ...reply, sentence: reply.sentence.replace(/\{(\w+)\}/, "{ket_qua}") };
  if (kind === 2 && /coalesce/.test(reply.sql)) return { ...reply, sql: reply.sql.replace(/coalesce\((\w+), 0\)/g, "$1") };
  return { ...reply, sql: reply.sql.replaceAll(h.c.sales, "bang_ban_hang") };
}

/** A question without its capitals and question mark, to find the same wording again. */
export const wording = (text) => text.normalize("NFC").toLowerCase().replace(/[\s?.]+$/, "").replace(/\s+/g, " ").trim();

export async function makeSamples({ books, each, seed, held, third = false, visit, avoid = new Set(), wordings }) {
  // With rewritten templates a graded question must not come back in another dress either: the cores are compared.
  const keys = wordings ? cores : (t) => [wording(t)];
  if (wordings) avoid = new Set([...avoid].flatMap(cores));
  const rnd = random(seed), more = wordings && random(seed + 7919), kinds = Object.entries(INTENTS), total = kinds.reduce((s, [, [w]]) => s + w, 0);
  const worlds = Object.keys(WORLDS).filter((w) => Boolean(WORLDS[w].held) === held && Boolean(WORLDS[w].third) === third);
  const out = [], seen = new Set(), dropped = {}, met = new Set();
  let close = 0;
  for (let n = 0; n < books; n++) {
    const book = makeBook(worlds[n % worlds.length], rnd), h = helpers(book), run = await open();
    const tables = await openBook(run, book), system = instructions(tables, book.notes), find = wordings && finder(h, wordings);
    for (let made = 0, tried = 0; made < each && tried < each * 6; tried++) {
      let left = rnd() * total, kind;
      for (const [k, [w]] of kinds) if ((left -= w) < 0) { kind = k; break; }
      let s;
      try {
        s = INTENTS[kind][1](h);
      } catch (e) {
        if (e instanceof Skip) continue;
        throw e;
      }
      const chosen = book.one(s.ask);
      const question = asTyped(wordings ? reworded(chosen, find, wordings, book.one).text : chosen, rnd, more);
      const reply = { plan: tidyText(s.plan), missing: s.missing ?? "", sql: s.sql ?? "", sentence: s.say ? tidyText(book.one(s.say)) : "", formats: s.formats ?? [] };
      const used = reply.sentence.match(/\{([^{}]+)\}/g)?.map((x) => x.slice(1, -1));
      if (used) reply.formats = reply.formats.filter((f) => used.includes(f.column) || s.want.length > 1);
      const hit = keys(question).find((k) => avoid.has(k));
      if (hit !== undefined) met.add(hit);
      if (tooClose(question) || hit !== undefined) { close++; continue; }
      if (seen.has(`${n}|${question}`) || (s.want && s.want.flat().some((v) => Number.isNaN(v) || (v === 0 && rnd() < 0.7)))) continue;
      const good = JSON.stringify(reply), luck = s.sql ? rnd() : 1;
      // One in ten replies repairs a mistake; while training, four in ten of those about a group do. The questions for grading stay as they were.
      const bad = luck < 0.1 ? JSON.stringify(spoil(reply, h)) : !held && luck < 0.4 && misplace(reply, h) ? JSON.stringify(misplace(reply, h)) : null;
      const replies = bad && bad !== good ? [bad, good] : [good];
      let messages;
      const model = async (m) => ((messages = structuredClone(m)), replies.shift());
      const got = await ask({ question, tables, notes: book.notes, run, model, tries: replies.length });
      const right = s.missing ? got.kind === "declined" : got.kind === "answer" && equal(got.rows, s.want);
      if (!right) {
        (dropped[kind] ??= []).push({ question, sql: reply.sql, kind: got.kind, problem: got.steps.at(-1)?.problem, rows: got.rows?.slice(0, 2), want: s.want?.slice(0, 2) });
        continue;
      }
      if (messages[0].content !== system) throw new Error("the prompt is not the page's prompt");
      seen.add(`${n}|${question}`);
      made++;
      await visit?.({ id: `${n}-${made}`, sql: s.sql, kind, world: book.world, ask: question, want: s.want, units: s.formats?.map((f) => f.as), missing: s.missing, tables, notes: book.notes, run });
      out.push({ id: `${held ? "v" : "t"}${seed}-${n}-${made}`, world: book.world, kind, repaired: messages.length > 2, messages: [...messages, { role: "assistant", content: good }] });
    }
  }
  return { out, dropped, close, met: [...met] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: a } = parseArgs({ options: { books: { type: "string", default: "700" }, each: { type: "string", default: "11" }, seed: { type: "string", default: "1" }, held: { type: "boolean", default: false }, avoid: { type: "string" }, wordings: { type: "string" }, out: { type: "string" } } });
  const avoid = new Set(a.avoid ? readFileSync(a.avoid, "utf8").trim().split("\n").map((l) => wording(JSON.parse(l).messages[1].content)) : []);
  const { out, dropped, close } = await makeSamples({ books: Number(a.books), each: Number(a.each), seed: Number(a.seed), held: a.held, avoid, wordings: a.wordings && JSON.parse(readFileSync(a.wordings, "utf8")) });
  mkdirSync(a.out.replace(/[^/]+$/, ""), { recursive: true });
  writeFileSync(a.out, out.map((s) => JSON.stringify(s)).join("\n") + "\n");
  const count = (f) => out.reduce((t, s) => ({ ...t, [f(s)]: (t[f(s)] ?? 0) + 1 }), {});
  console.log(out.length, "samples", JSON.stringify(count((s) => s.kind)), "repaired", count((s) => s.repaired).true ?? 0, "too close to a graded question", close);
  console.log("dropped", JSON.stringify(Object.fromEntries(Object.entries(dropped).map(([k, v]) => [k, v.length]))));
  for (const v of Object.values(dropped)) console.log(JSON.stringify(v[0], (_, x) => (typeof x === "bigint" ? Number(x) : x)).slice(0, 700));
}
