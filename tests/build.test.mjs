// The exercises put together from the gaps: every figure is compared with the same figure worked out in plain
// JavaScript from the repaired rows, without the query builder.

import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { load, open } from "../scripts/duck.mjs";
import { compose, first, notes, profile, title } from "../web/lib/build.js";
import { check, lockDown, name, select } from "../web/lib/engine.js";
import { MONTHS } from "../web/lib/format.js";
import { inspect, tidyView } from "../web/lib/tidy.js";

const root = new URL("../", import.meta.url);

async function openBook(files) {
  const run = await open(), reports = [];
  for (const [table, file] of files) {
    await load(run, `${table}_goc`, file);
    const report = { ...(await inspect(run, `${table}_goc`)), view: table };
    await run(tidyView(report, table));
    reports.push(report);
  }
  await lockDown(run);
  const rows = {};
  for (const [table] of files) {
    const cols = (await run(`DESCRIBE ${name(table)}`)).map(({ column_name: c, column_type: type }) =>
      /^(DATE|TIMESTAMP)/.test(type) ? `${name(c)}::VARCHAR AS ${name(c)}` : name(c),
    );
    rows[table] = (await run(`SELECT ${cols} FROM ${name(table)}`)).map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "bigint" ? Number(v) : v])),
    );
  }
  return { run, rows, menu: await profile(run, reports), tables: files.map(([t]) => t) };
}

/* ---------- the other way of getting the figure ---------- */

/** The rows of a table with the borrowed columns beside them. */
function widen(book, table) {
  const keyed = table.joins.map((j) => {
    const by = new Map(book.rows[j.table].map((r) => [r[j.on], r]));
    assert.equal(by.size, book.rows[j.table].length, `${j.on} names one row of ${j.table}`);
    return { ...j, by };
  });
  return book.rows[table.name].map((row) => {
    const wide = { ...row };
    for (const j of keyed) {
      const other = j.by.get(row[j.on]);
      for (const c of j.columns) wide[c.name] = other ? other[c.name] : null;
    }
    return wide;
  });
}

const month = (d) => Number(d.slice(5, 7));
const quarter = (d) => Math.ceil(month(d) / 3);

function kept(rows, { filters, period }) {
  return rows.filter((r) => {
    if (!filters.every((f) => r[f.column] !== null && String(r[f.column]) === f.value)) return false;
    if (!period) return true;
    const d = r[period.column];
    if (d === null || Number(d.slice(0, 4)) !== period.year) return false;
    return (!period.month || month(d) === period.month) && (!period.quarter || quarter(d) === period.quarter);
  });
}

function figure(rows, { agg, factors, discount, what }) {
  if (agg === "rows") return rows.length;
  if (agg === "distinct") return new Set(rows.map((r) => r[what]).filter((v) => v !== null)).size;
  const values = [];
  for (const r of rows) {
    if (factors.some((c) => r[c] === null)) continue;
    values.push(factors.reduce((p, c) => p * r[c], 1) * (discount ? 1 - (r[discount] ?? 0) : 1));
  }
  if (!values.length) return null;
  if (agg === "max") return values.reduce((a, b) => Math.max(a, b));
  if (agg === "min") return values.reduce((a, b) => Math.min(a, b));
  const sum = values.reduce((a, b) => a + b, 0);
  return agg === "sum" ? sum : sum / values.length;
}

const close = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));

function expected(book, choice) {
  const table = book.menu.find((t) => t.name === choice.table);
  const rows = kept(widen(book, table), choice), { group } = choice;
  if (group.by === "none") return [{ result: figure(rows, choice) }];
  const groups = new Map();
  for (const r of rows) {
    const v = r[group.column];
    let label, at;
    if (group.by === "column") label = at = v === null || v === "" ? "(blank)" : String(v);
    else if (v === null) (label = "(blank)"), (at = "~");
    else if (group.by === "month") (label = `${MONTHS[month(v) - 1]} ${v.slice(0, 4)}`), (at = v.slice(0, 7));
    else (label = `Q${quarter(v)} ${v.slice(0, 4)}`), (at = `${v.slice(0, 4)}-${quarter(v)}`);
    if (!groups.has(label)) groups.set(label, { at, rows: [] });
    groups.get(label).rows.push(r);
  }
  const out = [...groups].map(([group_name, g]) => ({ group_name, at: g.at, result: figure(g.rows, choice) }));
  const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  if (group.by === "column") out.sort((a, b) => (a.result === null) - (b.result === null) || (close(a.result, b.result) ? text(a.group_name, b.group_name) : b.result - a.result));
  else out.sort((a, b) => text(a.at, b.at));
  return out;
}

async function same(book, choice) {
  const { sql } = compose(book.menu, choice);
  assert.deepEqual(await check(book.run, sql, book.tables), { ok: true }, sql);
  const got = await select(book.run, sql, 1000, book.tables), want = expected(book, choice);
  const told = `${title(choice, true)}\n${sql}`;
  assert.equal(got.length, want.length, told);
  got.forEach((row, i) => {
    assert.equal(row.group_name, want[i].group_name, told);
    assert.ok(close(row.result, want[i].result), `${told}\ngot ${row.result}, worked out ${want[i].result} (${row.group_name ?? ""})`);
  });
}

/* ---------- random exercises ---------- */

/** A repeatable source of chance (mulberry32). */
function chance(seed) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { pick: (list) => list[Math.floor(next() * list.length)], often: (p) => next() < p };
}

/** Any exercise that the gaps of the page can hold. */
function invent(menu, { pick, often }) {
  const table = pick(menu);
  const own = table.columns.filter((c) => c.kind === "number"), numbers = table.all.filter((c) => c.kind === "number");
  const ratios = table.all.filter((c) => c.kind === "ratio"), texts = table.all.filter((c) => c.values?.length), dates = Object.keys(table.periods);
  const agg = pick(own.length ? ["sum", "sum", "avg", "max", "min", "rows", "distinct"] : ["rows", "distinct"]);
  const counting = agg === "rows" || agg === "distinct";
  const factors = counting ? [] : [pick(own).name];
  while (!counting && factors.length < 3 && numbers.length > 1 && often(0.3)) factors.push(pick(numbers).name);
  const by = pick(["none", ...(texts.length ? ["column", "column"] : []), ...(dates.length ? ["month", "quarter"] : [])]);
  const filters = [];
  while (texts.length && filters.length < 3 && often(0.35)) {
    const c = pick(texts);
    if (!filters.some((f) => f.column === c.name)) filters.push({ column: c.name, value: pick(c.values) });
  }
  let period = null;
  if (dates.length && often(0.4)) {
    const column = pick(dates), m = pick(table.periods[column]), kind = pick(["month", "quarter", "year"]);
    period = { column, year: m.y, ...(kind === "month" && { month: m.m }), ...(kind === "quarter" && { quarter: Math.ceil(m.m / 3) }) };
  }
  return {
    table: table.name, agg, factors, what: pick(table.all).name,
    discount: !counting && ratios.length && often(0.5) ? pick(ratios).name : null,
    group: by === "none" ? { by } : { by, column: by === "column" ? pick(texts).name : pick(dates) },
    filters, period,
  };
}

const shop = (folder, tables) => tables.map((t) => [t, new URL(`${folder}/${t}.csv`, root)]);
const SHOPS = {
  "coffee-shop": shop("web/data/coffee-shop", ["orders", "menu", "stores"]),
  "quan-ca-phe": shop("eval/shops/quan-ca-phe", ["don_hang", "thuc_don", "cua_hang"]),
  "thu-cung": shop("eval/shops/thu-cung", ["hoa_don", "san_pham", "chi_nhanh"]),
  "quan-ao": shop("eval/shops/quan-ao", ["don", "san_pham", "quang_cao"]),
};

for (const [shopName, files] of Object.entries(SHOPS)) {
  test(`${shopName}: 300 random exercises give the figures worked out by hand`, async () => {
    const book = await openBook(files), dice = chance(20261225);
    let joined = 0, grouped = 0, filtered = 0;
    for (let i = 0; i < 300; i++) {
      const choice = invent(book.menu, dice);
      await same(book, choice);
      joined += /LEFT JOIN/.test(compose(book.menu, choice).sql);
      grouped += choice.group.by !== "none";
      filtered += choice.filters.length > 0 || !!choice.period;
    }
    assert.ok(joined > 20 && grouped > 100 && filtered > 100, `joined ${joined}, grouped ${grouped}, filtered ${filtered}`);
    await same(book, first(book.menu));
  });

  test(`${shopName}: only what is in the files can be chosen`, async () => {
    const book = await openBook(files);
    for (const table of book.menu) {
      const rows = widen(book, table);
      for (const c of table.all.filter((x) => x.values)) {
        const seen = new Set(rows.map((r) => r[c.name]).filter((v) => v !== null && v !== "").map(String));
        assert.deepEqual([...c.values].sort(), [...seen].sort(), `${table.name}.${c.name}`);
      }
      for (const [column, months] of Object.entries(table.periods)) {
        const seen = new Set(rows.map((r) => r[column]).filter(Boolean).map((d) => `${Number(d.slice(0, 4))}-${month(d)}`));
        assert.deepEqual(months.map((m) => `${m.y}-${m.m}`).sort(), [...seen].sort());
      }
    }
  });
}

/* ---------- awkward files ---------- */

const folder = mkdtempSync(join(tmpdir(), "so-"));
function csv(table, text) {
  const file = join(folder, `${table}.csv`);
  writeFileSync(file, text);
  return [table, file];
}

const AWKWARD = {
  "one column of text": [csv("mot_cot", "ten\nLan\nHoa\nLan\nMai\n")],
  "one column of numbers": [csv("so_thoi", "so\n5\n7\n\n9\n")],
  "no number at all": [csv("khong_so", "ngay,khach,kenh\n01/05/2026,Lan,Zalo\n02/05/2026,Hoa,Web\n03/06/2026,Lan,Zalo\n")],
  "no date": [csv("khong_ngay", "mat_hang,so_luong,don_gia\nBút,3,5.000\nVở,2,12.000\nBút,1,5.000\n")],
  "names with accents, quotes and words of SQL": [
    csv("la", '"Ngày bán","select","tên ""hàng""",order,where,nhom,ket_qua,"{x}","a b"\n01/05/2026,Bán lẻ,Bút,3,5.000,A,1,2,x\n02/06/2026,Bán sỉ,Vở,2,12.000,B,2,3,y\n'),
  ],
  "values with apostrophes": [csv("nhay", "khach,quan,tien\nO'Neil,Quận 1,10.000\n\"d'Arc; DROP TABLE nhay; --\",Quận 3,20.000\nO'Neil,Quận 1,30.000\n\"a \"\"b\"\"\",Quận 1,40.000\n")],
  "gaps in a discount and in a price": [csv("thieu", "mon,so_luong,don_gia,giam_gia\nA,1,10.000,10%\nB,2,,\nC,,30.000,20%\nD,4,40.000,\n")],
};

for (const [what, files] of Object.entries(AWKWARD)) {
  test(what, async () => {
    const book = await openBook(files), dice = chance(7);
    await same(book, first(book.menu));
    for (let i = 0; i < 80; i++) await same(book, invent(book.menu, dice));
  });
}

test("what is left out or counted as nothing is said, with the number of rows", async () => {
  const book = await openBook(AWKWARD["gaps in a discount and in a price"]);
  const choice = first(book.menu);
  assert.deepEqual([choice.factors, choice.discount], [["so_luong", "don_gia"], "giam_gia"]);
  assert.deepEqual(await notes(book.run, book.menu, choice), [
    "Rows with nothing in giam_gia, counted as no discount: 2.",
    "Rows left out because so_luong is empty: 1.",
    "Rows left out because don_gia is empty: 1.",
  ]);
});

test("a code with no row in the other table is kept and reported", async () => {
  const book = await openBook([csv("ban", "mon,so_luong\nA,1\nB,2\nZ,5\n"), csv("hang", "mon,nhom\nA,x\nB,y\n")]);
  const choice = { table: "ban", agg: "sum", factors: ["so_luong"], discount: null, what: "mon", group: { by: "column", column: "nhom" }, filters: [], period: null };
  await same(book, choice);
  assert.deepEqual(await notes(book.run, book.menu, choice), ["Rows whose mon is not listed in the hang table: 1."]);
});
