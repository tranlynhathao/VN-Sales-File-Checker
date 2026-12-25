// Draws one workbook from a business: its own column names, period, columns left out and notes.
// `lines` are the clean records; `tables` hold the text a CSV would hold.

import { WORLDS } from "./worlds.mjs";

const iso = (d) => d.toISOString().slice(0, 10);
const two = (n) => String(n).padStart(2, "0");
const dots = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ".");

export function makeBook(world, rnd) {
  const w = WORLDS[world];
  const one = (list) => list[Math.floor(rnd() * list.length)];
  const maybe = (p) => rnd() < p;
  const some = (list, least) => {
    const mixed = [...list].map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    return mixed.slice(0, Math.max(least, Math.ceil(rnd() * list.length)));
  };
  const has = { time: maybe(0.4), off: maybe(0.45), status: maybe(0.75), cost: maybe(0.7), customer: maybe(0.55), second: maybe(0.7), list: maybe(0.85) };
  has.cost &&= has.list;
  const c = {
    sales: one(w.sales), key: one(w.key[0]), item: one(w.item[0]), at: has.time ? one(["thoi_gian", "ngay_gio", "luc"]) : one(["ngay", "ngay_ban", "ngay_lap"]),
    qty: one(w.qty ?? ["so_luong", "sl"]), price: one(["don_gia", "gia"]), off: one(["giam_gia", "chiet_khau", "khuyen_mai"]),
    status: one(w.status[0]), customer: one(w.customer[0]), list: one(w.list), group: one(w.group[0]), listPrice: one(["gia_niem_yet", "gia_ban"]), cost: one(["gia_von", "gia_nhap", "chi_phi"]),
  };
  if (c.list === c.sales) c.list = `${c.list}_dm`;
  if (c.cost === c.off) c.cost = "gia_von";
  const cats = w.cats.slice(0, has.second ? 2 : 1).map(([cols, noun, values]) => ({ col: one(cols), noun, values: some(values, 2) }));
  const goods = some(w.goods, 5).map(([name, group, price, cost]) => ({ name, group, price, cost: Math.round((price * cost) / 1e5) * 1000 || Math.round((price * cost) / 100) }));
  const taken = new Set([c.sales, c.key, c.item, c.at, c.qty, c.price, c.status, ...cats.map((x) => x.col)]);
  if (taken.size < 7 + cats.length || cats.some((x) => x.col === c.group)) return makeBook(world, rnd); // two columns drew one name

  const start = new Date(Date.UTC(2024 + Math.floor(rnd() * 3), Math.floor(rnd() * 12), 1));
  const months = one([3, 4, 6, 6, 9, 12, 12, 15]);
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1));
  const days = (end - start) / 864e5;
  const [, done, bad] = w.status;
  const people = 12 + Math.floor(rnd() * 60);
  const unsold = has.list && maybe(0.3) ? 1 : 0; // one listed thing that nobody bought
  const lines = [];
  const count = 70 + Math.floor(rnd() * 160);
  const lean = new Map([...cats.flatMap((x) => x.values), ...goods.map((g) => g.name)].map((v) => [v, 0.4 + rnd()]));
  const pick = (list, name = (x) => x) => {
    let left = rnd() * list.reduce((s, x) => s + lean.get(name(x)), 0);
    for (const x of list) if ((left -= lean.get(name(x))) < 0) return x;
    return list.at(-1);
  };
  for (let n = 1; n <= count; n++) {
    const minutes = has.time ? 7 * 60 + Math.floor(rnd() * 15 * 60) : 0;
    const base = { key: `${w.key[1][0].toUpperCase()}${String(n).padStart(4, "0")}`, at: new Date(+start + Math.floor(rnd() * days) * 864e5 + minutes * 6e4) };
    base.cats = cats.map((x) => pick(x.values));
    base.status = !has.status || rnd() < 0.86 ? done : one(bad)[0];
    base.off = has.off && maybe(0.3) ? one([5, 10, 15, 20, 25]) : 0;
    base.customer = `${1000 + Math.floor(rnd() ** 1.5 * people)}`;
    const seen = new Set();
    for (let k = 1 + Math.floor(rnd() * rnd() * 4); k > 0; k--) {
      const item = pick(goods.slice(unsold), (g) => g.name);
      if (seen.has(item.name)) continue;
      seen.add(item.name);
      lines.push({ ...base, item, qty: 1 + Math.floor(rnd() * rnd() * (w.many ?? 5)), price: maybe(0.1) ? Math.round((item.price * 0.9) / 100) * 100 : item.price });
    }
  }

  const slash = maybe(0.6), sign = maybe(0.3) ? "đ" : "";
  const when = (d) => (slash ? `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` : iso(d)) + (has.time ? ` ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` : "");
  const money = (n) => `${dots(n)}${sign}`;
  const cols = [
    [c.key, (l) => l.key], [c.at, (l) => when(l.at)], ...cats.map((x, i) => [x.col, (l) => l.cats[i]]), [c.item, (l) => l.item.name], [c.qty, (l) => String(l.qty)], [c.price, (l) => money(l.price)],
    ...(has.off ? [[c.off, (l) => (l.off ? `${l.off}%` : "")]] : []), ...(has.status ? [[c.status, (l) => l.status]] : []), ...(has.customer ? [[c.customer, (l) => `K${l.customer}`]] : []),
  ];
  const tables = [{ name: c.sales, head: cols.map((x) => x[0]), rows: lines.map((l) => cols.map((x) => x[1](l))) }];
  if (has.list)
    tables.push({ name: c.list, head: [c.item, c.group, c.listPrice, ...(has.cost ? [c.cost] : [])], rows: goods.map((g) => [g.name, g.group, money(g.price), ...(has.cost ? [money(g.cost)] : [])]) });

  // The notes decide what counts as sold, so the model has to read them and not guess.
  const moneyNoun = w.money ?? "doanh thu";
  const except = has.status && maybe(0.25) ? bad.at(-1)[0] : null;
  const sold = !has.status ? () => true : except ? (l) => l.status !== except : (l) => l.status === done;
  const soldSql = !has.status ? null : except ? `${c.status} <> '${except}'` : `${c.status} = '${done}'`;
  const off = has.off ? " sau giảm giá" : "";
  const notes = [
    `${moneyNoun[0].toUpperCase()}${moneyNoun.slice(1)} = ${c.qty} × ${c.price}${off}${!has.status ? "" : except ? `, tính mọi ${w.key[1]} trừ ${w.key[1]} có ${c.status} là ${except}` : `, chỉ tính ${w.key[1]} có ${c.status} là ${done}`}.`,
    `Mỗi dòng của ${c.sales} là một ${w.item[1]} trong một ${w.key[1]}.`,
    ...(has.cost ? [`Lãi gộp = ${moneyNoun} trừ ${c.cost}${maybe(0.5) ? ` của các ${w.item[1]} đã bán` : ""}.`] : []),
  ];
  return { world, w, c, has, cats, goods, lines, tables, notes, start, end, months, sold, soldSql, moneyNoun, done, bad, except, one, maybe, rnd };
}
