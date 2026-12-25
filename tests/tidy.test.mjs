import assert from "node:assert/strict";
import { test } from "node:test";
import { open } from "../scripts/duck.mjs";
import { compose, first, profile } from "../web/lib/build.js";
import { inspect, repairs, tidyView } from "../web/lib/tidy.js";

async function tidied(values, options) {
  const run = await open();
  await run(`CREATE TABLE t AS SELECT * FROM (VALUES ${values.map((v, i) => `('${i}', '${v}')`).join(", ")}) x(i, ten)`);
  const report = await inspect(run, "t");
  await run(tidyView(report, "v", options));
  return { fixes: await repairs(run, report), out: (await run("SELECT ten FROM v ORDER BY i::INT")).map((r) => r.ten) };
}

test("a proper name wins over a more frequent one in small letters or capitals", async () => {
  const { fixes, out } = await tidied(["minh khai ", "minh khai", "MINH KHAI", "Minh Khai", "Láng Hạ"]);
  assert.deepEqual(out, ["Minh Khai", "Minh Khai", "Minh Khai", "Minh Khai", "Láng Hạ"]);
  const names = fixes.find((f) => f.id === "spelling" && f.column === "ten");
  assert.equal(names.count, 3);
  assert.equal(names.groups[0].keep, "Minh Khai");
});

test("without a mixed spelling the most used one stays", async () => {
  assert.deepEqual((await tidied(["kg", "KG", "kg"])).out, ["kg", "kg", "kg"]);
});

test("the two Unicode forms of one name become one", async () => {
  const { out } = await tidied(["Bờ Hồ".normalize("NFD"), "Bờ Hồ"]);
  assert.equal(new Set(out).size, 1);
});

test("a repair that is switched off leaves the values as typed", async () => {
  assert.deepEqual((await tidied(["minh khai ", "Minh Khai"], { spelling: false })).out, ["minh khai ", "Minh Khai"]);
});

for (const [why, typed, want] of [
  ["dots between thousands, also beside small amounts", ["900", "45.000", "1.250.000"], [900, 45000, 1250000]],
  ["commas between thousands", ["45,000", "1,250,000"], [45000, 1250000]],
  ["a currency sign", ["45.000đ", "0đ", "1.250.000 VNĐ", "39,000 ₫"], [45000, 0, 1250000, 39000]],
  ["a decimal comma", ["12,5", "3,25", "4"], [12.5, 3.25, 4]],
  ["a share", ["10%", "7,5 %"], [0.1, 0.075]],
  ["telephone numbers keep their zero", ["0901234567", "0912345678"], ["0901234567", "0912345678"]],
])
  test(`numbers: ${why}`, async () => assert.deepEqual((await tidied(typed)).out.map((v) => (typeof v === "string" ? v : Number(v))), want));

for (const [why, typed, want] of [
  ["day first", ["03/04/2026", "25/12/2026"], ["2026-04-03", "2026-12-25"]],
  ["month first, when a day above 12 shows it", ["03/04/2026", "12/25/2026"], ["2026-03-04", "2026-12-25"]],
  ["year first", ["2026-04-03"], ["2026-04-03"]],
])
  test(`dates: ${why}`, async () => assert.deepEqual((await tidied(typed)).out.map(String), want));

test("English headings are recognised the way Vietnamese ones are", async () => {
  const run = await open();
  for (const [table, head] of [["vi", "don_gia, so_luong, giam_gia"], ["accented", '"Đơn giá", "Số lượng", "Giảm giá"'], ["en", '"Unit price", "Qty", "Discount"']]) {
    await run(`CREATE TABLE ${table}_raw AS SELECT * FROM (VALUES ('45.000', '2', '10%'), ('30.000', '1', '5%')) x(${head})`);
    const report = { ...(await inspect(run, `${table}_raw`)), view: table };
    await run(tidyView(report, table));
    const choice = first(await profile(run, [report]));
    assert.equal(choice.factors.length, 2, table); // quantity × unit price
    assert.ok(choice.discount, table);
    assert.equal(compose(await profile(run, [report]), choice).formats.result, "tien", table);
  }
});
