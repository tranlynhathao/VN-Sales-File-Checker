import assert from "node:assert/strict";
import { test } from "node:test";
import { ask, schemaText } from "../eval/ask/agent.js";
import { framed, frameSchema, translate } from "../eval/ask/frame.js";
import { form, v, coffee } from "../eval/frames-coffee.mjs";
import { says } from "../eval/frames.mjs";
import { openShop, SHOPS } from "../eval/shops.mjs";

const shop = SHOPS["quan-ca-phe"], { run, tables } = await openShop(shop);

test("the hand-filled forms give the answers of the coffee shop", async () => {
  const missed = [];
  for (const q of shop.possible) {
    try {
      const got = await says(q, coffee(q.id), tables, shop.notes, run, shop.clean);
      if (got.grade !== "right") missed.push(q.id);
    } catch {
      missed.push(q.id);
    }
  }
  assert.deepEqual(missed, ["together", "new-store"]); // the form has no words for these two
});

test("the grammar offers only the columns and listed values of the open files", () => {
  const text = JSON.stringify(frameSchema(tables));
  assert.ok(text.includes("Bến Thành") && text.includes("thoi_gian"));
  assert.throws(() => translate(form("don_hang", v("sum", ["khong_co"])), tables), /Không có cột/);
});

test("a form that cannot be turned into a query goes back with its reason, and the model sees its own form again", async () => {
  const sent = [JSON.stringify(form("don_hang", v("sum"))), JSON.stringify({ plan: "x", missing: "tuổi của khách" })], seen = [];
  const talk = async (messages) => (seen.push(structuredClone(messages)), sent[seen.length - 1]);
  const reply = await ask({ question: "Khách bao nhiêu tuổi?", tables, notes: shop.notes, run, model: framed(talk, tables, shop.notes, schemaText) });
  assert.equal(reply.kind, "declined");
  assert.match(reply.steps[0].problem, /value phải nêu cột/);
  assert.equal(seen[1].at(-2).content, sent[0]);
});
