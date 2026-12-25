import assert from "node:assert/strict";
import { test } from "node:test";
import { cores } from "../train/core.mjs";
import { gradedKeys, judge } from "../train/filter-rewrites.mjs";

const same = (a, b) => cores(a).some((x) => cores(b).includes(x));

test("address, particles, accents and short forms do not make a new question", () => {
  assert.ok(same("Doanh thu tháng 5 là bao nhiêu?", "Thưa bác, cho con hỏi doanh thu t5 là bn ạ"));
  assert.ok(same("Có bao nhiêu đơn trong quý 3 năm 2026?", "Chị ơi có mấy đơn trong q3/2026 vậy"));
  assert.ok(same("Thu bao nhiêu tiền", "thu nhiêu tiền nhỉ"));
  assert.ok(!same("Doanh thu tháng 5 là bao nhiêu?", "Doanh thu tháng 6 là bao nhiêu?"));
  assert.ok(!same("Món nào bán chạy nhất", "Món nào bán ít nhất"));
});

test("a rewrite that is a graded question with an address around it is dropped", () => {
  const graded = gradedKeys(["Doanh thu tháng 5 là bao nhiêu?"]), t = "[TIEN] [KY1] là bao nhiêu", form = "Bác ơi, [TIEN] [KY1] là bao nhiêu ạ?";
  assert.equal(judge(t, form, new Set(), graded, "Bác ơi, doanh thu tháng 5 là bao nhiêu ạ?"), "a graded question");
  assert.equal(judge(t, form, new Set(), graded, "Bác ơi, tiền khám tháng 7 là bao nhiêu ạ?"), null);
});

test("a count that became a yes or no question is dropped", () => {
  const t = "Có bao nhiêu [LUOT] [TT]", why = (form) => judge(t, form, new Set(), gradedKeys([]));
  assert.equal(why("Có [LUOT] [TT] không đây?"), "yes or no");
  assert.equal(why("Tiệm có mấy [LUOT] [TT] chưa ạ?"), "yes or no");
  assert.equal(why("Hỏi xem [LUOT] [TT] thế nào?"), "yes or no");
  assert.equal(why("Cho em hỏi có bao nhiêu [LUOT] [TT] không ạ?"), null);
  assert.equal(why("Mấy [LUOT] [TT] vậy?"), null);
});
