// Questions put together by the visitor: what a book offers to choose from, and the query for one set of choices.
// Nothing is guessed. A column or a value can be chosen only if it is in the files.

import { name } from "./engine.js";

const MANY = 500; // a longer list of values is no use to choose from
const literal = (v) => `'${String(v).replaceAll("'", "''")}'`;
const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, "_");
const said = (re) => (c) => re.test(`_${plain(c)}_`);
const MONEY = said(/_(gia|tien|doanh_thu|chi_phi|phi|von|amount|price|revenue|cost|total)_/);
const QUANTITY = said(/_(so_luong|sl|qty|quantity)_/);
const UNIT_PRICE = said(/_(don_gia|gia_ban|gia|unit_price|price)_/);
const DISCOUNT = said(/_(giam|giam_gia|chiet_khau|discount)_/);

function kindOf(type, found) {
  if (found?.kind === "percent") return "ratio";
  if (/^(TINY|SMALL|BIG|HUGE|U\w*)?INT|^INTEGER|^DECIMAL|^DOUBLE|^FLOAT/.test(type)) return "number";
  if (/^(DATE|TIMESTAMP)/.test(type)) return "date";
  return "text";
}

/**
 * What can be chosen, one entry per table. `reports` come from inspect(), and the views must be fully repaired.
 * A table may borrow the columns of another one when they share a column that names one row there, so that
 * joining can never count a line twice.
 */
export async function profile(run, reports) {
  const tables = [];
  for (const { view, columns } of reports) {
    const v = name(view);
    const [{ n }] = await run(`SELECT count(*)::INT AS n FROM ${v}`);
    const out = { name: view, rows: n, columns: [] };
    for (const { column_name: column, column_type: type } of await run(`DESCRIBE ${v}`)) {
      const found = columns.find((x) => x.column === column), kind = kindOf(type, found), c = name(column);
      const [{ d, full }] = await run(`SELECT count(DISTINCT ${c})::INT AS d, count(${c})::INT AS full FROM ${v}`);
      let money = kind === "number" && !QUANTITY(column) && (found?.kind === "money" || MONEY(column));
      // đồng has no smaller unit: a price with a fraction is in another currency and is shown as a plain number
      if (money) money = !(await run(`SELECT count(*) FILTER (${c} <> round(${c}))::INT AS n FROM ${v}`))[0].n;
      out.columns.push({ name: column, kind, money, distinct: d, key: n > 0 && d === n && full === n });
    }
    tables.push(out);
  }
  for (const t of tables) {
    t.joins = [];
    const taken = new Set(t.columns.map((c) => c.name));
    for (const other of tables) {
      if (other === t) continue;
      const on = other.columns.find((c) => c.key && c.kind !== "ratio" && t.columns.some((x) => x.name === c.name && x.kind === c.kind));
      if (!on) continue;
      const borrowed = other.columns.filter((c) => c !== on && !taken.has(c.name));
      borrowed.forEach((c) => taken.add(c.name));
      if (borrowed.length) t.joins.push({ table: other.name, on: on.name, columns: borrowed });
    }
  }
  for (const t of tables) {
    t.all = [...t.columns.map((c) => ({ ...c, from: null })), ...t.joins.flatMap((j) => j.columns.map((c) => ({ ...c, from: j.table })))];
    t.periods = {};
    for (const c of t.all) {
      const from = source(t, [c.name]);
      if (c.kind === "text" && c.distinct >= 1 && c.distinct <= MANY) {
        const found = await run(`SELECT DISTINCT ${ref(t, c.name)}::VARCHAR AS x FROM ${from} WHERE ${ref(t, c.name)}::VARCHAR <> '' ORDER BY 1`);
        c.values = found.map((r) => r.x);
      } else if (c.kind === "date" && !c.from) {
        const d = ref(t, c.name);
        const months = await run(`SELECT DISTINCT year(${d})::INT AS y, month(${d})::INT AS m FROM ${from} WHERE ${d} IS NOT NULL ORDER BY 1, 2`);
        if (months.length) t.periods[c.name] = months;
      }
    }
  }
  return tables;
}

/* ---------- from choices to a query ---------- */

const column = (table, c) => table.all.find((x) => x.name === c);

function ref(table, c) {
  const { from } = column(table, c);
  const alias = from ? `n${table.joins.findIndex((j) => j.table === from) + 1}` : "t";
  return `${alias}.${name(c)}`;
}

/** The table, with the other tables that the named columns come from. */
function source(table, used) {
  const joined = table.joins
    .map((j, i) => ({ ...j, alias: `n${i + 1}` }))
    .filter((j) => used.some((c) => column(table, c).from === j.table));
  return [`${name(table.name)} AS t`, ...joined.map((j) => `LEFT JOIN ${name(j.table)} AS ${j.alias} ON t.${name(j.on)} = ${j.alias}.${name(j.on)}`)].join("\n");
}

const counts = (agg) => agg === "rows" || agg === "distinct";
const AGG = { sum: "sum", avg: "avg", max: "max", min: "min" };
const WORDS = { sum: "Tổng", avg: "Trung bình", max: "Số lớn nhất của", min: "Số nhỏ nhất của" };

/** A column name as it may stand in a sentence: braces would be read as a gap. */
const label = (c) => c.replaceAll("{", "(").replaceAll("}", ")");

function parts(table, choice) {
  const { agg, factors = [], discount, what, group, filters = [], period } = choice;
  const used = [
    ...(counts(agg) ? (agg === "distinct" ? [what] : []) : [...factors, ...(discount ? [discount] : [])]),
    ...(group?.by === "column" ? [group.column] : []),
    ...(group?.by === "month" || group?.by === "quarter" ? [group.column] : []),
    ...filters.map((f) => f.column),
    ...(period ? [period.column] : []),
  ];
  const where = filters.map((f) => `${ref(table, f.column)}::VARCHAR = ${literal(f.value)}`);
  if (period) {
    const d = ref(table, period.column);
    where.push(`year(${d}) = ${Number(period.year)}`);
    if (period.month) where.push(`month(${d}) = ${Number(period.month)}`);
    if (period.quarter) where.push(`quarter(${d}) = ${Number(period.quarter)}`);
  }
  const from = source(table, used), tail = where.length ? `\nWHERE ${where.join("\n  AND ")}` : "";
  return { used, from, tail };
}

/** { sql, sentence, formats } for one set of choices. */
export function compose(menu, choice) {
  const table = menu.find((t) => t.name === choice.table);
  const { agg, factors = [], discount, what, group } = choice;
  const { from, tail } = parts(table, choice);
  let value;
  if (agg === "rows") value = "count(*)::DOUBLE";
  else if (agg === "distinct") value = `count(DISTINCT ${ref(table, what)})::DOUBLE`;
  else {
    let product = factors.map((c) => `${ref(table, c)}::DOUBLE`).join(" * ");
    if (discount) product += ` * (1 - coalesce(${ref(table, discount)}::DOUBLE, 0))`;
    value = `${AGG[agg]}(${product})`;
  }
  const what_ =
    agg === "rows" ? "Số dòng" : agg === "distinct" ? `Số ${label(what)} khác nhau` : `${WORDS[agg]} ${factors.map(label).join(" × ")}${discount ? " sau giảm giá" : ""}`;
  const money = !counts(agg) && factors.some((c) => column(table, c).money);
  const formats = { ket_qua: money ? "tien" : "so" };
  if (!group || group.by === "none") return { sql: `SELECT ${value} AS ket_qua\nFROM ${from}${tail}`, sentence: `${what_} là {ket_qua}.`, formats };

  formats.nhom = "chu";
  const g = ref(table, group.column);
  if (group.by === "column") {
    const sql = `SELECT coalesce(nullif(${g}::VARCHAR, ''), '(trống)') AS nhom, ${value} AS ket_qua\nFROM ${from}${tail}\nGROUP BY 1\nORDER BY 2 DESC NULLS LAST, 1`;
    return { sql, sentence: `${what_} cao nhất ở {nhom}: {ket_qua}.`, formats };
  }
  const month = group.by === "month";
  const key = month ? `date_trunc('month', ${g})` : `date_trunc('quarter', ${g})`;
  const shown = month ? `strftime(${key}, '%m/%Y')` : `'Q' || quarter(${key}) || '/' || year(${key})`;
  const sql = `SELECT coalesce(${shown}, '(trống)') AS nhom, ${value} AS ket_qua\nFROM ${from}${tail}\nGROUP BY ${key}\nORDER BY ${key} NULLS LAST`;
  return { sql, sentence: `${what_} theo từng ${month ? "tháng" : "quý"}, đầu là {nhom}: {ket_qua}.`, formats };
}

/** What the figure leaves out or fills in, counted under the same conditions. */
export async function notes(run, menu, choice) {
  const table = menu.find((t) => t.name === choice.table);
  const { agg, factors = [], discount, what } = choice;
  const { used, from, tail } = parts(table, choice);
  const empty = async (c) => (await run(`SELECT count(*) FILTER (${ref(table, c)} IS NULL)::INT AS n FROM ${from}${tail}`))[0].n;
  const out = [];
  if (!counts(agg) && discount) {
    const n = await empty(discount);
    if (n) out.push(`Ô trống ở cột ${discount} tính là không giảm: ${n} dòng.`);
  }
  for (const c of counts(agg) ? (agg === "distinct" ? [what] : []) : [...new Set(factors)]) {
    const n = await empty(c);
    if (n) out.push(`Bỏ qua ${n} dòng trống ở cột ${c}.`);
  }
  for (const j of table.joins) {
    if (!used.some((c) => column(table, c).from === j.table)) continue;
    const [{ n }] = await run(`SELECT count(*)::INT AS n FROM ${source(table, used)}${tail ? `${tail}\n  AND` : "\nWHERE"} NOT EXISTS (SELECT 1 FROM ${name(j.table)} AS k WHERE k.${name(j.on)} = t.${name(j.on)})`);
    if (n) out.push(`${n} dòng không tìm thấy ${j.on} trong bảng ${j.table}.`);
  }
  return out;
}

/** The exercise in words, as it is written under "Đề bài". */
export function title(choice, several) {
  const { agg, factors = [], discount, what, group, filters = [], period } = choice;
  const head =
    agg === "rows" ? "Đếm số dòng" : agg === "distinct" ? `Đếm số ${what} khác nhau` : `Tính ${{ sum: "tổng", avg: "trung bình", max: "số lớn nhất", min: "số nhỏ nhất" }[agg]} của ${factors.join(" × ")}${discount ? `, trừ ${discount}` : ""}`;
  return [
    several ? `Trong bảng ${choice.table}: ${head[0].toLowerCase()}${head.slice(1)}` : head,
    group?.by === "column" ? `theo ${group.column}` : group?.by === "month" ? "theo tháng" : group?.by === "quarter" ? "theo quý" : null,
    filters.length ? `chỉ lấy ${filters.map((f) => `${f.column} là ${f.value}`).join(" và ")}` : null,
    period ? `trong ${period.month ? `tháng ${period.month}/${period.year}` : period.quarter ? `quý ${period.quarter}/${period.year}` : `năm ${period.year}`}` : null,
  ]
    .filter(Boolean)
    .join(", ")
    .concat(".");
}

/** A sensible first exercise: the first column of money, summed by the first column that splits the book. */
export function first(menu, tableName) {
  const numbers = (t) => t.columns.filter((c) => c.kind === "number" && !c.key);
  const table = menu.find((t) => t.name === tableName) ?? [...menu].sort((a, b) => !!numbers(b).length - !!numbers(a).length || b.rows - a.rows)[0];
  const money = table.columns.find((c) => c.money) ?? numbers(table)[0] ?? table.columns.find((c) => c.kind === "number");
  const group = table.all.find((c) => c.values && c.values.length > 1 && c.values.length <= 50 && c.distinct < table.rows);
  const choice = { table: table.name, agg: money ? "sum" : "rows", factors: [], discount: null, what: table.columns[0].name, group: group ? { by: "column", column: group.name } : { by: "none" }, filters: [], period: null };
  if (money) {
    const quantity = UNIT_PRICE(money.name) && table.columns.find((c) => c.kind === "number" && QUANTITY(c.name));
    choice.factors = quantity ? [quantity.name, money.name] : [money.name];
    if (quantity) choice.discount = table.columns.find((c) => c.kind === "ratio" && DISCOUNT(c.name))?.name ?? null;
  }
  return choice;
}
