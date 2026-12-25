// Every sentence the page can write for the sample shop: questions and answers for all calculations,
// splits, numbers of conditions and kinds of period.
//
//   PRINT=1 node --test tests/words.test.mjs     prints them all, to be read

import assert from "node:assert/strict";
import { test } from "node:test";
import { load, open } from "../scripts/duck.mjs";
import { compose, notes, profile, tie, title } from "../web/lib/build.js";
import { describe, schemaText } from "../web/lib/describe.js";
import { lockDown, select } from "../web/lib/engine.js";
import { fill } from "../web/lib/format.js";
import { inspect, tidyView } from "../web/lib/tidy.js";

const run = await open(), reports = [];
for (const table of ["orders", "menu", "stores"]) {
  await load(run, `${table}_raw`, new URL(`../web/data/coffee-shop/${table}.csv`, import.meta.url));
  const report = { ...(await inspect(run, `${table}_raw`)), view: table };
  await run(tidyView(report, table));
  reports.push(report);
}
await lockDown(run);
const menu = await profile(run, reports);

/** Every way of filling the gaps of one table, each gap taking one value of each of its kinds. */
function* choices(table) {
  const own = table.columns.filter((c) => c.kind === "number").map((c) => c.name);
  const ratio = table.all.find((c) => c.kind === "ratio")?.name;
  const texts = table.all.filter((c) => c.values?.length);
  const dates = Object.keys(table.periods);
  const sums = [];
  for (const factors of [[own[0]], own.slice(0, 2)].filter((f, i) => f[0] && (i === 0 || f.length === 2)))
    for (const agg of ["sum", "avg", "max", "min"])
      for (const discount of ratio ? [null, ratio] : [null]) sums.push({ agg, factors, discount });
  const measures = [...sums, { agg: "rows", factors: [] }, ...table.all.slice(0, 3).map((c) => ({ agg: "distinct", factors: [], what: c.name }))];
  const groups = [{ by: "none" }, ...texts.map((c) => ({ by: "column", column: c.name })), ...dates.flatMap((d) => [{ by: "month", column: d }, { by: "quarter", column: d }])];
  const conditions = texts.slice(-3).map((c) => ({ column: c.name, value: c.values.at(-1) }));
  const periods = [null];
  if (dates.length) {
    const { y, m } = table.periods[dates[0]][2] ?? table.periods[dates[0]][0];
    periods.push({ column: dates[0], year: y, month: m }, { column: dates[0], year: y, quarter: Math.ceil(m / 3) }, { column: dates[0], year: y });
  }
  for (const measure of measures)
    for (const group of groups)
      for (let n = 0; n <= conditions.length; n++)
        for (const period of periods) yield { table: table.name, what: null, discount: null, ...measure, group, filters: conditions.slice(0, n), period };
}

const describedTables = await describe(run, reports);
const all = menu.flatMap((t) => [...choices(t)]);
const written = (choice) => {
  const { sentence } = compose(menu, choice);
  return [title(choice, true), sentence];
};

test("every question and answer is a tidy English sentence", () => {
  for (const choice of all) {
    for (const text of written(choice)) {
      assert.match(text, /^(\{group_name\}|[A-Z]).*\.$/, text);
      assert.doesNotMatch(text, /  |\s[.,:]|\.\.|undefined|null|NaN|\bof of\b|\bthe the\b|\ba [aeiou]|highest (largest|smallest)/, text);
      assert.doesNotMatch(text, /[^\x20-\x7e×]/, text);
    }
  }
  assert.ok(all.length > 3000, `${all.length} combinations`);
  if (process.env.PRINT) {
    // one line for each shape: the words change with the calculation, the split and whether there is a condition or a period
    const shapes = new Map();
    for (const c of all) shapes.set([c.agg, c.factors.length, !!c.discount, c.group.by, Math.min(c.filters.length, 2), c.period && (c.period.month ? "m" : c.period.quarter ? "q" : "y"), c.table].join(), c);
    for (const c of shapes.values()) console.log(written(c).join("\n  -> "));
    console.log(schemaText(describedTables));
  }
});

test("what the page says about the tables is in English", () => {
  assert.doesNotMatch(schemaText(describedTables), /[^\x20-\x7e\n×]/);
});

test("answers read well with one row and with many, and dates are written the British way", async () => {
  const base = { table: "orders", what: null, discount: null, factors: [], filters: [], period: { column: "time", year: 2026, month: 3 } };
  const said = async (choice) => {
    const { sql, sentence, formats } = compose(menu, choice);
    const rows = await select(run, sql, 10, ["orders", "menu", "stores"]);
    return fill(sentence, rows[0], formats).map((p) => p.text).join("");
  };
  assert.match(await said({ ...base, period: null, agg: "rows", group: { by: "month", column: "time" } }), /^By month, the number of rows starts at [\d,]+ in Jan 2026\.$/);
  assert.match(await said({ ...base, agg: "sum", factors: ["quantity", "unit_price"], discount: "discount", group: { by: "none" } }), /^The total of quantity × unit_price with discount taken off is [\d,]+ ₫\.$/);
  assert.match(await said({ ...base, agg: "rows", group: { by: "column", column: "store" } }), /^[A-Z][A-Za-z ]+ has the most rows: [\d,]+\.$/);
  assert.match(await said({ ...base, agg: "rows", group: { by: "month", column: "time" } }), /^In Mar 2026, the number of rows is [\d,]+\.$/);
  const by = { group: { by: "column", column: "store" } };
  assert.equal(tie([{ result: 5 }, { result: 5 }, { result: 4 }], by), "One other group has the same figure.");
  assert.equal(tie([{ result: 5 }, { result: 5 }, { result: 5 }], by), "2 other groups have the same figure.");
  assert.equal(tie([{ result: 5 }, { result: 4 }], by), null);
  assert.deepEqual(await notes(run, menu, { ...base, agg: "sum", factors: ["quantity"], discount: "discount", group: { by: "none" } }).then((n) => n.map((x) => x.replace(/[\d,]+\.$/, "N."))), ["Rows with nothing in discount, counted as no discount: N."]);
});
