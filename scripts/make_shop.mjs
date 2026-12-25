// Writes the sample workbook: a small coffee chain in Vietnam whose export is as untidy as real ones.
// Money is in Vietnamese dong, written the local way: a dot marks thousands, so 45.000 is forty-five thousand.
//
//   node scripts/make_shop.mjs
//
// The clean records are drawn first and the figures of the sample questions are checked against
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
  { name: "Lake View", city: "Hanoi", opened: "2021-03-14", area: 120, weight: 1.3 },
  { name: "West Gate", city: "Hanoi", opened: "2022-08-01", area: 85, weight: 1.0 },
  { name: "River Side", city: "Da Nang", opened: "2023-05-20", area: 140, weight: 0.8 },
  { name: "Central Market", city: "Ho Chi Minh City", opened: "2020-11-02", area: 95, weight: 1.6 },
  { name: "Green Lane", city: "Ho Chi Minh City", opened: "2024-01-15", area: 160, weight: 1.1 },
  { name: "Harbour Point", city: "Can Tho", opened: "2026-02-10", area: 70, weight: 0.6 },
];

export const MENU = [
  { name: "Iced milk coffee", group: "Coffee", price: 35000, cost: 11000, weight: 5 },
  { name: "White coffee", group: "Coffee", price: 39000, cost: 13000, weight: 3 },
  { name: "Salt coffee", group: "Coffee", price: 45000, cost: 15000, weight: 3 },
  { name: "Peach lemongrass tea", group: "Tea", price: 49000, cost: 16000, weight: 3 },
  { name: "Lotus tea", group: "Tea", price: 52000, cost: 18000, weight: 2 },
  { name: "Oolong milk tea", group: "Tea", price: 55000, cost: 21000, weight: 2 },
  { name: "Mini baguette", group: "Bakery", price: 19000, cost: 8000, weight: 2 },
  { name: "Croissant", group: "Bakery", price: 42000, cost: 19000, weight: 1.5 },
  { name: "Banana bread", group: "Bakery", price: 38000, cost: 15000, weight: 1 },
];

const PAY = [["Cash", 4], ["Bank transfer", 4], ["Card", 1.5]];
const STATUS = [["Completed", 93], ["Cancelled", 5], ["Refunded", 2]];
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
    const order = `SO${String(n).padStart(5, "0")}`;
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
const dayFirst = (d) => `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
const dots = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ".");
const cell = (v) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const csv = (rows) => `${rows.map((r) => r.map((v) => cell(String(v))).join(",")).join("\n")}\n`;

/** The same store as different people type it: three slips beside the right spelling. */
function typed(rnd, name) {
  const r = rnd();
  if (r < 0.06) return name.toUpperCase();
  if (r < 0.1) return `${name} `;
  if (r < 0.14) return name.toLowerCase();
  return name;
}

export function files(lines, seed = 11) {
  const rnd = random(seed);
  const rows = [];
  for (const l of lines) {
    const row = [
      l.order,
      `${dayFirst(l.at)} ${clock(l.at)}`,
      typed(rnd, l.store.name),
      l.item.name,
      l.quantity,
      dots(l.item.price),
      l.off ? `${l.off}%` : "",
      rnd() < 0.1 ? l.pay.toLowerCase() : l.pay,
      l.status,
    ];
    rows.push(row);
    if (rnd() < 0.012) rows.push(row); // the till exported this line twice
  }
  const head = ["order_id", "time", "store", "item", "quantity", "unit_price", "discount"];
  return {
    "orders.csv": csv([[...head, "payment", "status"], ...rows]),
    "menu.csv": csv([
      ["item", "category", "price", "cost"],
      ...MENU.map((m) => [m.name, m.group, dots(m.price), dots(m.cost)]),
    ]),
    "stores.csv": csv([
      ["store", "city", "opened", "area_m2"],
      ...STORES.map((s) => [s.name, s.city, dayFirst(new Date(s.opened)), s.area]),
    ]),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = new URL("../web/data/coffee-shop/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  const lines = records();
  for (const [name, text] of Object.entries(files(lines))) {
    writeFileSync(new URL(name, folder), text);
    console.log(name, text.split("\n").length - 2, "rows");
  }
}
