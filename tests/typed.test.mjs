import assert from "node:assert/strict";
import { test } from "node:test";
import { asTyped } from "../train/make.mjs";

// The stream of the old rules never fires; the new stream always does.
const never = () => 0.99, always = () => 0;
const typed = (s) => asTyped(s, never, always);

test("a quarter is written short", () => {
  assert.equal(typed("Doanh thu quý 3 năm 2026"), "Doanh thu q3/2026");
  assert.equal(typed("Quý 1 thu được mấy đồng"), "q1 thu được mấy đồng");
  assert.equal(typed("Lãi quý 2/2025"), "Lãi q2/2025");
});

test("bao nhiêu becomes nhiêu or mấy only where Vietnamese allows it", () => {
  assert.equal(typed("Doanh thu tháng 5 là bao nhiêu?"), "Doanh thu tháng 5 là nhiêu?");
  assert.equal(typed("Thu bao nhiêu tiền vậy"), "Thu nhiêu tiền vậy");
  assert.equal(typed("Có bao nhiêu đơn bị hủy?"), "Có mấy đơn bị hủy?");
  assert.equal(typed("Chiếm bao nhiêu phần trăm"), "Chiếm mấy phần trăm");
  assert.equal(typed("So với tháng 4, bao nhiêu khách quay lại"), "So với tháng 4, bao nhiêu khách quay lại");
});

test("without the new stream a question is typed as before", () => {
  assert.equal(asTyped("Có bao nhiêu đơn trong quý 3 năm 2026?", never), "Có bao nhiêu đơn trong quý 3 năm 2026?");
});
