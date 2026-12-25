import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fingerprint, graded } from "../train/grade.mjs";
import { SHOPS } from "../eval/shops.mjs";
import { INTENTS } from "../train/intents.mjs";
import { makeSamples, tooClose } from "../train/make.mjs";
import { WORLDS } from "../train/worlds.mjs";
import { REPLY } from "../eval/ask/agent.js";

const made = await makeSamples({ books: 36, each: 12, seed: 99, held: false });
const held = await makeSamples({ books: 4, each: 8, seed: 5, held: true });

test("every query gives what the records give, and no kind of question is lost", () => {
  assert.deepEqual([made.dropped, held.dropped], [{}, {}]);
  assert.ok(made.out.length > 400);
  assert.ok(new Set(made.out.map((s) => s.kind)).size >= Object.keys(INTENTS).length - 2);
});

test("the last message is the reply to learn, also after a mistake", () => {
  const repaired = made.out.filter((s) => s.repaired);
  assert.ok(repaired.length > 10);
  assert.ok(repaired.every((s) => s.messages.length === 5 && s.messages[3].role === "user"));
  assert.ok(made.out.every((s) => s.messages.at(-1).role === "assistant" && JSON.parse(s.messages.at(-1).content).plan));
});

test("businesses for validation and the graded shops stay out of training", () => {
  assert.ok(made.out.every((s) => !WORLDS[s.world].held) && held.out.every((s) => WORLDS[s.world].held));
  assert.ok(made.out.every((s) => !tooClose(s.messages[1].content)));
  // The third shop came after the data: its wordings are kept out of new data with --avoid train/avoid-third.jsonl.
  const avoided = new Set(readFileSync(new URL("../train/avoid-third.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l).messages[1].content));
  for (const [id, shop] of Object.entries(SHOPS)) {
    for (const x of [...shop.possible, ...shop.impossible]) assert.ok(id === "thu-cung" ? avoided.has(x.ask) : tooClose(x.ask), "the check itself");
    const names = new Set(shop.clean.lines?.map((l) => l.item.name) ?? shop.clean.map((l) => l.item.name));
    for (const w of Object.values(WORLDS)) for (const [name] of w.goods) assert.ok(!names.has(name), name);
  }
});

const read = (name) => readFileSync(new URL(`../train/${name}`, import.meta.url), "utf8");
test("the graded questions are the fixed ones, and the rewordings belong to them", async () => {
  const second = JSON.parse(read("graded-2.json")), seen = new Set();
  for (const [list, fixed, wording, size] of [
    [await graded(), read("graded.sha256").trim(), "reworded.json", 118],
    [await graded(undefined, second), second.sha256, "reworded-2.json", 119],
  ]) {
    const ids = new Map(list.map((q) => [q.id, q.ask])), other = Object.entries(JSON.parse(read(wording)));
    assert.equal(fingerprint(list), fixed);
    assert.ok(other.length === size && other.every(([id, ask]) => ids.has(id) && ask !== ids.get(id)));
    for (const { ask } of list) assert.ok(!seen.has(ask), ask);
    for (const { ask } of list) seen.add(ask);
  }
});

test("the GPU session asks with the page's own reply format", () => assert.deepEqual(JSON.parse(readFileSync(new URL("../train/reply.schema.json", import.meta.url), "utf8")), REPLY));

test("the third set is locked and keeps to its own two businesses", async () => {
  const root = new URL("../", import.meta.url);
  for (const line of readFileSync(new URL("train/third.sha256", root), "utf8").trim().split("\n")) {
    const [want, file] = line.split(/\s+/);
    assert.equal(createHash("sha256").update(readFileSync(new URL(file, root))).digest("hex"), want, file);
  }
  const fixed = JSON.parse(readFileSync(new URL("train/graded-3.json", root), "utf8"));
  const list = await graded(undefined, fixed);
  assert.equal(fingerprint(list), fixed.sha256);
  assert.equal(list.length, 120);
  assert.ok(list.every((q) => WORLDS[q.world].third));
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(new URL("train/reworded-3.json", root), "utf8"))), list.map((q) => q.id));
});
