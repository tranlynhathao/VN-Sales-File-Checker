// The third shop: a pet supplies chain with three branches, October 2025 to September 2026. Its questions are harder
// than those of the coffee shop and drafted in one pass. They belong to the third set: locked before any model answered,
// opened only to decide about the next model. Do not tune wording, checks or training on them.
//
//   node eval/shops/thu-cung.mjs      writes the three files
//
// As in the other shops, answers come from the clean records in plain JavaScript.

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { random } from "../../scripts/make_shop.mjs";

const GOODS = [
  ["Hạt khô cho chó 5kg", "Thức ăn", "Chó", 420000, 281000, 4],
  ["Hạt khô cho mèo 2kg", "Thức ăn", "Mèo", 260000, 168000, 5],
  ["Pate mèo lon", "Thức ăn", "Mèo", 32000, 19000, 8],
  ["Xương gặm sạch răng", "Thức ăn", "Chó", 55000, 27000, 4],
  ["Cát vệ sinh 10L", "Vệ sinh", "Mèo", 135000, 92000, 6],
  ["Sữa tắm khử mùi", "Vệ sinh", "Chó", 145000, 71000, 2],
  ["Tã lót chuồng", "Vệ sinh", "Chó", 98000, 61000, 2],
  ["Vòng cổ có chuông", "Phụ kiện", "Mèo", 45000, 17000, 3],
  ["Dây dắt phản quang", "Phụ kiện", "Chó", 120000, 52000, 2],
  ["Chuồng vận chuyển", "Phụ kiện", "Chó", 640000, 398000, 0.7],
  ["Cần câu lông vũ", "Đồ chơi", "Mèo", 39000, 14000, 3],
  ["Bóng cao su", "Đồ chơi", "Chó", 29000, 11000, 3],
  ["Trụ cào móng", "Đồ chơi", "Mèo", 310000, 176000, 1],
].map(([name, group, pet, price, cost, weight]) => ({ name, group, pet, price, cost, weight }));
export const BRANCHES = [
  { name: "Tân Định", district: "Quận 1", opened: "2021-06-05", staff: 6, weight: 1.4 },
  { name: "Vạn Phúc", district: "Ba Đình", opened: "2023-09-12", staff: 4, weight: 1.0 },
  { name: "An Hải", district: "Sơn Trà", opened: "2025-12-20", staff: 3, weight: 0.7 },
];
const PAY = [["Tiền mặt", 3], ["Chuyển khoản", 5], ["Ví điện tử", 2]];
const STATUS = [["Đã bán", 92], ["Đã trả hàng", 5], ["Đã hủy", 3]];
const FIRST = Date.UTC(2025, 9, 1), DAYS = 365;

export function records(seed = 61, bills = 4200) {
  const rnd = random(seed), lines = [];
  const draw = (list, weight) => {
    let left = rnd() * list.reduce((s, x) => s + weight(x), 0);
    for (const x of list) if ((left -= weight(x)) < 0) return x;
    return list.at(-1);
  };
  for (let n = 1; n <= bills; n++) {
    let branch, day;
    do {
      branch = draw(BRANCHES, (b) => b.weight);
      day = Math.floor(rnd() * DAYS);
    } while (FIRST + day * 864e5 < Date.parse(branch.opened));
    const at = new Date(FIRST + day * 864e5 + (8 * 60 + Math.floor(rnd() * 13 * 60)) * 6e4);
    const pay = draw(PAY, (p) => p[1])[0], status = draw(STATUS, (s) => s[1])[0];
    const customer = `KH${String(1 + Math.floor(rnd() ** 1.6 * 900)).padStart(4, "0")}`;
    const off = rnd() < 0.2 ? [5, 10, 15, 30][Math.floor(rnd() * 4)] : 0;
    const chosen = new Set();
    for (let k = 1 + Math.floor(rnd() * rnd() * 4); k > 0; k--) chosen.add(draw(GOODS, (g) => g.weight));
    for (const item of chosen) lines.push({ order: `PT${String(n).padStart(5, "0")}`, at, branch, item, quantity: 1 + Math.floor(rnd() * rnd() * 4), off, pay, status, customer });
  }
  return lines.sort((a, b) => a.at - b.at || a.order.localeCompare(b.order));
}

export const NOTES = [
  "Doanh thu = số lượng × đơn giá sau giảm giá, chỉ tính hóa đơn có trạng thái Đã bán.",
  "Mỗi dòng của hoa_don là một mặt hàng trong một hóa đơn.",
  "Lãi gộp = doanh thu trừ giá vốn của hàng đã bán.",
];

const sold = (l) => l.status === "Đã bán";
const paid = (l) => (l.item.price * l.quantity * (100 - l.off)) / 100;
const margin = (l) => paid(l) - l.item.cost * l.quantity;
const month = (l) => l.at.getUTCMonth() + 1;
const year = (l) => l.at.getUTCFullYear();
const quarter = (l) => Math.ceil(month(l) / 3);
const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
const bills = (list) => new Set(list.map((l) => l.order)).size;
function ranked(list, key, value) {
  const totals = new Map();
  for (const x of list) totals.set(key(x), (totals.get(key(x)) ?? 0) + value(x));
  return [...totals].sort((a, b) => b[1] - a[1]);
}
const top = (...a) => ranked(...a)[0][0];
const most = (...a) => [ranked(...a)[0][1]];
const perCustomer = (list) => {
  const seen = new Map();
  for (const l of list) seen.set(l.customer, (seen.get(l.customer) ?? new Set()).add(l.order));
  return [...seen.values()];
};

const PAID = "so_luong * don_gia * (1 - coalesce(giam_gia, 0))";
const DONE = "trang_thai = 'Đã bán'";

export const QUESTIONS = [
  { id: "q01", ask: "quý 1/2026 lãi gộp của đồ cho mèo được bao nhiêu", answer: (d) => sum(d.filter((l) => sold(l) && l.item.pet === "Mèo" && year(l) === 2026 && quarter(l) === 1), margin),
    sql: `SELECT sum(${PAID} - so_luong * gia_von) FROM hoa_don JOIN san_pham USING (san_pham) WHERE ${DONE} AND loai_thu = 'Mèo' AND year(thoi_gian) = 2026 AND quarter(thoi_gian) = 1` },
  { id: "q02", ask: "Chi nhánh Tân Định tháng 12 bán được mấy hóa đơn?", answer: (d) => bills(d.filter((l) => sold(l) && l.branch.name === "Tân Định" && month(l) === 12)),
    sql: `SELECT count(DISTINCT ma_hd) FROM hoa_don WHERE ${DONE} AND chi_nhanh = 'Tân Định' AND month(thoi_gian) = 12` },
  { id: "q03", ask: "chi nhanh nao lai gop tren moi nhan vien cao nhat", answer: (d) => top(d.filter(sold), (l) => l.branch.name, (l) => margin(l) / l.branch.staff), also: (d) => most(d.filter(sold), (l) => l.branch.name, (l) => margin(l) / l.branch.staff),
    sql: `SELECT chi_nhanh FROM hoa_don JOIN san_pham USING (san_pham) JOIN chi_nhanh USING (chi_nhanh) WHERE ${DONE} GROUP BY 1, so_nhan_vien ORDER BY sum(${PAID} - so_luong * gia_von) / so_nhan_vien DESC LIMIT 1` },
  { id: "q04", ask: "So với quý 4/2025 thì doanh thu quý 1/2026 tăng hay giảm bao nhiêu phần trăm?",
    answer: (d) => sum(d.filter((l) => sold(l) && year(l) === 2026 && quarter(l) === 1), paid) / sum(d.filter((l) => sold(l) && year(l) === 2025 && quarter(l) === 4), paid) - 1,
    sql: `SELECT sum(${PAID}) FILTER (year(thoi_gian) = 2026 AND quarter(thoi_gian) = 1) / sum(${PAID}) FILTER (year(thoi_gian) = 2025 AND quarter(thoi_gian) = 4) - 1 FROM hoa_don WHERE ${DONE}` },
  { id: "q05", ask: "Trong các hóa đơn đã bán, bao nhiêu phần trăm mua từ 2 mặt hàng trở lên?",
    answer: (d) => { const per = ranked(d.filter(sold), (l) => l.order, () => 1); return per.filter((x) => x[1] >= 2).length / per.length; },
    sql: `SELECT count(*) FILTER (n >= 2) / count(*) FROM (SELECT ma_hd, count(*) AS n FROM hoa_don WHERE ${DONE} GROUP BY 1)` },
  { id: "q06", ask: "khách quay lại (mua từ 2 lần) là bao nhiêu người", answer: (d) => perCustomer(d.filter(sold)).filter((s) => s.size >= 2).length,
    sql: `SELECT count(*) FROM (SELECT ma_khach FROM hoa_don WHERE ${DONE} GROUP BY 1 HAVING count(DISTINCT ma_hd) >= 2)` },
  { id: "q07", ask: "Mặt hàng nào bị trả lại nhiều nhất tính theo số lượng?", answer: (d) => top(d.filter((l) => l.status === "Đã trả hàng"), (l) => l.item.name, (l) => l.quantity), also: (d) => most(d.filter((l) => l.status === "Đã trả hàng"), (l) => l.item.name, (l) => l.quantity),
    sql: "SELECT san_pham FROM hoa_don WHERE trang_thai = 'Đã trả hàng' GROUP BY 1 ORDER BY sum(so_luong) DESC LIMIT 1" },
  { id: "q08", ask: "Tiền trả lại khách vì hàng bị trả trong năm 2026 là bao nhiêu?", answer: (d) => sum(d.filter((l) => l.status === "Đã trả hàng" && year(l) === 2026), paid),
    sql: `SELECT sum(${PAID}) FROM hoa_don WHERE trang_thai = 'Đã trả hàng' AND year(thoi_gian) = 2026` },
  { id: "q09", ask: "Thức ăn chiếm mấy phần trăm doanh thu ở An Hải?", answer: (d) => { const at = d.filter((l) => sold(l) && l.branch.name === "An Hải"); return sum(at.filter((l) => l.item.group === "Thức ăn"), paid) / sum(at, paid); },
    sql: `SELECT sum(${PAID}) FILTER (nhom = 'Thức ăn') / sum(${PAID}) FROM hoa_don JOIN san_pham USING (san_pham) WHERE ${DONE} AND chi_nhanh = 'An Hải'` },
  { id: "q10", ask: "Giá trị trung bình một hóa đơn trả bằng ví điện tử là bao nhiêu?", answer: (d) => { const l = d.filter((x) => sold(x) && x.pay === "Ví điện tử"); return sum(l, paid) / bills(l); },
    sql: `SELECT sum(${PAID}) / count(DISTINCT ma_hd) FROM hoa_don WHERE ${DONE} AND thanh_toan = 'Ví điện tử'` },
  { id: "q11", ask: "tháng nào doanh thu thấp nhất", answer: (d) => ranked(d.filter(sold), (l) => month(l), paid).at(-1)[0], also: (d) => [ranked(d.filter(sold), (l) => month(l), paid).at(-1)[1]],
    sql: `SELECT month(thoi_gian) FROM hoa_don WHERE ${DONE} GROUP BY 1 ORDER BY sum(${PAID}) LIMIT 1` },
  { id: "q12", ask: "Sau 19 giờ thì bán được bao nhiêu phần trăm tổng số lượng hàng?", answer: (d) => sum(d.filter((l) => sold(l) && l.at.getUTCHours() >= 19), (l) => l.quantity) / sum(d.filter(sold), (l) => l.quantity),
    sql: `SELECT sum(so_luong) FILTER (hour(thoi_gian) >= 19) / sum(so_luong) FROM hoa_don WHERE ${DONE}` },
  { id: "q13", ask: "Không tính hóa đơn thanh toán tiền mặt thì doanh thu còn bao nhiêu?", answer: (d) => sum(d.filter((l) => sold(l) && l.pay !== "Tiền mặt"), paid),
    sql: `SELECT sum(${PAID}) FROM hoa_don WHERE ${DONE} AND thanh_toan <> 'Tiền mặt'` },
  { id: "q14", ask: "Đồ cho chó với đồ cho mèo, bên nào lãi nhiều hơn?", answer: (d) => top(d.filter(sold), (l) => l.item.pet, margin), also: (d) => most(d.filter(sold), (l) => l.item.pet, margin),
    sql: `SELECT loai_thu FROM hoa_don JOIN san_pham USING (san_pham) WHERE ${DONE} GROUP BY 1 ORDER BY sum(${PAID} - so_luong * gia_von) DESC LIMIT 1` },
  { id: "q15", ask: "Trung bình một ngày tháng 9/2026 chi nhánh Vạn Phúc thu bao nhiêu?",
    answer: (d) => { const l = d.filter((x) => sold(x) && x.branch.name === "Vạn Phúc" && month(x) === 9); return sum(l, paid) / new Set(l.map((x) => x.at.toISOString().slice(0, 10))).size; },
    sql: `SELECT sum(${PAID}) / count(DISTINCT thoi_gian::DATE) FROM hoa_don WHERE ${DONE} AND chi_nhanh = 'Vạn Phúc' AND month(thoi_gian) = 9 AND year(thoi_gian) = 2026` },
  { id: "q16", ask: "Chi nhánh mở muộn nhất đã bán được bao nhiêu tiền cát vệ sinh?",
    answer: (d) => { const last = [...BRANCHES].sort((a, b) => b.opened.localeCompare(a.opened))[0].name; return sum(d.filter((l) => sold(l) && l.branch.name === last && l.item.name === "Cát vệ sinh 10L"), paid); },
    sql: `SELECT sum(${PAID}) FROM hoa_don WHERE ${DONE} AND san_pham = 'Cát vệ sinh 10L' AND chi_nhanh = (SELECT chi_nhanh FROM chi_nhanh ORDER BY ngay_mo DESC LIMIT 1)` },
  { id: "q17", ask: "tổng tiền giảm giá quý 3 là bao nhiêu", answer: (d) => sum(d.filter((l) => sold(l) && quarter(l) === 3), (l) => l.item.price * l.quantity - paid(l)),
    sql: `SELECT sum(so_luong * don_gia * giam_gia) FROM hoa_don WHERE ${DONE} AND quarter(thoi_gian) = 3` },
  { id: "q18", ask: "Mặt hàng nào có tỉ lệ lãi gộp trên doanh thu cao nhất?",
    answer: (d) => { const l = d.filter(sold), r = new Map(ranked(l, (x) => x.item.name, paid)); return ranked(l, (x) => x.item.name, margin).map(([n, m]) => [n, m / r.get(n)]).sort((a, b) => b[1] - a[1])[0][0]; },
    sql: `SELECT san_pham FROM hoa_don JOIN san_pham USING (san_pham) WHERE ${DONE} GROUP BY 1 ORDER BY sum(${PAID} - so_luong * gia_von) / sum(${PAID}) DESC LIMIT 1` },
  { id: "q19", ask: "Có bao nhiêu hóa đơn mua cả đồ cho chó lẫn đồ cho mèo?",
    answer: (d) => { const m = new Map(); for (const l of d.filter(sold)) m.set(l.order, (m.get(l.order) ?? new Set()).add(l.item.pet)); return [...m.values()].filter((s) => s.size === 2).length; },
    sql: `SELECT count(*) FROM (SELECT ma_hd FROM hoa_don JOIN san_pham USING (san_pham) WHERE ${DONE} GROUP BY 1 HAVING count(DISTINCT loai_thu) = 2)` },
  { id: "q20", ask: "Từ tháng 1 đến tháng 3 năm 2026 tỉ lệ hóa đơn bị hủy là bao nhiêu?",
    answer: (d) => { const l = d.filter((x) => year(x) === 2026 && month(x) <= 3); return bills(l.filter((x) => x.status === "Đã hủy")) / bills(l); },
    sql: "SELECT count(DISTINCT ma_hd) FILTER (trang_thai = 'Đã hủy') / count(DISTINCT ma_hd) FROM hoa_don WHERE year(thoi_gian) = 2026 AND month(thoi_gian) <= 3" },
];

export const IMPOSSIBLE = [
  { id: "x1", ask: "Nhân viên nào ở Tân Định bán giỏi nhất?", missing: "nhân viên bán của từng hóa đơn" },
  { id: "x2", ask: "Pate mèo lon còn tồn bao nhiêu trong kho?", missing: "tồn kho" },
  { id: "x3", ask: "Trừ tiền thuê nhà và lương thì tháng 6 lãi ròng bao nhiêu?", missing: "tiền thuê và lương" },
  { id: "x4", ask: "Khách nuôi mèo đánh giá cửa hàng mấy sao?", missing: "đánh giá của khách" },
  { id: "x5", ask: "Doanh thu tháng 8 so với tháng 8 năm ngoái thế nào?", missing: "tháng 8/2025" },
];

export function files(lines, seed = 17) {
  const rnd = random(seed), dots = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, "."), two = (n) => String(n).padStart(2, "0");
  const csv = (rows) => rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)).join(",")).join("\n") + "\n";
  const when = (d) => `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  const rows = [["ma_hd", "thoi_gian", "chi_nhanh", "san_pham", "so_luong", "don_gia", "giam_gia", "thanh_toan", "trang_thai", "ma_khach"]];
  for (const l of lines) {
    const typed = rnd() < 0.06 ? [l.branch.name.toUpperCase(), `${l.branch.name} `, l.branch.name.toLowerCase(), l.branch.name.normalize("NFD")][Math.floor(rnd() * 4)] : l.branch.name;
    const row = [l.order, when(l.at), typed, l.item.name, String(l.quantity), dots(l.item.price), l.off ? `${l.off}%` : "", l.pay, l.status, l.customer];
    rows.push(row);
    if (rnd() < 0.012) rows.push([...row]);
  }
  return {
    "hoa_don.csv": csv(rows),
    "san_pham.csv": csv([["san_pham", "nhom", "loai_thu", "gia_ban", "gia_von"], ...GOODS.map((g) => [g.name, g.group, g.pet, dots(g.price), dots(g.cost)])]),
    "chi_nhanh.csv": csv([["chi_nhanh", "quan", "ngay_mo", "so_nhan_vien"], ...BRANCHES.map((b) => [b.name, b.district, b.opened.split("-").reverse().join("/"), String(b.staff)])]),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = new URL("thu-cung/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(files(records()))) {
    writeFileSync(new URL(name, folder), text);
    console.log(name, text.split("\n").length - 2, "rows");
  }
}
