// The sample questions of the page: each figure that the page shows is worked out again in plain JavaScript
// from the clean records, before any untidiness was added.

import assert from "node:assert/strict";
import { test } from "node:test";
import { load, open } from "../scripts/duck.mjs";
import { records } from "../scripts/make_shop.mjs";
import { lockDown, select } from "../web/lib/engine.js";
import { inspect, tidyView } from "../web/lib/tidy.js";
import { fill } from "../web/lib/format.js";
import { WORKED } from "../web/data/coffee-shop/exercises.js";

const run = await open();
for (const table of ["orders", "menu", "stores"]) {
  await load(run, `${table}_raw`, new URL(`../web/data/coffee-shop/${table}.csv`, import.meta.url));
  await run(tidyView(await inspect(run, `${table}_raw`), table));
}
await lockDown(run);

const done = records().filter((l) => l.status === "Completed");
const paid = (l) => l.quantity * l.item.price * (1 - l.off / 100);
const sum = (lines, of = paid) => lines.reduce((s, l) => s + of(l), 0);
const byStore = Object.entries(Object.groupBy(done, (l) => l.store.name)).map(([store, lines]) => ({ store, revenue: sum(lines) })).sort((a, b) => b.revenue - a.revenue);
const BY_HAND = [
  [{ revenue: sum(done.filter((l) => l.store.name === "Central Market" && l.at.getUTCMonth() === 2)) }],
  byStore,
  [{ share: sum(done.filter((l) => l.pay === "Cash")) / sum(done) }],
  [{ gross_profit: sum(done.filter((l) => l.item.name === "Salt coffee"), (l) => paid(l) - l.quantity * l.item.cost) }],
];

test("the sample questions give the figures worked out by hand", async () => {
  for (const [k, want] of BY_HAND.entries()) {
    const w = WORKED[k], got = await select(run, w.sql, 1000, ["orders", "menu", "stores"]);
    assert.equal(got.length, want.length, w.ask);
    got.forEach((row, i) => {
      for (const [column, value] of Object.entries(want[i]))
        if (typeof value === "number") assert.ok(Math.abs(row[column] - value) < 1e-6 * Math.max(1, Math.abs(value)), `${w.ask} ${column}: ${row[column]} is not ${value}`);
        else assert.equal(row[column], value, w.ask);
    });
    console.log(w.ask, fill(w.sentence, got[0], Object.fromEntries(w.formats.map((f) => [f.column, f.as]))).map((p) => p.text).join(""));
  }
});
