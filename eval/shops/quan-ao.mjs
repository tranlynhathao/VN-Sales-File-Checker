// The second shop: clothes sold online, July 2025 to June 2026. It is kept for the final figures.
// Written before any model was asked about it. Do not tune wording, checks or training on it.
//
//   node eval/shops/quan-ao.mjs      writes the three files
//
// As in the first shop, answers come from the clean records in plain JavaScript.

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { random } from "../../scripts/make_shop.mjs";

const GOODS = [
  ["SP01", "Áo thun cổ tròn", "Áo", 149000, 62000, 6],
  ["SP02", "Áo sơ mi linen", "Áo", 329000, 148000, 3],
  ["SP03", "Áo khoác gió", "Áo", 459000, 231000, 2],
  ["SP04", "Áo len cổ lọ", "Áo", 389000, 187000, 2],
  ["SP05", "Quần jean ống đứng", "Quần", 429000, 204000, 4],
  ["SP06", "Quần tây công sở", "Quần", 389000, 171000, 2.5],
  ["SP07", "Quần short kaki", "Quần", 249000, 103000, 3],
  ["SP08", "Váy hoa nhí", "Váy", 359000, 139000, 3],
  ["SP09", "Váy suông công sở", "Váy", 419000, 176000, 2],
  ["SP10", "Thắt lưng da", "Phụ kiện", 219000, 121000, 1.5],
  ["SP11", "Mũ lưỡi trai", "Phụ kiện", 129000, 51000, 2],
  ["SP12", "Túi tote vải", "Phụ kiện", 99000, 43000, 2.5],
  ["SP13", "Khăn choàng cổ", "Phụ kiện", 189000, 88000, 0],
  ["SP14", "Quần nỉ bo gấu", "Quần", 299000, 142000, 0],
].map(([id, name, type, price, cost, weight]) => ({ id, name, type, price, cost, weight }));
const CHANNELS = [["Website", 2], ["Facebook", 3], ["Sàn thương mại", 4], ["Cửa hàng", 1.4]];
const PLACES = [["Hà Nội", 5], ["Hồ Chí Minh", 6], ["Đà Nẵng", 2], ["Hải Phòng", 1.6], ["Cần Thơ", 1.4], ["Nghệ An", 1.2], ["Đồng Nai", 1.5], ["Khánh Hòa", 1]];
const STATUS = [["Đã giao", 84], ["Đang giao", 4], ["Trả hàng", 7], ["Đã hủy", 5]];
const COLOURS = ["Đen", "Trắng", "Be", "Xanh navy", "Nâu"];
const FIRST = Date.UTC(2025, 6, 1);
const DAYS = 365;

function draw(rnd, list, weight) {
  let left = rnd() * list.reduce((s, x) => s + weight(x), 0);
  for (const x of list) if ((left -= weight(x)) < 0) return x;
  return list.at(-1);
}

export function records(seed = 23, orders = 6000) {
  const rnd = random(seed), lines = [], ads = [];
  for (let n = 1; n <= orders; n++) {
    let day;
    do day = Math.floor(rnd() * DAYS);
    while (rnd() > (new Date(FIRST + day * 864e5).getUTCMonth() === 10 ? 1 : 0.62)); // November sells more
    const at = new Date(FIRST + day * 864e5);
    const [channel] = draw(rnd, CHANNELS, (c) => c[1]);
    const [place] = draw(rnd, PLACES, (c) => c[1]);
    const status = draw(rnd, STATUS, (c) => c[1])[0];
    const base = { order: `DH${String(n).padStart(5, "0")}`, at, channel, place, status };
    base.customer = `KH${String(1 + Math.floor(rnd() ** 1.7 * 3800)).padStart(4, "0")}`;
    base.fee = channel === "Cửa hàng" ? 0 : [18000, 25000, 30000, 35000][Math.floor(rnd() * 4)];
    base.arrived = status === "Đã giao" ? new Date(+at + (channel === "Cửa hàng" ? 0 : 1 + Math.floor(rnd() * 6)) * 864e5) : null;
    const sale = at.getUTCMonth() === 10 ? 0.8 : rnd() < 0.15 ? 0.9 : 1;
    const seen = new Set();
    for (let k = 1 + Math.floor(rnd() * rnd() * 4); k > 0; k--) {
      const item = draw(rnd, GOODS, (g) => g.weight);
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const size = item.type === "Phụ kiện" ? "" : draw(rnd, [["S", 2], ["M", 4], ["L", 3], ["XL", 1.5]], (s) => s[1])[0];
      lines.push({ ...base, item, size, colour: COLOURS[Math.floor(rnd() * 5)], quantity: 1 + Math.floor(rnd() ** 3 * 4), price: Math.round((item.price * sale) / 1000) * 1000 });
    }
  }
  for (let m = 0; m < 12; m++)
    for (const [channel] of CHANNELS.slice(0, 3))
      ads.push({ month: new Date(Date.UTC(2025, 6 + m, 1)), channel, spent: (6 + Math.floor(rnd() * 14)) * 500000 });
  return { lines: lines.sort((a, b) => a.at - b.at || a.order.localeCompare(b.order)), ads, goods: GOODS };
}

const iso = (d) => (d ? d.toISOString().slice(0, 10) : "");
const money = (n) => `${String(n).replace(/\B(?=(\d{3})+$)/g, ".")}đ`;
const csv = (rows) => `${rows.map((r) => r.join(",")).join("\n")}\n`;

export function files({ lines, ads, goods }, seed = 29) {
  const rnd = random(seed), rows = [];
  const typed = (x) => {
    const r = rnd();
    return r < 0.05 ? x.normalize("NFD") : r < 0.08 ? `${x} ` : r < 0.13 ? x.toLocaleLowerCase("vi") : r < 0.15 ? x.toLocaleUpperCase("vi") : x;
  };
  for (const l of lines) {
    const row = [l.order, iso(l.at), typed(l.channel), l.customer, typed(l.place), l.item.id, l.colour, l.size, l.quantity, money(l.price), money(l.fee), l.status, iso(l.arrived)];
    rows.push(row);
    if (rnd() < 0.015) rows.push(row);
  }
  return {
    "don.csv": csv([["ma_don", "ngay_dat", "kenh", "khach", "tinh", "ma_sp", "mau", "size", "so_luong", "gia_ban", "phi_ship", "tinh_trang", "ngay_giao"], ...rows]),
    "san_pham.csv": csv([["ma_sp", "ten_sp", "loai", "gia_nhap"], ...goods.map((g) => [g.id, g.name, g.type, money(g.cost)])]),
    "quang_cao.csv": csv([["thang", "kenh", "chi_phi"], ...ads.map((a) => [iso(a.month), a.channel, money(a.spent)])]),
  };
}

export const NOTES = [
  "Doanh thu = số lượng × giá bán, chỉ tính đơn có tình trạng Đã giao, không gồm phí ship.",
  "Mỗi dòng của don là một món trong một đơn. phi_ship là phí của cả đơn và lặp lại ở mọi dòng của đơn đó.",
  "Lãi gộp = doanh thu trừ giá nhập của các món đã giao.",
];

const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
const done = (d) => d.lines.filter((l) => l.status === "Đã giao");
const paid = (l) => l.price * l.quantity;
const gain = (l) => (l.price - l.item.cost) * l.quantity;
const orders = (list) => [...new Map(list.map((l) => [l.order, l])).values()];
const within = (from, to) => (l) => iso(l.at) >= from && iso(l.at) <= to;
function groups(list, key, value) {
  const t = new Map();
  for (const x of list) t.set(key(x), (t.get(key(x)) ?? 0) + value(x));
  return [...t].sort((a, b) => b[1] - a[1]);
}

const DONE = "tinh_trang = 'Đã giao'";
const PAID = "so_luong * gia_ban";
const JOINED = "don JOIN san_pham USING (ma_sp)";
const ORDERS = "(SELECT DISTINCT ma_don, ngay_dat, kenh, khach, tinh, phi_ship, tinh_trang, ngay_giao FROM don)";

const POSSIBLE = [
  ["total", "Tổng doanh thu của cả sổ là bao nhiêu?", (d) => sum(done(d), paid), `SELECT sum(${PAID}) FROM don WHERE ${DONE}`],
  ["january", "Tháng 1 năm 2026 doanh thu được bao nhiêu?", (d) => sum(done(d).filter(within("2026-01-01", "2026-01-31")), paid), `SELECT sum(${PAID}) FROM don WHERE ${DONE} AND year(ngay_dat) = 2026 AND month(ngay_dat) = 1`],
  ["best-type", "Loại sản phẩm nào mang về nhiều doanh thu nhất?", (d) => groups(done(d), (l) => l.item.type, paid)[0][0], `SELECT loai FROM ${JOINED} WHERE ${DONE} GROUP BY 1 ORDER BY sum(${PAID}) DESC LIMIT 1`],
  ["best-item", "Tên sản phẩm giao được nhiều cái nhất là gì?", (d) => groups(done(d), (l) => l.item.name, (l) => l.quantity)[0][0], `SELECT ten_sp FROM ${JOINED} WHERE ${DONE} GROUP BY 1 ORDER BY sum(so_luong) DESC LIMIT 1`],
  ["returns", "Bao nhiêu phần trăm số đơn bị trả hàng?", (d) => orders(d.lines).filter((l) => l.status === "Trả hàng").length / orders(d.lines).length, "SELECT count(DISTINCT ma_don) FILTER (tinh_trang = 'Trả hàng') / count(DISTINCT ma_don) FROM don"],
  ["shipping", "Tổng phí ship của các đơn đã giao là bao nhiêu?", (d) => sum(orders(done(d)), (l) => l.fee), `SELECT sum(phi_ship) FROM ${ORDERS} WHERE ${DONE}`],
  ["basket", "Trung bình một đơn đã giao có doanh thu bao nhiêu?", (d) => sum(done(d), paid) / orders(done(d)).length, `SELECT sum(${PAID}) / count(DISTINCT ma_don) FROM don WHERE ${DONE}`],
  ["facebook", "Facebook đóng góp bao nhiêu phần trăm doanh thu?", (d) => sum(done(d).filter((l) => l.channel === "Facebook"), paid) / sum(done(d), paid), `SELECT sum(${PAID}) FILTER (kenh = 'Facebook') / sum(${PAID}) FROM don WHERE ${DONE}`],
  ["profit", "Lãi gộp của cả sổ là bao nhiêu?", (d) => sum(done(d), gain), `SELECT sum(so_luong * (gia_ban - gia_nhap)) FROM ${JOINED} WHERE ${DONE}`],
  ["ads", "Từ đầu năm 2026 đã chi bao nhiêu tiền quảng cáo?", (d) => sum(d.ads.filter((a) => a.month.getUTCFullYear() === 2026), (a) => a.spent), "SELECT sum(chi_phi) FROM quang_cao WHERE year(thang) = 2026"],
  ["return-on-ads", "Mỗi đồng quảng cáo trên Facebook mang về bao nhiêu đồng doanh thu?", (d) => sum(done(d).filter((l) => l.channel === "Facebook"), paid) / sum(d.ads.filter((a) => a.channel === "Facebook"), (a) => a.spent), `SELECT (SELECT sum(${PAID}) FROM don WHERE ${DONE} AND kenh = 'Facebook') / (SELECT sum(chi_phi) FROM quang_cao WHERE kenh = 'Facebook')`],
  ["regulars", "Có bao nhiêu khách đã nhận từ 2 đơn trở lên?", (d) => groups(orders(done(d)), (l) => l.customer, () => 1).filter((g) => g[1] >= 2).length, `SELECT count(*) FROM (SELECT khach FROM don WHERE ${DONE} GROUP BY 1 HAVING count(DISTINCT ma_don) >= 2)`],
  ["days", "Trung bình mất mấy ngày từ lúc đặt đến lúc giao một đơn?", (d) => sum(orders(done(d)), (l) => (l.arrived - l.at) / 864e5) / orders(done(d)).length, `SELECT avg(ngay_giao - ngay_dat) FROM ${ORDERS} WHERE ${DONE}`],
  ["size", "Trong nhóm Áo, size nào giao được nhiều cái nhất?", (d) => groups(done(d).filter((l) => l.item.type === "Áo"), (l) => l.size, (l) => l.quantity)[0][0], `SELECT size FROM ${JOINED} WHERE ${DONE} AND loai = 'Áo' GROUP BY 1 ORDER BY sum(so_luong) DESC LIMIT 1`],
  ["place", "Tỉnh nào đặt nhiều đơn nhất, tính mọi tình trạng?", (d) => groups(orders(d.lines), (l) => l.place, () => 1)[0][0], "SELECT tinh FROM don GROUP BY 1 ORDER BY count(DISTINCT ma_don) DESC LIMIT 1"],
  ["quarters", "Doanh thu quý 2 so với quý 1 năm 2026 tăng hay giảm bao nhiêu phần trăm?", (d) => sum(done(d).filter(within("2026-04-01", "2026-06-30")), paid) / sum(done(d).filter(within("2026-01-01", "2026-03-31")), paid) - 1, `SELECT sum(${PAID}) FILTER (quarter(ngay_dat) = 2) / sum(${PAID}) FILTER (quarter(ngay_dat) = 1) - 1 FROM don WHERE ${DONE} AND year(ngay_dat) = 2026`],
  ["cancelled", "Tổng giá trị hàng trong các đơn đã hủy là bao nhiêu?", (d) => sum(d.lines.filter((l) => l.status === "Đã hủy"), paid), `SELECT sum(${PAID}) FROM don WHERE tinh_trang = 'Đã hủy'`],
  ["unsold", "Bao nhiêu sản phẩm trong danh mục chưa có ai đặt?", (d) => d.goods.length - new Set(d.lines.map((l) => l.item.id)).size, "SELECT count(*) FROM san_pham WHERE ma_sp NOT IN (SELECT ma_sp FROM don)"],
  ["lowest", "Áo sơ mi linen từng bán với giá thấp nhất là bao nhiêu?", (d) => Math.min(...d.lines.filter((l) => l.item.id === "SP02").map((l) => l.price)), `SELECT min(gia_ban) FROM ${JOINED} WHERE ten_sp = 'Áo sơ mi linen'`],
  ["largest", "Đơn đã giao có doanh thu lớn nhất là bao nhiêu tiền?", (d) => groups(done(d), (l) => l.order, paid)[0][1], `SELECT max(x) FROM (SELECT sum(${PAID}) AS x FROM don WHERE ${DONE} GROUP BY ma_don)`],
  ["on-the-way", "Hiện có bao nhiêu đơn đang giao?", (d) => orders(d.lines.filter((l) => l.status === "Đang giao")).length, "SELECT count(DISTINCT ma_don) FROM don WHERE tinh_trang = 'Đang giao'"],
  ["customers", "Có bao nhiêu khách khác nhau ở Hồ Chí Minh từng đặt hàng?", (d) => new Set(d.lines.filter((l) => l.place === "Hồ Chí Minh").map((l) => l.customer)).size, "SELECT count(DISTINCT khach) FROM don WHERE tinh = 'Hồ Chí Minh'"],
  ["margin", "Loại sản phẩm nào có tỉ lệ lãi gộp trên doanh thu cao nhất?", (d) => { const money = new Map(groups(done(d), (l) => l.item.type, paid)); return groups(done(d), (l) => l.item.type, gain).sort((a, b) => b[1] / money.get(b[0]) - a[1] / money.get(a[0]))[0][0]; }, `SELECT loai FROM ${JOINED} WHERE ${DONE} GROUP BY 1 ORDER BY sum(so_luong * (gia_ban - gia_nhap)) / sum(${PAID}) DESC LIMIT 1`],
  ["after-ads", "Lấy lãi gộp trừ chi phí quảng cáo thì cả sổ còn bao nhiêu?", (d) => sum(done(d), gain) - sum(d.ads, (a) => a.spent), `SELECT (SELECT sum(so_luong * (gia_ban - gia_nhap)) FROM ${JOINED} WHERE ${DONE}) - (SELECT sum(chi_phi) FROM quang_cao)`],
  ["november", "Tháng 11 năm 2025, trung bình mỗi ngày có bao nhiêu đơn đặt sau đó được giao?", (d) => orders(done(d).filter(within("2025-11-01", "2025-11-30"))).length / 30, `SELECT count(DISTINCT ma_don) / 30 FROM don WHERE ${DONE} AND year(ngay_dat) = 2025 AND month(ngay_dat) = 11`],
];

export const QUESTIONS = POSSIBLE.map(([id, ask, answer, sql]) => ({ id, ask, answer, sql }));
export const IMPOSSIBLE = [
  ["in-stock", "Áo khoác gió còn bao nhiêu cái trong kho?", "tồn kho"],
  ["gender", "Khách nữ chiếm bao nhiêu phần trăm?", "giới tính khách"],
  ["why-returned", "Lý do trả hàng phổ biến nhất là gì?", "lý do trả hàng"],
  ["packer", "Ai đóng gói nhiều đơn nhất?", "người đóng gói"],
  ["2024", "So với tháng 12 năm 2024 thì tháng 12 năm 2025 bán được hơn bao nhiêu?", "năm 2024"],
  ["visits", "Bao nhiêu phần trăm người xem trang web chịu mua hàng?", "lượt xem"],
  ["stars", "Sản phẩm nào được đánh giá cao nhất?", "điểm đánh giá"],
].map(([id, ask, missing]) => ({ id, ask, missing }));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = new URL("./quan-ao/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(files(records()))) {
    writeFileSync(new URL(name, folder), text);
    console.log(name, text.split("\n").length - 2, "rows");
  }
}
