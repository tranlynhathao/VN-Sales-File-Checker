// Writes the sample workbook: a small coffee chain whose export is as untidy as real ones.
//
//   node scripts/make_shop.mjs
//
// The clean records are drawn first and the answers to the test questions are computed from
// them in plain JavaScript. The untidiness is added afterwards. A wrong reading of the files
// therefore gives a wrong answer, and no SQL of ours decides what is right.

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Small seeded generator (mulberry32), so that everyone gets the same files. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const STORES = [
  { name: "Bờ Hồ", city: "Hà Nội", opened: "2021-03-14", area: 120, weight: 1.3 },
  { name: "Cầu Giấy", city: "Hà Nội", opened: "2022-08-01", area: 85, weight: 1.0 },
  { name: "Sông Hàn", city: "Đà Nẵng", opened: "2023-05-20", area: 140, weight: 0.8 },
  { name: "Bến Thành", city: "Hồ Chí Minh", opened: "2020-11-02", area: 95, weight: 1.6 },
  { name: "Thảo Điền", city: "Hồ Chí Minh", opened: "2024-01-15", area: 160, weight: 1.1 },
  { name: "Ninh Kiều", city: "Cần Thơ", opened: "2026-02-10", area: 70, weight: 0.6 },
];

export const MENU = [
  { name: "Cà phê sữa đá", group: "Cà phê", price: 35000, cost: 11000, weight: 5 },
  { name: "Bạc xỉu", group: "Cà phê", price: 39000, cost: 13000, weight: 3 },
  { name: "Cà phê muối", group: "Cà phê", price: 45000, cost: 15000, weight: 3 },
  { name: "Trà đào cam sả", group: "Trà", price: 49000, cost: 16000, weight: 3 },
  { name: "Trà sen vàng", group: "Trà", price: 52000, cost: 18000, weight: 2 },
  { name: "Trà sữa ô long", group: "Trà", price: 55000, cost: 21000, weight: 2 },
  { name: "Bánh mì que", group: "Bánh", price: 19000, cost: 8000, weight: 2 },
  { name: "Bánh croissant", group: "Bánh", price: 42000, cost: 19000, weight: 1.5 },
  { name: "Bánh chuối nướng", group: "Bánh", price: 38000, cost: 15000, weight: 1 },
];

const PAY = [["Tiền mặt", 4], ["Chuyển khoản", 4], ["Thẻ", 1.5]];
const STATUS = [["Hoàn thành", 93], ["Đã hủy", 5], ["Hoàn tiền", 2]];
const FIRST = Date.UTC(2026, 0, 1);
const DAYS = 181; // January to June 2026

function draw(rnd, list, weight) {
  let left = rnd() * list.reduce((sum, x) => sum + weight(x), 0);
  for (const x of list) if ((left -= weight(x)) < 0) return x;
  return list.at(-1);
}

/** Clean order lines, one object each. */
export function records(seed = 7, orders = 5200) {
  const rnd = random(seed);
  const lines = [];
  for (let n = 1; n <= orders; n++) {
    let store, day;
    do {
      store = draw(rnd, STORES, (s) => s.weight);
      day = Math.floor(rnd() * DAYS);
    } while (FIRST + day * 864e5 < Date.parse(store.opened)); // a store sells after it opens
    const minute = 7 * 60 + Math.floor((rnd() * 0.55 + rnd() * 0.45) * 15 * 60);
    const at = new Date(FIRST + day * 864e5 + minute * 6e4);
    const order = `HD${String(n).padStart(5, "0")}`;
    const status = draw(rnd, STATUS, (s) => s[1])[0];
    const pay = draw(rnd, PAY, (p) => p[1])[0];
    const off = rnd() < 0.18 ? [5, 10, 15, 20][Math.floor(rnd() * 4)] : 0;
    const wanted = 1 + Math.floor(rnd() * rnd() * 4);
    const seen = new Set();
    for (let k = 0; k < wanted; k++) {
      const item = draw(rnd, MENU, (m) => m.weight);
      if (seen.has(item.name)) continue;
      seen.add(item.name);
      const quantity = 1 + Math.floor(rnd() * rnd() * 5);
      lines.push({ order, at, store, item, quantity, off, pay, status });
    }
  }
  return lines.sort((a, b) => a.at - b.at || a.order.localeCompare(b.order));
}

const two = (n) => String(n).padStart(2, "0");
const clock = (d) => `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
const vnDate = (d) => `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
const dots = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ".");
const cell = (v) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const csv = (rows) => `${rows.map((r) => r.map((v) => cell(String(v))).join(",")).join("\n")}\n`;

/** The same store as different people type it, including the two Unicode spellings. */
function typed(rnd, name) {
  const r = rnd();
  if (r < 0.06) return name.normalize("NFD"); // looks identical, compares as different
  if (r < 0.1) return `${name} `;
  if (r < 0.14) return name.toLocaleLowerCase("vi");
  return name;
}

export function files(lines, seed = 11) {
  const rnd = random(seed);
  const rows = [];
  for (const l of lines) {
    const row = [
      l.order,
      `${vnDate(l.at)} ${clock(l.at)}`,
      typed(rnd, l.store.name),
      l.item.name,
      l.quantity,
      dots(l.item.price),
      l.off ? `${l.off}%` : "",
      rnd() < 0.1 ? l.pay.toLocaleLowerCase("vi") : l.pay,
      l.status,
    ];
    rows.push(row);
    if (rnd() < 0.012) rows.push(row); // the till exported this line twice
  }
  const head = ["ma_don", "thoi_gian", "cua_hang", "mon", "so_luong", "don_gia", "giam_gia"];
  return {
    "don_hang.csv": csv([[...head, "thanh_toan", "trang_thai"], ...rows]),
    "thuc_don.csv": csv([
      ["mon", "nhom", "gia_ban", "gia_von"],
      ...MENU.map((m) => [m.name, m.group, dots(m.price), dots(m.cost)]),
    ]),
    "cua_hang.csv": csv([
      ["cua_hang", "thanh_pho", "ngay_khai_truong", "dien_tich_m2"],
      ...STORES.map((s) => [s.name, s.city, vnDate(new Date(s.opened)), s.area]),
    ]),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = new URL("../web/data/quan-ca-phe/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  const lines = records();
  for (const [name, text] of Object.entries(files(lines))) {
    writeFileSync(new URL(name, folder), text);
    console.log(name, text.split("\n").length - 2, "rows");
  }
}
