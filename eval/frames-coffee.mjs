// The twenty questions of the coffee shop with an answer, each filled into the form one by one, without a model.

/** A filled form with nothing but what is named. */
export const form = (table, value, more = {}) => ({ plan: "x", table, value, divide_by: { agg: "none" }, where: [], share_of: [], compare: { how: "none" }, group_by: "", then: { take: "none" }, never_in: "", order: "", limit: 0, show: "so", ...more });
export const v = (agg, times = [], discount = "", minus = []) => ({ agg, times, discount, minus });

const paid = v("sum", ["so_luong", "don_gia"], "giam_gia");
const eq = (column, value) => ({ column, op: "=", value });
const done = eq("trang_thai", "Hoàn thành");
const month = (number) => ({ column: "thoi_gian", part: "month", op: "=", number });
const orders = v("count_distinct", ["ma_don"]);
const of = (value, more) => form("don_hang", value, { show: "tien", ...more, where: more?.where ?? [done] });
const by = (group_by, value, more) => of(value, { group_by, order: "desc", limit: 1, ...more });

const FORMS = {
  "revenue-total": of(paid),
  "revenue-store": of(paid, { where: [done, eq("cua_hang", "Bến Thành"), month(3)] }),
  "orders-may": of(orders, { where: [done, month(5)], show: "so" }),
  "best-store": by("cua_hang", paid, { where: [done, { column: "thoi_gian", part: "quarter", op: "=", number: 2 }] }),
  "best-item": by("mon", v("sum", ["so_luong"]), { show: "so" }),
  basket: of(paid, { divide_by: orders }),
  "cancel-rate": of(orders, { where: [], share_of: [eq("trang_thai", "Đã hủy")], show: "phan_tram" }),
  "cash-share": of(paid, { share_of: [eq("thanh_toan", "Tiền mặt")], show: "phan_tram" }),
  "group-revenue": of(paid, { where: [done, eq("nhom", "Trà")] }),
  "gross-profit": of(v("sum", ["so_luong", "don_gia"], "giam_gia", ["so_luong", "gia_von"]), { where: [done, eq("mon", "Cà phê muối")] }),
  "city-revenue": of(paid, { where: [done, eq("thanh_pho", "Hồ Chí Minh")] }),
  "per-area": by("cua_hang", paid, { divide_by: v("max", ["dien_tich_m2"]) }),
  growth: of(paid, { compare: { how: "change", first: [month(6)], second: [month(5)] } }),
  "discount-cost": of(v("sum", ["so_luong", "don_gia", "giam_gia"])),
  evening: of(orders, { share_of: [{ column: "thoi_gian", part: "hour", op: ">=", number: 18 }], show: "phan_tram" }),
  weekend: of(paid, { where: [done, ...[0, 6].map((number) => ({ column: "thoi_gian", part: "weekday", op: "=", number }))], divide_by: v("count_distinct", ["thoi_gian"]) }),
  // "Both a drink and a cake" and "the store that opened last" have no place in the form.
  "margin-item": form("thuc_don", v("sum", ["gia_von"]), { divide_by: v("sum", ["gia_ban"]), group_by: "mon", order: "asc", limit: 1, show: "phan_tram" }),
  "refund-money": of(paid, { where: [eq("trang_thai", "Hoàn tiền")] }),
};

export function coffee(id) {
  if (!FORMS[id]) throw new Error("the form cannot say this");
  return FORMS[id];
}
