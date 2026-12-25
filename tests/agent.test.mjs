import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTES } from "../eval/questions.mjs";
import { load, open } from "../scripts/duck.mjs";
import { ask, describe, instructions } from "../eval/ask/agent.js";
import { check, lockDown, strayed } from "../web/lib/engine.js";
import { fill, show } from "../web/lib/format.js";
import { inspect, tidyView } from "../web/lib/tidy.js";

const run = await open();
const reports = [];
for (const table of ["don_hang", "thuc_don", "cua_hang"]) {
  await load(run, `${table}_goc`, new URL(`../web/data/quan-ca-phe/${table}.csv`, import.meta.url));
  const report = { ...(await inspect(run, `${table}_goc`)), view: table };
  await run(tidyView(report, table));
  reports.push(report);
}
await lockDown(run);
const tables = await describe(run, reports);

const reply = (r) => JSON.stringify({ plan: "", missing: "", sql: "", sentence: "", formats: [], ...r });
const GOOD = reply({
  sql: "SELECT count(DISTINCT ma_don) AS so_don FROM don_hang WHERE trang_thai = 'Hoàn thành' AND month(thoi_gian) = 5",
  sentence: "Tháng 5 có {so_don} đơn hoàn thành.",
  formats: [{ column: "so_don", as: "so" }],
});
/** A model that gives these replies in turn and remembers what it was told. */
function scripted(...replies) {
  const heard = [];
  const model = async (messages) => (heard.push(messages.at(-1).content), replies.shift());
  return { model, heard };
}
const put = (s, more) => ask({ question: "Tháng 5 có bao nhiêu đơn hoàn thành?", tables, notes: NOTES, run, model: s.model, ...more });
// Some tests are about other mistakes, so their question names no period and no value for the query to keep to.
const plain = (s, more) => put(s, { question: "Kết quả là gì?", ...more });

test("the model is told names, types, lists and date ranges, and no row", () => {
  const text = instructions(tables, NOTES);
  assert.match(text, /thoi_gian \(ngày giờ\): từ 01\/01\/2026 đến 30\/06\/2026/);
  assert.match(text, /trang_thai \(chữ\): gồm: Hoàn thành; Hoàn tiền; Đã hủy/);
  assert.match(text, /ma_don \(chữ\): \d+ giá trị khác nhau, lặp lại trên nhiều dòng/);
  assert.equal(text.match(/lặp lại trên nhiều dòng$/gm).length, 1); // only the order number, not the lists or the prices
  assert.doesNotMatch(text, /HD\d{5}/);
});

test("a good reply is answered with the number of the query", async () => {
  const r = await put(scripted(GOOD));
  assert.equal(r.kind, "answer");
  assert.equal(r.steps.length, 1);
  const text = fill(r.sentence, r.rows[0], r.formats).map((p) => p.text).join("");
  assert.equal(text, `Tháng 5 có ${show(r.rows[0].so_don, "so")} đơn hoàn thành.`);
  assert.ok(Number(r.rows[0].so_don) > 100);
});

test("a number written by the model is sent back, one from the question is not", async () => {
  const s = scripted(reply({ ...JSON.parse(GOOD), sentence: "Tháng 5 có 812 đơn, tức {so_don}." }), GOOD);
  const r = await put(s);
  assert.equal(r.kind, "answer");
  assert.match(s.heard[1], /812/);
  assert.equal(r.steps[0].problem.includes("812"), true);
});

test("an error of the database goes back to the model", async () => {
  const s = scripted(reply({ sql: "SELECT count(*) AS n FROM don_hang WHERE thang = 5", sentence: "Có {n} đơn." }), GOOD);
  assert.equal((await put(s)).kind, "answer");
  assert.match(s.heard[1], /thang/);
});

test("an empty result is questioned once, then accepted as empty", async () => {
  const none = reply({ sql: "SELECT mon FROM don_hang WHERE cua_hang = 'Ben Thanh'", sentence: "Món đó là {mon}." });
  assert.equal((await put(scripted(none, GOOD))).kind, "answer");
  assert.equal((await plain(scripted(none, none))).kind, "empty");
});

test("declining names what is missing; giving up is not an answer", async () => {
  const no = scripted(reply({ missing: "nhân viên" }));
  assert.deepEqual([(await put(no)).kind, (await put(scripted("xin chào", "xin chào"), { tries: 2 })).kind], ["declined", "failed"]);
});

test("a model in two minds is asked once, then its doubt is believed", async () => {
  const torn = reply({ ...JSON.parse(GOOD), missing: "nhân viên" });
  assert.equal((await put(scripted(torn, GOOD))).kind, "answer");
  assert.equal((await put(scripted(torn, torn))).kind, "declined");
  assert.equal((await put(scripted(reply({ ...JSON.parse(GOOD), missing: "Không thiếu gì." })))).kind, "answer");
});

test("a column may have any name, also with Vietnamese marks", async () => {
  const r = await plain(scripted(reply({ sql: 'SELECT count(*) AS "số đơn" FROM don_hang', sentence: "Có {số đơn} đơn." })));
  assert.match(fill(r.sentence, r.rows[0], r.formats).map((p) => p.text).join(""), /^Có [\d.]+ đơn\.$/);
});

test("the model is told how tables join and that a share is a fraction", () => {
  const text = instructions(tables);
  assert.match(text, /don_hang nối với thuc_don qua cột mon/);
  assert.match(text, /giam_gia \(tỉ lệ, 0\.1 là 10%\)/);
});

for (const [why, sql] of [
  ["the untidy copy", "SELECT * FROM don_hang_goc"],
  ["the untidy copy inside WITH", "WITH a AS (SELECT * FROM don_hang_goc) SELECT * FROM a"],
  ["the untidy copy in a subquery", "SELECT (SELECT count(*) FROM don_hang_goc) AS n"],
  ["system tables", "SELECT * FROM duckdb_settings()"],
  ["a name in WITH that covers for the untidy copy", "SELECT (SELECT count(*) FROM don_hang_goc) AS n, (WITH don_hang_goc AS (SELECT 1 AS x) SELECT x FROM don_hang_goc) AS m"],
  ["another schema", "SELECT * FROM information_schema.tables"],
])
  test(`out of reach: ${why}`, async () => assert.equal((await check(run, sql, ["don_hang"])).ok, false));

test("names defined in WITH and joins stay within reach", async () => {
  const sql = "WITH a AS (SELECT mon, sum(so_luong) AS n FROM don_hang GROUP BY 1) SELECT nhom, sum(n) FROM a JOIN thuc_don USING (mon) GROUP BY 1";
  assert.deepEqual(await check(run, sql, ["don_hang", "thuc_don"]), { ok: true });
});

test("numbers are written the Vietnamese way", () => {
  assert.equal(show(1234567.4, "tien"), "1.234.567 đ");
  assert.equal(show(0.1234, "phan_tram"), "12,3%");
  assert.equal(show(new Date(Date.UTC(2026, 2, 5, 8, 5))), "05/03/2026 08:05");
  assert.equal(show(null), "không có");
});

test("a query that loses the rows without a discount goes back to the model", async () => {
  const paid = (off) => reply({ sql: `SELECT sum(so_luong * don_gia * (1 - ${off})) AS tien FROM don_hang`, sentence: "Thu {tien}." });
  const s = scripted(paid("giam_gia"), paid("coalesce(giam_gia, 0)"));
  const r = await plain(s);
  assert.deepEqual([r.kind, r.steps.length], ["answer", 2]);
  assert.match(s.heard[1], /giam_gia có ô trống/);
  assert.equal((await plain(scripted(paid("giam_gia"), paid("giam_gia")), { tries: 2 })).kind, "failed");
});

test("a share is not multiplied by 100 twice, and a lost last day goes back", async () => {
  const part = (sql, sentence = "Chiếm {x} phần trăm số dòng.") => reply({ sql: `SELECT ${sql} AS x FROM don_hang`, sentence, formats: [{ column: "x", as: "phan_tram" }] });
  const s = scripted(part("count(giam_gia) * 100.0 / count(*)"), part("count(giam_gia) / count(*)"));
  const r = await plain(s);
  assert.deepEqual([r.kind, r.steps.length, r.sentence], ["answer", 2, "Chiếm {x} số dòng."]);
  assert.match(s.heard[1], /Bỏ phép nhân 100/);
  assert.equal((await plain(scripted(part("sum(so_luong) / 1000000", "Là {x}%.")))).sentence, "Là {x}.");
  const half = (limit) => reply({ sql: `SELECT count(*) AS n FROM don_hang WHERE ${limit}`, sentence: "Có {n} dòng." });
  const t = scripted(half("thoi_gian BETWEEN '2026-01-01' AND '2026-06-30'"), half("thoi_gian::DATE BETWEEN '2026-01-01' AND '2026-06-30'"));
  assert.equal(Number((await plain(t)).rows[0].n), 7781);
  assert.match(t.heard[1], /mất trọn ngày đó/);
});

test("a value looked for in the wrong column is pointed to where it is, once", async () => {
  const lists = tables.flatMap((t) => t.columns.filter((c) => c.values).map((c) => `${t.name}.${c.name}`));
  assert.ok(lists.includes("thuc_don.nhom") && lists.includes("don_hang.trang_thai"), lists.join());
  const group = tables.find((t) => t.name === "thuc_don").columns.find((c) => c.name === "nhom").values[0];
  const wrong = reply({ sql: `SELECT sum(so_luong) AS so_mon FROM don_hang WHERE trang_thai = '${group}'`, sentence: "Bán {so_mon} món.", formats: [{ column: "so_mon", as: "so" }] });
  const right = reply({ sql: `SELECT sum(so_luong) AS so_mon FROM don_hang JOIN thuc_don USING (mon) WHERE nhom = '${group}'`, sentence: "Bán {so_mon} món.", formats: [{ column: "so_mon", as: "so" }] });
  const s = scripted(wrong, right), got = await plain(s);
  assert.equal(got.kind, "answer");
  assert.match(s.heard[1], /Cột trang_thai không có giá trị .* nằm ở cột nhom của bảng thuc_don \(don_hang nối với thuc_don qua cột mon\)/);

  const stubborn = await plain(scripted(wrong, wrong, wrong)); // the same again: said once, then the page tells the visitor it found nothing
  assert.equal(stubborn.kind, "empty");
});

test("values in their own column, names the query makes itself and unlisted columns raise nothing", async () => {
  const quiet = async (sql) => assert.deepEqual(await strayed(run, sql, tables), [], sql);
  await quiet("SELECT 1 FROM don_hang WHERE trang_thai IN ('Hoàn thành', 'Đã hủy')");
  await quiet("SELECT 1 FROM (SELECT CASE WHEN so_luong > 2 THEN 'lớn' ELSE 'nhỏ' END AS trang_thai FROM don_hang) WHERE trang_thai = 'lớn'");
  await quiet("SELECT 1 FROM don_hang WHERE ma_don = 'X-1'");
  const seen = async (sql) => (await strayed(run, sql, tables)).map((f) => [f.column, f.value, f.at.length]);
  assert.deepEqual(await seen("SELECT 1 FROM don_hang WHERE trang_thai IN ('Hoàn thành', 'Xong')"), [["trang_thai", "Xong", 0]]);
  assert.deepEqual(await seen("SELECT count(*) FILTER (trang_thai <> 'Huỷ') FROM don_hang"), [["trang_thai", "Huỷ", 0]]);
});
