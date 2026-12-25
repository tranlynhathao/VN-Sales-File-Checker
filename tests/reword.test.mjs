import assert from "node:assert/strict";
import { test } from "node:test";
import { finder, reworded } from "../train/reword.mjs";
import { fill } from "../train/slots.mjs";

const h = { M: "doanh thu", K: "đơn", I: "sản phẩm", U: "cái", cats: [], done: "Đã giao", w: { cats: [] } };
const say = (question, template, form) => reworded(question, finder(h, { [template]: [form] }), { [template]: [form] }, (list) => list.at(-1)).text;

test("a number inside a name stays in the question", () => {
  assert.equal(say("Doanh thu của dòng máy Điều hòa 2 chiều là bao nhiêu?", "[TIEN] của [HANG1] là bao nhiêu", "[TIEN] [HANG1] được mấy ạ"), "Doanh thu dòng máy Điều hòa 2 chiều được mấy ạ?");
});

test("two numbers in one template keep their own values", () => {
  assert.equal(say("Doanh thu tháng 5 năm 2025 là bao nhiêu?", "[TIEN] tháng [SO] năm [SO] là bao nhiêu", "[TIEN] tháng [SO] năm [SO] bao nhiêu vậy"), "Doanh thu tháng 5 năm 2025 bao nhiêu vậy?");
  assert.equal(fill("sau [SO] giờ, cả đúng [SO] giờ", { SO: "18" }), "sau 18 giờ, cả đúng 18 giờ");
});
