import assert from "node:assert/strict";
import { test } from "node:test";
import { openShop, SHOPS } from "../eval/shops.mjs";
import { load, open } from "../scripts/duck.mjs";
import { records } from "../eval/shops/quan-ca-phe.mjs";
import { check, lockDown } from "../web/lib/engine.js";
import { inspect, tidyView } from "../web/lib/tidy.js";

const run = await open();
const reports = {};
for (const table of ["don_hang", "thuc_don", "cua_hang"]) {
  const file = new URL(`../eval/shops/quan-ca-phe/${table}.csv`, import.meta.url);
  await load(run, `${table}_goc`, file);
  reports[table] = await inspect(run, `${table}_goc`);
  await run(tidyView(reports[table], table));
}
await lockDown(run);
const clean = records();

test("the inspection finds every kind of untidiness that was put in", () => {
  const { repeated, columns } = reports.don_hang;
  const of = (c) => columns.find((x) => x.column === c);
  assert.ok(repeated > 50);
  assert.equal(of("don_gia").kind, "dotted");
  assert.equal(of("giam_gia").kind, "percent");
  assert.equal(of("thoi_gian").kind, "moment");
  assert.equal(of("cua_hang").values, 6);
  assert.ok(of("cua_hang").spellings > 12);
  assert.equal(of("thanh_toan").values, 3);
});

test("the tidy view has exactly the clean records", async () => {
  const [{ n }] = await run("SELECT count(*)::INT AS n FROM don_hang");
  assert.equal(n, clean.length);
});

for (const [id, shop] of Object.entries(SHOPS)) {
  const opened = await openShop(shop);
  for (const q of shop.possible)
    test(`two ways agree: ${id}, ${q.id}`, async () => {
      assert.deepEqual(await check(opened.run, q.sql, shop.tables), { ok: true });
      const got = Object.values((await opened.run(q.sql))[0])[0];
      const want = q.answer(shop.clean);
      if (typeof want === "string") assert.equal(got, want);
      else assert.ok(want !== 0 && Math.abs(Number(got) - want) <= Math.abs(want) * 1e-9, `${got} against ${want}`);
    });
}
