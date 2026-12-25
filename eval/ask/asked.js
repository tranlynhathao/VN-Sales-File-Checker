// Two checks of a query against the words of the question. Neither needs the model: a period the question names has to
// be in the query, and a value of the shop the question names has to be used. What fails is told to the model, and if it
// still fails on the last try the visitor is told "not sure" instead of being given a figure.

import { statements } from "../../web/lib/engine.js";

const lower = (s) => String(s).normalize("NFC").toLowerCase();
const fold = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");

/* ---------- values of the shop named in the question ---------- */

/** Words before a value that turn the meaning round: "không tính đơn đã hủy", "kể cả đơn đã hủy". Without accents. */
const TURNED = /(khong tinh|khong ke|khong phai|khong tra bang|tru|ngoai|bo|loai|khac|ke ca|tinh ca|gom ca|ca don|hay ca)( cac| nhung)?( don| phieu| luot)?\s*$/;

/**
 * The listed values that the question names, longest first so that "Hà Đông" is not also "Hà". A question typed with
 * accents is compared with them; one typed without is compared without, and then short single words are left alone.
 */
export function namedValues(question, tables) {
  const bare = lower(question) === fold(question);
  const key = bare ? fold : lower;
  const known = new Map();
  for (const t of tables)
    for (const c of t.columns)
      for (const v of c.values ?? []) {
        const k = key(v).trim();
        if (!/\p{L}/u.test(k) || (bare && !k.includes(" ") && k.length < 4)) continue;
        if (!known.has(k)) known.set(k, []);
        known.get(k).push({ table: t.name, column: c.name, value: v });
      }
  let text = key(question);
  const found = [];
  for (const k of [...known.keys()].sort((a, b) => b.length - a.length)) {
    const at = new RegExp(`(?<![\\p{L}\\p{N}])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").exec(text);
    if (!at) continue;
    found.push({ text: k, homes: known.get(k), turned: TURNED.test(fold(text.slice(0, at.index))) });
    text = text.slice(0, at.index) + " ".repeat(at[0].length) + text.slice(at.index + at[0].length);
  }
  return { found, rest: text };
}

/* ---------- periods named in the question ---------- */

/** Months, quarters and years the question names, and "hôm nay". Values of the shop are taken out first. */
export function namedPeriods(question, tables) {
  const q = fold(namedValues(question, tables).rest);
  const months = new Set(), quarters = new Set(), years = new Set();
  const weekdays = /\bcn\b|chu nhat|cuoi tuan|\bthu [2-7]\b|trong tuan/.test(q);
  for (const [, word, n] of q.matchAll(/(?<![\p{L}\p{N}])(thang|th|t)\s?(1[0-2]|0?[1-9])(?![\p{L}\p{N}])(?!\s*(?:trieu|tr\b|k\b|%|gio))/gu))
    if (!(word === "t" && weekdays && Number(n) <= 7)) months.add(Number(n));
  for (const [, n] of q.matchAll(/(?<![\p{L}\p{N}/]|\bquy\s?|\bq\s?)(1[0-2]|0?[1-9])\/20\d\d(?!\d)/gu)) months.add(Number(n));
  for (const [, n] of q.matchAll(/\bngay\s\d{1,2}\/(1[0-2]|0?[1-9])(?!\d)/g)) months.add(Number(n));
  const districts = tables.some((t) => t.columns.some((c) => c.values?.some((v) => fold(v).startsWith("quan "))));
  for (const [, n] of q.matchAll(districts ? /\bquy\s?([1-4])\b/g : /\b(?:quy|q)\s?([1-4])\b/g)) quarters.add(Number(n));
  for (const [, n] of q.matchAll(/(?:\bnam\s|\/)(20[2-3]\d)(?!\d)/g)) years.add(Number(n));
  for (const [, n] of q.matchAll(/(?<![\d.,/])(20[2-3]\d)(?![\d.,]|\s*(?:d\b|dong|don\b|hoa don|phieu|luot|cai|san pham|khach|%))/g)) years.add(Number(n));
  return { months: [...months], quarters: [...quarters], years: [...years], today: /\bhom (nay|qua)\b/.test(q) };
}

/* ---------- what the query says ---------- */

const text = (x) => (x?.class === "CONSTANT" ? String(x.literal?.text ?? x.value?.value ?? "") : undefined);
const args = (x) => x?.arguments?.map((a) => a.expression) ?? x?.children ?? [];
const PARTS = ["month", "quarter", "year"];

/** month(d), quarter(d), year(d), also written as date_part('month', d) or extract(month FROM d). */
function partOf(x) {
  if (x?.class === "CAST") return partOf(x.child);
  if (x?.class !== "FUNCTION") return null;
  const f = x.function_name.toLowerCase();
  if (PARTS.includes(f)) return f;
  if (f === "date_part" || f === "datepart") return PARTS.find((p) => p === lower(text(args(x)[0]) ?? "")) ?? null;
  return null;
}

function read(tree) {
  const out = { columns: new Set(), strings: [], dates: [], parts: { month: [], quarter: [], year: [] }, aliases: new Map() };
  const nodes = [];
  (function walk(x) {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    nodes.push(x);
    if (x.alias && partOf(x)) out.aliases.set(x.alias.toLowerCase(), partOf(x));
    Object.values(x).forEach(walk);
  })(tree);
  const part = (x) => partOf(x) ?? (x?.class === "COLUMN_REF" ? out.aliases.get(x.column_names.at(-1).toLowerCase()) : null);
  const say = (p, from, to) => Number.isInteger(from) && Number.isInteger(to) && out.parts[p].push([from, to]);
  const day = (s) => /^(20\d\d)-(\d\d?)(?:-(\d\d?))?/.exec(s ?? "");
  const literal = (x) => (x?.class === "CAST" ? literal(x.child) : text(x));
  const date = (x, side) => {
    const m = day(literal(x));
    if (!m) return;
    let [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 1)];
    if (side === "before" && d === 1 && m[3]) [y, mo] = mo === 1 ? [y - 1, 12] : [y, mo - 1]; // < 01/05 ends in April
    out.dates.push({ at: y * 12 + mo - 1, side });
  };
  const flip = { COMPARE_LESSTHAN: "COMPARE_GREATERTHAN", COMPARE_GREATERTHAN: "COMPARE_LESSTHAN", COMPARE_LESSTHANOREQUALTO: "COMPARE_GREATERTHANOREQUALTO", COMPARE_GREATERTHANOREQUALTO: "COMPARE_LESSTHANOREQUALTO", COMPARE_EQUAL: "COMPARE_EQUAL" };
  for (const x of nodes) {
    if (x.class === "COLUMN_REF") out.columns.add(x.column_names.at(-1).toLowerCase());
    const s = text(x);
    if (s !== undefined && typeof (x.literal?.text ?? x.value?.value) === "string") out.strings.push(s);
    if (x.class === "FUNCTION" && x.function_name.toLowerCase() === "make_date") {
      const [y, m] = args(x).map((a) => Number(literal(a)));
      if (y && m) out.dates.push({ at: y * 12 + m - 1, side: "on" });
    }
    if (flip[x.type] && x.left && x.right) {
      for (const [a, b, op] of [[x.left, x.right, x.type], [x.right, x.left, flip[x.type]]]) {
        const p = part(a), n = Number(literal(b) ?? NaN);
        if (p) {
          const top = p === "month" ? 12 : p === "quarter" ? 4 : 9999, bottom = p === "year" ? 0 : 1;
          if (op === "COMPARE_EQUAL") say(p, n, n);
          else if (op === "COMPARE_GREATERTHANOREQUALTO") say(p, n, top);
          else if (op === "COMPARE_GREATERTHAN") say(p, n + 1, top);
          else if (op === "COMPARE_LESSTHANOREQUALTO") say(p, bottom, n);
          else say(p, bottom, n - 1);
        }
        date(b, op === "COMPARE_EQUAL" ? "on" : op === "COMPARE_LESSTHAN" ? "before" : op.startsWith("COMPARE_LESS") ? "upto" : "from");
      }
    }
    if (x.type === "COMPARE_BETWEEN") {
      const p = part(x.input);
      if (p) say(p, Number(literal(x.lower)), Number(literal(x.upper)));
      date(x.lower, "from"), date(x.upper, "upto");
    }
    if (x.type === "COMPARE_IN") {
      const [first, ...rest] = args(x), p = part(first);
      for (const v of rest) p ? say(p, Number(literal(v)), Number(literal(v))) : date(v, "on");
    }
  }
  return out;
}

/**
 * The first and last month of the data, counted from year 0, from the description of the files. Of the date columns the
 * query names, or else those of the largest table: the day a shop opened says nothing about the months that were sold.
 */
function span(tables, mentioned) {
  const at = (d) => ((m) => Number(m[3]) * 12 + Number(m[2]) - 1)(/(\d\d)\/(\d\d)\/(\d{4})/.exec(d));
  const dated = tables.flatMap((t) => t.columns.filter((c) => c.from && c.to).map((c) => ({ ...c, rows: t.rows })));
  if (!dated.length) return null;
  const most = Math.max(...dated.map((c) => c.rows)), own = dated.filter((c) => mentioned.has(c.name.toLowerCase()));
  const used = own.length ? own : dated.filter((c) => c.rows === most);
  return { names: new Set(dated.map((c) => c.name.toLowerCase())), column: used[0].name, first: Math.min(...used.map((c) => at(c.from))), last: Math.max(...used.map((c) => at(c.to))) };
}

/** A period the question names and the query does not keep to, in words for the model; null when all is in place. */
export async function offTime(run, sql, question, tables) {
  const asked = namedPeriods(question, tables);
  if (!(asked.today || asked.months.length || asked.quarters.length || asked.years.length)) return null;
  const q = read(await statements(run, sql)), data = span(tables, q.columns);
  if (!data) return null;
  const touches = [...q.columns].some((c) => data.names.has(c));
  if (asked.today && !touches) return `Câu hỏi nói tới một ngày nhưng truy vấn không lọc theo cột ${data.column}. Thêm điều kiện theo ngày.`;

  // Months (from year 0) that the data holds, and the months of the year the query names.
  const held = Array.from({ length: data.last - data.first + 1 }, (_, i) => data.first + i);
  const named = new Set();
  for (const [a, b] of q.parts.month) for (let m = Math.max(1, a); m <= Math.min(12, b); m++) named.add(m);
  for (const [a, b] of q.parts.quarter) for (let n = Math.max(1, a); n <= Math.min(4, b); n++) [1, 2, 3].forEach((k) => named.add((n - 1) * 3 + k));
  if (q.dates.length) {
    const lows = q.dates.filter((d) => d.side === "from"), highs = q.dates.filter((d) => d.side === "upto" || d.side === "before");
    const all = q.dates.map((d) => d.at);
    let from = Math.min(...all), to = Math.max(...all);
    if (lows.length && !highs.length) to = Math.max(to, data.last);
    if (highs.length && !lows.length) from = Math.min(from, data.first);
    for (let m = from; m <= to && m - from < 120; m++) named.add((m % 12) + 1);
  }
  // Text such as strftime(d, '%m') = '04' or '2026-04'.
  for (const s of q.strings) {
    const m = /^(?:20\d\d-)?(0[1-9]|1[0-2])$/.exec(s);
    if (m) named.add(Number(m[1]));
  }

  const wanted = [
    ...asked.months.map((m) => ({ label: `tháng ${m}`, months: [m], fix: `month(${data.column}) = ${m}` })),
    ...asked.quarters.map((n) => ({ label: `quý ${n}`, months: [1, 2, 3].map((k) => (n - 1) * 3 + k), fix: `quarter(${data.column}) = ${n}` })),
  ];
  for (const w of wanted) {
    const present = w.months.filter((m) => held.some((h) => (h % 12) + 1 === m));
    const need = present.length ? present : w.months;
    if (held.every((h) => w.months.includes((h % 12) + 1))) continue; // the file holds nothing else
    if (!need.every((m) => named.has(m))) return `Câu hỏi nói tới ${w.label} nhưng truy vấn không lọc đúng ${w.label} theo cột ngày. Thêm điều kiện ${w.fix}.`;
  }

  const years = new Set(q.dates.map((d) => Math.floor(d.at / 12)));
  for (const [a, b] of q.parts.year) for (let y = Math.max(2000, a); y <= Math.min(2099, b); y++) years.add(y);
  for (const s of q.strings) if (/^20\d\d(-|$)/.test(s)) years.add(Number(s.slice(0, 4)));
  const inData = new Set(held.map((h) => Math.floor(h / 12)));
  for (const y of asked.years) {
    if (years.has(y)) continue;
    if (inData.size === 1 && inData.has(y)) continue;
    // Each month or quarter that is asked for happens only in that year: leaving the year out changes nothing.
    const months = wanted.flatMap((w) => w.months);
    if (months.length && held.filter((h) => months.includes((h % 12) + 1)).every((h) => Math.floor(h / 12) === y)) continue;
    return `Câu hỏi nói tới năm ${y} nhưng truy vấn không lọc năm đó. Thêm điều kiện year(${data.column}) = ${y}.`;
  }
  return null;
}

/** A value of the shop the question names and the query does not use, in words for the model; null when all is in place. */
export async function offValue(run, sql, question, tables) {
  const { found } = namedValues(question, tables);
  if (!found.length) return null;
  const q = read(await statements(run, sql));
  const used = q.strings.map((s) => fold(s.replaceAll("%", "")).trim()).filter((s) => s.length >= 2);
  for (const { text: said, homes, turned } of found) {
    if (turned) continue;
    const want = fold(said);
    if (used.some((s) => s === want || (s.length >= 3 && (want.includes(s) || s.includes(want))))) continue;
    // Two values of one column set side by side: a query grouped by that column shows both.
    const beside = homes.some((h) => found.filter((f) => f.homes.some((x) => x.column === h.column)).length > 1 && q.columns.has(h.column.toLowerCase()));
    if (beside) continue;
    const { column, value } = homes[0];
    return `Câu hỏi nêu "${value}" nhưng truy vấn không dùng giá trị đó. Lọc ${column} = '${value.replaceAll("'", "''")}'.`;
  }
  return null;
}
