import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { SHOPS } from "../eval/shops.mjs";
import { evaluate, server, summary } from "../eval/run.mjs";
import { grade, reasoned, stated } from "../eval/score.mjs";

const { possible: QUESTIONS, impossible: IMPOSSIBLE } = SHOPS["quan-ca-phe"];

/** A server that answers like a chat API, from a function of the question. */
async function pretend(reply) {
  const http = createServer((q, r) => {
    let body = "";
    q.on("data", (d) => (body += d)).on("end", () => {
      const { messages, response_format } = JSON.parse(body);
      assert.equal(response_format.json_schema.strict, true);
      const content = JSON.stringify(reply(messages[1].content));
      r.setHeader("content-type", "application/json");
      r.end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    });
  });
  await new Promise((ok) => http.listen(0, "127.0.0.1", ok));
  return { base: `http://127.0.0.1:${http.address().port}/v1`, stop: () => http.close() };
}
async function graded(reply) {
  const http = await pretend(reply), rows = [];
  await evaluate({ ...server({ base: http.base, model: "x" }), tries: 1, each: (r) => rows.push(r) });
  http.stop();
  return summary(rows);
}

const no = { plan: "", missing: "cột đó", sql: "", sentence: "", formats: [] };
const yes = (sql, ask = "") => ({ plan: "", missing: "", sql: `SELECT * FROM (${sql}) AS t(x)`, sentence: "Đáp số là {x}.", formats: [{ column: "x", as: /phần trăm|tỉ lệ/i.test(ask) ? "phan_tram" : "so" }] });

test("reference queries score full marks through the whole chain", async () => {
  const s = await graded((ask) => (IMPOSSIBLE.some((q) => q.ask === ask) ? no : yes(QUESTIONS.find((q) => q.ask === ask).sql, ask)));
  assert.deepEqual([s.answerable, s.unanswerable, s.calls, s.input], [{ right: QUESTIONS.length }, { right: IMPOSSIBLE.length }, 25, 250]);
});

test("a confident wrong number counts as wrong, also when nothing could be known", async () => {
  const s = await graded(() => yes("SELECT count(*) FROM don_hang"));
  // A query that ignores the period or the shop the question names is stopped by the page: the visitor gets no figure.
  for (const [part, all] of [[s.answerable, QUESTIONS.length], [s.unanswerable, IMPOSSIBLE.length]]) {
    assert.deepEqual(Object.keys(part).sort(), ["gave_up", "wrong"]);
    assert.equal(part.wrong + part.gave_up, all);
    assert.ok(part.wrong > 0);
  }
});

test("declining a question that has an answer is not right", () => assert.equal(grade(QUESTIONS[0], { kind: "declined" }), "declined"));

const say = (sentence, x, as = "so", ask = "") => stated({ sentence, rows: [{ x }], formats: { x: as } }, { ask })[0];
test("numbers are read the way a visitor reads them", () => {
  assert.equal(say("Chiếm {x}.", 0.419, "phan_tram"), 0.419);
  assert.equal(say("Chiếm {x}%.", 41.9), 0.419);
  assert.equal(say("Chiếm {x}%.", 0.419), 0.00419);
  assert.ok(Number.isNaN(say("Chiếm {x}%.", 0.419, "phan_tram")));
  assert.equal(say("Doanh thu giảm {x}.", 0.03, "phan_tram", "Doanh thu tăng hay giảm bao nhiêu phần trăm?"), -0.03);
  assert.equal(say("Doanh thu tăng {x}.", 0.03, "phan_tram", "Doanh thu tăng hay giảm bao nhiêu phần trăm?"), 0.03);
  assert.equal(say("Đã giảm giá {x}.", 5, "tien"), 5);
});

test("a true answer with a false figure beside it is wrong", () => {
  const reply = (rows, sentence = "Đứng đầu là {a} với {b}.") => ({ kind: "answer", rows, sentence, formats: {} });
  const best = { ask: "Cửa hàng nào bán nhiều nhất?", answer: () => "Bến Thành" };
  assert.equal(grade({ ...best, also: () => [120] }, reply([{ a: "Bến Thành", b: 120 }])), "right");
  assert.equal(grade({ ...best, also: () => [120] }, reply([{ a: "Bến Thành", b: 80 }])), "wrong");
  assert.equal(grade(best, reply([{ a: "Bến Thành", b: 80 }])), "right"); // nobody noted the figure: right, and reported as unchecked
  const table = [["Bờ Hồ", 3], ["Cầu Giấy", 2]], list = { ask: "Xếp hạng cửa hàng", answer: () => "Bờ Hồ", table };
  assert.equal(grade(list, reply([{ a: "Bờ Hồ", b: 3n }, { a: "Cầu Giấy", b: 2n }])), "right");
  assert.equal(grade(list, reply([{ a: "Bờ Hồ", b: 3n }])), "wrong"); // half of the list
  assert.equal(grade(list, reply([{ a: "Bờ Hồ", b: 3n }, { a: "Cầu Giấy", b: 1n }])), "wrong");
  const growth = { ask: "Doanh thu tăng hay giảm bao nhiêu phần trăm?", answer: () => 0.05 };
  assert.equal(grade(growth, reply([{ a: 0.05 }], "Doanh thu giảm {a}.")), "wrong");
  assert.equal(grade({ ask: "Hai nhóm lệch nhau bao nhiêu?", answer: () => -40 }, reply([{ a: 40 }], "Hai nhóm lệch nhau {a}.")), "right");
});

test("a reason for declining has to name the missing thing", () => {
  assert.equal(reasoned({ missing: "nhân viên" }, "cột nhân viên bán hàng"), true);
  assert.equal(reasoned({ missing: "nhân viên" }, "dữ liệu của tháng 3"), false);
});

test("a figure counts as it can be read on the page, not as it is in the result", () => {
  const rate = { ask: "Đơn bị hủy chiếm bao nhiêu phần trăm?", answer: () => 0.125 }, count = { ask: "Tháng 5 có bao nhiêu đơn?", answer: () => 12 }, money = { ask: "Doanh thu là bao nhiêu?", answer: () => 5e6 };
  const as = (q, v, unit, end = ".") => grade(q, { kind: "answer", sentence: `Là {x}${end}`, rows: [{ x: v }], formats: { x: unit } });
  assert.deepEqual([as(rate, 0.125, "phan_tram"), as(rate, 12.5, "so", "%."), as(rate, 0.125, "tien"), as(rate, 0.125, "so")], ["right", "right", "wrong", "wrong"]);
  assert.deepEqual([as(count, 12, "so"), as(count, 12, "tien"), as(count, 12, "phan_tram")], ["right", "wrong", "wrong"]);
  assert.deepEqual([as(money, 5e6, "tien"), as(money, 5e6, "so"), as(money, 5e6, "phan_tram")], ["right", "right", "wrong"]);
});

test("a date has to be the same day, not one within a tenth of a percent", () => {
  const first = { ask: "Ngày nào mở cửa?", answer: () => new Date("2026-03-01") }, on = (d) => grade(first, { kind: "answer", sentence: "Ngày {x}.", rows: [{ x: new Date(d) }], formats: { x: "ngay" } });
  assert.deepEqual([on("2026-03-01"), on("2026-03-08")], ["right", "wrong"]);
});
