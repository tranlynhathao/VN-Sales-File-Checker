import assert from "node:assert/strict";
import { test } from "node:test";
import { load, open } from "../scripts/duck.mjs";
import { ask, describe } from "../eval/ask/agent.js";
import { namedPeriods, namedValues, offTime, offValue } from "../eval/ask/asked.js";
import { lockDown } from "../web/lib/engine.js";
import { inspect, tidyView } from "../web/lib/tidy.js";

const run = await open();
const reports = [];
for (const table of ["don_hang", "thuc_don", "cua_hang"]) {
  await load(run, `${table}_goc`, new URL(`../eval/shops/quan-ca-phe/${table}.csv`, import.meta.url));
  const report = { ...(await inspect(run, `${table}_goc`)), view: table };
  await run(tidyView(report, table));
  reports.push(report);
}
await lockDown(run);
const tables = await describe(run, reports);
const valueOf = (column) => tables.flatMap((t) => t.columns).find((c) => c.name === column).values;
const [shop, other] = valueOf("cua_hang");
const count = (where) => `SELECT count(*) AS n FROM don_hang${where ? ` WHERE ${where}` : ""}`;

test("periods are read from the question", () => {
  const read = (q) => namedPeriods(q, tables);
  assert.deepEqual(read("doanh thu t4 so với tháng 5").months, [4, 5]);
  assert.deepEqual(read("quy 2 ban bao nhieu").quarters, [2]);
  assert.deepEqual(read("Quý 4/2025 bán được bao nhiêu?"), { months: [], quarters: [4], years: [2025], today: false });
  assert.deepEqual(read("ngày 15/4/2026 thu bao nhiêu").months, [4]);
  assert.equal(read("hôm nay bán mấy đơn").today, true);
  // Not a period: a length, every month, a weekday next to the weekend.
  assert.deepEqual(read("doanh thu từng tháng thế nào").months, []);
  assert.deepEqual(read("gói 6 tháng bán được mấy cái").months, []);
  assert.deepEqual(read("t7 với cn bán được bao nhiêu").months, []);
});

test("a period that the query does not keep to is found", async () => {
  const stop = async (question, where) => !!(await offTime(run, count(where), question, tables));
  assert.equal(await stop("Tháng 4 có mấy đơn?", ""), true);
  assert.equal(await stop("Tháng 4 có mấy đơn?", "month(thoi_gian) = 5"), true);
  assert.equal(await stop("Quý 2 có mấy đơn?", "month(thoi_gian) = 4"), true);
  assert.equal(await stop("Năm 2025 có mấy đơn?", ""), true);
  assert.equal(await stop("Hôm nay có mấy đơn?", ""), true);
});

test("a period that is kept to in another way is left alone", async () => {
  const stop = async (question, where) => offTime(run, count(where), question, tables);
  assert.equal(await stop("Tháng 4 có mấy đơn?", "month(thoi_gian) = 4"), null);
  assert.equal(await stop("Tháng 4 có mấy đơn?", "thoi_gian >= '2026-04-01' AND thoi_gian < '2026-05-01'"), null);
  assert.equal(await stop("Tháng 4 có mấy đơn?", "strftime(thoi_gian, '%Y-%m') = '2026-04'"), null);
  assert.equal(await stop("Quý 2 có mấy đơn?", "quarter(thoi_gian) = 2"), null);
  assert.equal(await stop("Quý 2 có mấy đơn?", "month(thoi_gian) IN (4, 5, 6)"), null);
  assert.equal(await stop("Từ tháng 1 đến tháng 3 có mấy đơn?", "month(thoi_gian) BETWEEN 1 AND 3"), null);
  assert.equal(await stop("Tháng 5 hơn tháng 4 bao nhiêu đơn?", "month(thoi_gian) IN (4, 5)"), null);
  // The file holds 2026 only, so leaving the year out changes nothing.
  assert.equal(await stop("Năm 2026 có mấy đơn?", ""), null);
  assert.equal(await stop("Mỗi tháng có mấy đơn?", ""), null);
});

test("a value of the shop that the query drops or swaps is found", async () => {
  const stop = async (question, where) => !!(await offValue(run, count(where), question, tables));
  assert.equal(await stop(`Cửa hàng ${shop} có mấy dòng?`, ""), true);
  assert.equal(await stop(`Cửa hàng ${shop} có mấy dòng?`, `cua_hang = '${other}'`), true);
  assert.equal(await stop(`cua hang ${shop.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()} co may dong`, ""), true);
  assert.equal(await stop(`Cửa hàng ${shop.toUpperCase()} có mấy dòng?`, `cua_hang = '${shop}'`), false);
});

test("a value named in another sense is left alone", async () => {
  const [done, ...bad] = valueOf("trang_thai");
  const cancelled = bad.find((v) => /hủy/i.test(v)) ?? bad[0];
  const stop = async (question, sql) => offValue(run, sql, question, tables);
  assert.equal(await stop(`Không tính đơn ${cancelled.toLowerCase()} thì còn mấy dòng?`, count("trang_thai = 'Hoàn thành'")), null);
  assert.equal(await stop(`Kể cả đơn ${cancelled.toLowerCase()} thì có mấy dòng?`, count("")), null);
  assert.equal(await stop(`${shop} hay ${other} bán nhiều hơn?`, "SELECT cua_hang, count(*) AS n FROM don_hang GROUP BY cua_hang ORDER BY n DESC"), null);
  assert.equal(await stop("Có mấy đơn?", count("")), null);
  assert.equal(done, namedValues("đơn hoàn thành", tables).found[0].homes[0].value);
});

const reply = (where) => JSON.stringify({ plan: "", missing: "", sql: count(where), sentence: "Có {n} dòng.", formats: [{ column: "n", as: "so" }] });
const scripted = (...replies) => {
  const heard = [];
  return { heard, model: async (messages) => (heard.push(messages.at(-1).content), replies.shift()) };
};

test("the model is told, and a mended query is answered", async () => {
  const s = scripted(reply(""), reply("month(thoi_gian) = 4"));
  const got = await ask({ question: "Tháng 4 có mấy dòng?", tables, notes: [], run, model: s.model });
  assert.equal(got.kind, "answer");
  assert.match(s.heard[1], /tháng 4/);
});

test("a query that stays wrong to the last try gives no figure", async () => {
  const s = scripted(reply(""), reply(""), reply("month(thoi_gian) = 5"));
  const got = await ask({ question: "Tháng 4 có mấy dòng?", tables, notes: [], run, model: s.model });
  assert.equal(got.kind, "unsure");
  assert.match(got.why, /tháng 4/);
  assert.equal(got.rows, undefined);
});
