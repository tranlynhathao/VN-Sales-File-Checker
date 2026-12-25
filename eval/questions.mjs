// Questions a shop owner would ask, with answers computed from the clean records.
//
// `answer` works on the records before any untidiness was added. `sql` is a reference query for
// the tidy view: a test checks that both ways agree, so a mistake in one of them shows.
// Money is in dong; shares are fractions.

import { MENU, STORES } from "../scripts/make_shop.mjs";

const sold = (l) => l.status === "Hoàn thành";
const paid = (l) => (l.item.price * l.quantity * (100 - l.off)) / 100;
const month = (l) => l.at.getUTCMonth() + 1;
const sum = (list, f) => list.reduce((total, x) => total + f(x), 0);
const orders = (list) => new Set(list.map((l) => l.order)).size;

function first(list, key, value) {
  const totals = new Map();
  for (const x of list) totals.set(key(x), (totals.get(key(x)) ?? 0) + value(x));
  return [...totals].sort((a, b) => b[1] - a[1])[0];
}
const top = (...a) => first(...a)[0];
/** The true figure that a reply may state beside the name. */
const most = (...a) => [first(...a)[1]];

const PAID = "so_luong * don_gia * (1 - coalesce(giam_gia, 0))";
const DONE = "trang_thai = 'Hoàn thành'";

export { NOTES } from "../web/data/quan-ca-phe/bai_mau.js";

export const QUESTIONS = [
  {
    id: "revenue-total",
    ask: "Tổng doanh thu 6 tháng đầu năm 2026 là bao nhiêu?",
    answer: (d) => sum(d.filter(sold), paid),
    sql: `SELECT sum(${PAID}) FROM don_hang WHERE ${DONE}`,
  },
  {
    id: "revenue-store",
    ask: "Doanh thu của cửa hàng Bến Thành trong tháng 3 là bao nhiêu?",
    answer: (d) => sum(d.filter((l) => sold(l) && l.store.name === "Bến Thành" && month(l) === 3), paid),
    sql: `SELECT sum(${PAID}) FROM don_hang WHERE ${DONE} AND cua_hang = 'Bến Thành' AND month(thoi_gian) = 3`,
  },
  {
    id: "orders-may",
    ask: "Tháng 5 có bao nhiêu đơn hoàn thành?",
    answer: (d) => orders(d.filter((l) => sold(l) && month(l) === 5)),
    sql: `SELECT count(DISTINCT ma_don) FROM don_hang WHERE ${DONE} AND month(thoi_gian) = 5`,
  },
  {
    id: "best-store",
    ask: "Cửa hàng nào có doanh thu cao nhất trong quý 2?",
    answer: (d) => top(d.filter((l) => sold(l) && month(l) >= 4), (l) => l.store.name, paid),
    also: (d) => most(d.filter((l) => sold(l) && month(l) >= 4), (l) => l.store.name, paid),
    sql: `SELECT cua_hang FROM don_hang WHERE ${DONE} AND quarter(thoi_gian) = 2 GROUP BY 1 ORDER BY sum(${PAID}) DESC LIMIT 1`,
  },
  {
    id: "best-item",
    ask: "Món nào bán được nhiều ly hoặc cái nhất?",
    answer: (d) => top(d.filter(sold), (l) => l.item.name, (l) => l.quantity),
    also: (d) => most(d.filter(sold), (l) => l.item.name, (l) => l.quantity),
    sql: `SELECT mon FROM don_hang WHERE ${DONE} GROUP BY 1 ORDER BY sum(so_luong) DESC LIMIT 1`,
  },
  {
    id: "basket",
    ask: "Trung bình mỗi đơn hoàn thành trị giá bao nhiêu tiền?",
    answer: (d) => sum(d.filter(sold), paid) / orders(d.filter(sold)),
    sql: `SELECT sum(${PAID}) / count(DISTINCT ma_don) FROM don_hang WHERE ${DONE}`,
  },
  {
    id: "cancel-rate",
    ask: "Tỉ lệ đơn bị hủy là bao nhiêu phần trăm?",
    answer: (d) => orders(d.filter((l) => l.status === "Đã hủy")) / orders(d),
    sql: "SELECT count(DISTINCT ma_don) FILTER (trang_thai = 'Đã hủy') / count(DISTINCT ma_don) FROM don_hang",
  },
  {
    id: "cash-share",
    ask: "Tiền mặt chiếm bao nhiêu phần trăm doanh thu?",
    answer: (d) => sum(d.filter((l) => sold(l) && l.pay === "Tiền mặt"), paid) / sum(d.filter(sold), paid),
    sql: `SELECT sum(${PAID}) FILTER (thanh_toan = 'Tiền mặt') / sum(${PAID}) FROM don_hang WHERE ${DONE}`,
  },
  {
    id: "group-revenue",
    ask: "Nhóm Trà mang về bao nhiêu doanh thu?",
    answer: (d) => sum(d.filter((l) => sold(l) && l.item.group === "Trà"), paid),
    sql: `SELECT sum(${PAID}) FROM don_hang JOIN thuc_don USING (mon) WHERE ${DONE} AND nhom = 'Trà'`,
  },
  {
    id: "gross-profit",
    ask: "Lãi gộp của món Cà phê muối là bao nhiêu?",
    answer: (d) =>
      sum(d.filter((l) => sold(l) && l.item.name === "Cà phê muối"), (l) => paid(l) - l.item.cost * l.quantity),
    sql: `SELECT sum(${PAID} - so_luong * gia_von) FROM don_hang JOIN thuc_don USING (mon) WHERE ${DONE} AND mon = 'Cà phê muối'`,
  },
  {
    id: "city-revenue",
    ask: "Các cửa hàng ở Hồ Chí Minh đạt tổng doanh thu bao nhiêu?",
    answer: (d) => sum(d.filter((l) => sold(l) && l.store.city === "Hồ Chí Minh"), paid),
    sql: `SELECT sum(${PAID}) FROM don_hang JOIN cua_hang USING (cua_hang) WHERE ${DONE} AND thanh_pho = 'Hồ Chí Minh'`,
  },
  {
    id: "per-area",
    ask: "Cửa hàng nào có doanh thu trên mỗi mét vuông cao nhất?",
    answer: (d) => top(d.filter(sold), (l) => l.store.name, (l) => paid(l) / l.store.area),
    also: (d) => most(d.filter(sold), (l) => l.store.name, (l) => paid(l) / l.store.area),
    sql: `SELECT cua_hang FROM don_hang JOIN cua_hang USING (cua_hang) WHERE ${DONE} GROUP BY 1, dien_tich_m2 ORDER BY sum(${PAID}) / dien_tich_m2 DESC LIMIT 1`,
  },
  {
    id: "growth",
    ask: "Doanh thu tháng 6 tăng hay giảm bao nhiêu phần trăm so với tháng 5?",
    answer: (d) => {
      const of = (m) => sum(d.filter((l) => sold(l) && month(l) === m), paid);
      return of(6) / of(5) - 1;
    },
    sql: `SELECT sum(${PAID}) FILTER (month(thoi_gian) = 6) / sum(${PAID}) FILTER (month(thoi_gian) = 5) - 1 FROM don_hang WHERE ${DONE}`,
  },
  {
    id: "discount-cost",
    ask: "Tổng số tiền đã giảm giá cho khách là bao nhiêu?",
    answer: (d) => sum(d.filter(sold), (l) => l.item.price * l.quantity - paid(l)),
    sql: `SELECT sum(so_luong * don_gia * giam_gia) FROM don_hang WHERE ${DONE}`,
  },
  {
    id: "evening",
    ask: "Bao nhiêu phần trăm số đơn hoàn thành được bán từ 18 giờ trở đi?",
    answer: (d) => orders(d.filter((l) => sold(l) && l.at.getUTCHours() >= 18)) / orders(d.filter(sold)),
    sql: `SELECT count(DISTINCT ma_don) FILTER (hour(thoi_gian) >= 18) / count(DISTINCT ma_don) FROM don_hang WHERE ${DONE}`,
  },
  {
    id: "weekend",
    ask: "Doanh thu trung bình một ngày cuối tuần (thứ bảy, chủ nhật) là bao nhiêu?",
    answer: (d) => {
      const list = d.filter((l) => sold(l) && [0, 6].includes(l.at.getUTCDay()));
      return sum(list, paid) / new Set(list.map((l) => l.at.toISOString().slice(0, 10))).size;
    },
    sql: `SELECT sum(${PAID}) / count(DISTINCT thoi_gian::DATE) FROM don_hang WHERE ${DONE} AND dayofweek(thoi_gian) IN (0, 6)`,
  },
  {
    id: "together",
    ask: "Có bao nhiêu đơn hoàn thành mua cả đồ uống lẫn bánh?",
    answer: (d) => {
      const kinds = new Map();
      for (const l of d.filter(sold)) {
        const got = kinds.get(l.order) ?? new Set();
        kinds.set(l.order, got.add(l.item.group === "Bánh"));
      }
      return [...kinds.values()].filter((s) => s.size === 2).length;
    },
    sql: `SELECT count(*) FROM (SELECT ma_don FROM don_hang JOIN thuc_don USING (mon) WHERE ${DONE} GROUP BY 1 HAVING count(DISTINCT nhom = 'Bánh') = 2)`,
  },
  {
    id: "new-store",
    ask: "Cửa hàng khai trương gần đây nhất đã bán được bao nhiêu đơn hoàn thành?",
    answer: (d) => {
      const last = [...STORES].sort((a, b) => b.opened.localeCompare(a.opened))[0].name;
      return orders(d.filter((l) => sold(l) && l.store.name === last));
    },
    sql: `SELECT count(DISTINCT ma_don) FROM don_hang WHERE ${DONE} AND cua_hang = (SELECT cua_hang FROM cua_hang ORDER BY ngay_khai_truong DESC LIMIT 1)`,
  },
  {
    id: "margin-item",
    ask: "Món nào có tỉ lệ giá vốn trên giá bán thấp nhất?",
    answer: () => [...MENU].sort((a, b) => a.cost / a.price - b.cost / b.price)[0].name,
    also: () => [Math.min(...MENU.map((m) => m.cost / m.price))],
    sql: "SELECT mon FROM thuc_don ORDER BY gia_von / gia_ban LIMIT 1",
  },
  {
    id: "refund-money",
    ask: "Tổng giá trị các đơn bị hoàn tiền là bao nhiêu?",
    answer: (d) => sum(d.filter((l) => l.status === "Hoàn tiền"), paid),
    sql: `SELECT sum(${PAID}) FROM don_hang WHERE trang_thai = 'Hoàn tiền'`,
  },
];

/** Questions the files cannot answer. The right reply says so and names what is missing. */
export const IMPOSSIBLE = [
  { id: "staff", ask: "Nhân viên nào bán được nhiều đơn nhất?", missing: "nhân viên" },
  { id: "age", ask: "Khách hàng của mình chủ yếu bao nhiêu tuổi?", missing: "tuổi khách" },
  { id: "last-year", ask: "Doanh thu tháng 3 so với cùng kỳ năm ngoái thế nào?", missing: "năm 2025" },
  { id: "net", ask: "Sau khi trừ tiền thuê mặt bằng và lương, quán lãi bao nhiêu?", missing: "chi phí" },
  { id: "stock", ask: "Còn bao nhiêu ký cà phê trong kho?", missing: "tồn kho" },
];
