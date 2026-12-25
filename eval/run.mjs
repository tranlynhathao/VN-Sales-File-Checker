// Ask every question to one model and grade what a visitor would read.
//
//   MODEL_KEY=... node eval/run.mjs --base http://localhost:8080/v1 --file model.gguf --shop quan-ca-phe --out results.jsonl
//
// --file names the model by the checksum of its file; for a hosted model give --model NAME instead.
// --replay old.jsonl asks nobody: it puts the replies stored there through the current page and grader.
// --tries 1 is one query in one go, --tries 3 lets the model repair it. Works with any server that
// speaks the OpenAI chat format. A run that was cut short goes on where it stopped, if nothing changed since.

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ask, schemaText } from "./ask/agent.js";
import { framed } from "./ask/frame.js";
import { beside, grade, hit, reasoned } from "./score.mjs";
import { openShop, SHOPS } from "./shops.mjs";

export function server({ base, model, key, extra = {} }) {
  const used = { calls: 0, input: 0, output: 0 };
  const talk = async (messages, schema) => {
    const reply = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }) },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: 600, // a full reply takes about 120, the longest in training 250; a model that rambles on is stopped
        response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema } },
        ...extra,
      }),
      signal: AbortSignal.timeout(600_000),
    });
    if (!reply.ok) throw new Error(`${reply.status} ${(await reply.text()).slice(0, 300)}`);
    const { choices, usage } = await reply.json();
    used.calls++;
    used.input += usage?.prompt_tokens ?? 0;
    used.output += usage?.completion_tokens ?? 0;
    return choices[0].message.content ?? "";
  };
  return { talk, used };
}

const lines = async (file) => (await readFile(file, "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l));

/** Speaks for a model with the replies of an earlier run. At temperature 0 the same page gets the same replies. */
export async function replay(file) {
  const used = { calls: 0, input: 0, output: 0 }, stored = new Map((await lines(file)).map((r) => [r.id, { ...r, left: [...r.replies] }]));
  const talk = async (_, __, id) => {
    const r = stored.get(id);
    if (!r?.left.length) throw new Error(`${file} has no further reply to ${id}: the page asks something else now`);
    if (r.left.length === r.replies.length) for (const k of ["input", "output"]) used[k] += r[k];
    used.calls++;
    return r.left.shift();
  };
  return { talk, used };
}

/** Options that both graders share, and the model they lead to. */
export const OPTIONS = { base: { type: "string" }, model: { type: "string" }, file: { type: "string" }, replay: { type: "string" }, frame: { type: "boolean", default: false }, out: { type: "string" }, extra: { type: "string", default: '{"temperature":0,"seed":0,"chat_template_kwargs":{"enable_thinking":false}}' } };
export async function connect({ base, model, file, replay: old, extra }) {
  if (old) {
    const { model, extra } = JSON.parse(await readFile(`${old}.settings.json`, "utf8"));
    return { ...(await replay(old)), who: { model, extra, replayed: createHash("sha256").update(await readFile(old)).digest("hex") } };
  }
  if (file) {
    const hash = createHash("sha256");
    for await (const part of createReadStream(file)) hash.update(part);
    model = hash.digest("hex");
  }
  if (!model) throw new Error("Say which model answers: --file model.gguf, or --model NAME for a hosted one.");
  return { ...server({ base, model, key: process.env.MODEL_KEY, extra: JSON.parse(extra) }), who: { model, extra } };
}

export async function evaluate({ talk, used, tries, frame, shop = SHOPS["quan-ca-phe"], done = new Set(), each = () => {} }) {
  const { run, tables } = await openShop(shop);
  for (const q of [...shop.possible, ...shop.impossible])
    if (!done.has(q.id)) await each(await putOne({ q, run, tables, notes: shop.notes, clean: shop.clean, talk, used, tries, frame }));
}

/** One question to one model, graded, with everything that was said. */
export async function putOne({ q, run, tables, notes, clean, talk, used, tries, frame }) {
  const before = { ...used }, start = performance.now(), replies = [];
  const model = async (...a) => (replies.push(await talk(...a, q.id)), replies.at(-1));
  const reply = await ask({ question: q.ask, tables, notes, run, model: frame ? framed(model, tables, notes, schemaText) : model, tries });
  return {
    id: q.id,
    possible: !q.missing,
    grade: grade(q, reply, clean),
    ...(q.missing ? { reasoned: reply.kind === "declined" && reasoned(q, reply.missing) } : reply.kind === "answer" && { hit: hit(q, reply, clean), beside: beside(q, reply, clean) }),
    kind: reply.kind,
    seconds: (performance.now() - start) / 1000,
    calls: used.calls - before.calls,
    input: used.input - before.input,
    output: used.output - before.output,
    first: reply.rows?.[0],
    steps: reply.steps,
    replies,
  };
}

export function summary(rows) {
  const count = (list) => list.reduce((t, r) => ({ ...t, [r.grade]: (t[r.grade] ?? 0) + 1 }), {});
  const total = (f) => rows.reduce((t, r) => t + r[f], 0);
  // What the same replies would give without a second try: at temperature 0 the first reply does not change.
  const once = rows.map((r) => ({ ...r, grade: r.steps.length === 1 && r.kind !== "failed" ? r.grade : "gave_up" }));
  return {
    once: { answerable: count(once.filter((r) => r.possible)), unanswerable: count(once.filter((r) => !r.possible)) },
    answerable: count(rows.filter((r) => r.possible)),
    unanswerable: count(rows.filter((r) => !r.possible)),
    reasoned: rows.filter((r) => r.reasoned).length,
    unchecked: rows.filter((r) => r.grade === "right" && r.beside === "unchecked").length,
    // Wrong only because of a figure beside the right answer that is not in the expected table: to be read one by one.
    beside: rows.filter((r) => r.grade === "wrong" && r.hit && r.beside === "false").length,
    calls: total("calls"),
    input: total("input"),
    output: total("output"),
    seconds: Math.round(total("seconds")),
  };
}

/**
 * Rows of an earlier, cut run. They count only if everything was the same: model file, code, questions, settings.
 * The first run writes these beside its results; any later one with a difference stops here.
 */
export async function resume(out, settings, files) {
  const hash = createHash("sha256");
  for (const f of files) hash.update(await readFile(f));
  const now = JSON.stringify({ ...settings, code: hash.digest("hex") }, null, 1), note = `${out}.settings.json`;
  const before = await readFile(note, "utf8").catch(() => null);
  if (before && before !== now) throw new Error(`${out} holds answers given under other conditions:\n${before}\nnow:\n${now}`);
  await writeFile(note, now);
  return lines(out).catch(() => []);
}
/** What decides an answer and its grade. */
export const DECIDES = ["./ask/agent.js", "./ask/asked.js", "../web/lib/engine.js", "../web/lib/format.js", "./ask/frame.js", "../web/lib/tidy.js", "./score.mjs", "./run.mjs"].map((f) => new URL(f, import.meta.url));

const plain = (_, v) => (typeof v === "bigint" ? Number(v) : v);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: a } = parseArgs({
    options: { ...OPTIONS, shop: { type: "string", default: "quan-ca-phe" }, tries: { type: "string", default: "3" } },
  });
  const { talk, used, who } = await connect(a);
  const rows = await resume(a.out, { ...who, shop: a.shop, tries: a.tries, ...(a.frame && { frame: true }) }, [...DECIDES, ...["./questions.mjs", "./shops.mjs"].map((f) => new URL(f, import.meta.url))]);
  await evaluate({
    talk,
    used,
    tries: Number(a.tries),
    frame: a.frame,
    shop: SHOPS[a.shop],
    done: new Set(rows.map((r) => r.id)),
    each: async (r) => {
      rows.push(r);
      await appendFile(a.out, JSON.stringify(r, plain) + "\n");
      console.log(r.id.padEnd(15), r.grade.padEnd(9), `${r.seconds.toFixed(1)} s`, `${r.calls} calls`);
    },
  });
  console.log(JSON.stringify(summary(rows)));
}
