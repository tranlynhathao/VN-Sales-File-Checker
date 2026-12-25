// Finds what makes a spreadsheet give wrong totals, and builds a tidy view of it.
// Every finding is counted by a query.

import { name } from "./engine.js";

const FEW = 40; // a text column with at most this many spellings is treated as a category

/** One spelling for values that a reader would call the same. */
const same = (c) => `lower(trim(nfc_normalize(${c})))`;

/** The spelling to keep: the most used one that has both capitals and small letters, else the most used one. */
const best = (c, over = "") => {
  const x = `trim(nfc_normalize(${c}))`;
  return `coalesce(mode(${x}) FILTER (${x} <> lower(${x}) AND ${x} <> upper(${x}))${over}, mode(${x})${over})`;
};

const like = (re) => (c) => `regexp_matches(${c}, '${re}')`;
const when = (re, format) => (c) => `(regexp_matches(${c}, '${re}') AND try_strptime(${c}, '${format}') IS NOT NULL)`;
const DAY = "^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}";
const GROUPS = "-?([1-9][0-9]{0,2}([.][0-9]{3})*|0)"; // 45.000 is forty-five thousand in Vietnam, where the sample shop is
const COMMAS = "-?([1-9][0-9]{0,2}(,[0-9]{3})*|0)";

// The first kind that fits every filled cell of a column wins. Day before month is tried first.
// A leading zero means a code or a telephone number, which stays text.
const KINDS = [
  ["whole", like("^-?(0|[1-9][0-9]*)$"), (c) => `${c}::BIGINT`],
  ["dotted", like(`^${GROUPS}$`), (c) => `replace(${c}, '.', '')::BIGINT`],
  ["comma", like(`^${COMMAS}$`), (c) => `replace(${c}, ',', '')::BIGINT`],
  ["money", like(`^(${GROUPS}|${COMMAS})\\s?(đ|₫|VNĐ|VND|vnđ|vnd)$`), (c) => `regexp_replace(${c}, '[^0-9-]', '', 'g')::BIGINT`],
  ["percent", like("^[0-9]+([.,][0-9]+)?\\s?%$"), (c) => `replace(rtrim(${c}, ' %'), ',', '.')::DOUBLE / 100`],
  ["decimal", like("^-?(0|[1-9][0-9]*)([.,][0-9]+)?$"), (c) => `replace(${c}, ',', '.')::DOUBLE`],
  ["date", when(`${DAY}$`, "%d/%m/%Y"), (c) => `strptime(${c}, '%d/%m/%Y')::DATE`],
  ["moment", when(`${DAY} [0-9:]{4,5}$`, "%d/%m/%Y %H:%M"), (c) => `strptime(${c}, '%d/%m/%Y %H:%M')`],
  ["moment", when(`${DAY} [0-9:]{7,8}$`, "%d/%m/%Y %H:%M:%S"), (c) => `strptime(${c}, '%d/%m/%Y %H:%M:%S')`],
  ["date", when(`${DAY}$`, "%m/%d/%Y"), (c) => `strptime(${c}, '%m/%d/%Y')::DATE`],
  ["date", when("^[0-9]{4}-[0-9]{2}-[0-9]{2}$", "%Y-%m-%d"), (c) => `${c}::DATE`],
  ["moment", like("^[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}(:[0-9]{2})?$"), (c) => `${c}::TIMESTAMP`],
];

/** Look at one table whose columns were all loaded as text. */
export async function inspect(run, table) {
  const described = await run(`DESCRIBE ${name(table)}`);
  const columns = [];
  for (const { column_name: column, column_type: type } of described) {
    const c = name(column);
    if (type !== "VARCHAR") {
      // an Excel cell that is already a number or a date
      const [{ empty }] = await run(`SELECT count(*) FILTER (${c} IS NULL)::INT AS empty FROM ${name(table)}`);
      columns.push({ column, kind: "typed", empty, spellings: 0, values: 0, category: false });
      continue;
    }
    const tests = KINDS.map(([, fits], i) => `count(*) FILTER (${fits(c)}) AS k${i}`);
    const [found] = await run(
      `SELECT count(*) FILTER (${c} IS NOT NULL AND ${c} <> '') AS filled, count(*) AS total,
       count(DISTINCT ${c}) AS spellings, count(DISTINCT ${same(c)}) AS values, ${tests}
       FROM ${name(table)}`,
    );
    const n = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, Number(v)]));
    const how = n.filled ? KINDS.findIndex((_, i) => n[`k${i}`] === n.filled) : -1;
    const kind = KINDS[how]?.[0] ?? null;
    columns.push({
      column,
      kind,
      how,
      empty: n.total - n.filled,
      spellings: n.spellings,
      values: n.values,
      category: !kind && n.values <= FEW,
    });
  }
  const [{ total, distinct }] = await run(
    `SELECT (SELECT count(*) FROM ${name(table)}) AS total,
     (SELECT count(*) FROM (SELECT DISTINCT * FROM ${name(table)})) AS "distinct"`,
  );
  return { table, rows: Number(total), repeated: Number(total) - Number(distinct), columns };
}

/**
 * SQL of a view in which numbers are numbers, dates are dates, one value has one spelling and
 * repeated rows are gone.
 */
export function tidyView(report, view, { repeated = true, spelling = true, numbers = true } = {}) {
  const t = name(report.table);
  const parts = report.columns.map(({ column, kind, how, category, spellings, values }) => {
    const c = name(column);
    if (kind === "typed") return c;
    if (["dotted", "money"].includes(kind) && !numbers)
      return `CASE WHEN ${c} <> '' THEN try_cast(regexp_replace(${c}, '[^0-9.-]', '', 'g') AS DOUBLE) END AS ${c}`; // how an English program reads it
    const cast = KINDS[how]?.[2];
    if (cast) return `CASE WHEN ${c} <> '' THEN ${cast(c)} END AS ${c}`;
    if (spelling && category && spellings > values)
      return `(SELECT ${best(`i.${c}`)} FROM ${t} i WHERE ${same(`i.${c}`)} = ${same(`o.${c}`)}) AS ${c}`;
    return spelling ? `trim(nfc_normalize(${c})) AS ${c}` : `${c} AS ${c}`;
  });
  const from = repeated ? `(SELECT DISTINCT * FROM ${t})` : t;
  return `CREATE OR REPLACE VIEW ${name(view)} AS SELECT ${parts.join(",\n  ")}\nFROM ${from} o`;
}

/** The repairs of one table in a form that can be shown: what, how many, and real examples. */
export async function repairs(run, report) {
  const t = name(report.table);
  const out = [];
  if (report.repeated) out.push({ id: "repeated", count: report.repeated });
  for (const { column, kind, category, spellings, values, empty } of report.columns) {
    const c = name(column);
    if (["dotted", "money"].includes(kind)) {
      const [{ x }] = await run(`SELECT mode(${c}) AS x FROM ${t} WHERE regexp_matches(${c}, '[.,]')`);
      out.push({ id: "numbers", column, count: report.rows - empty, example: x });
    }
    if (category && spellings > values) {
      const groups = await run(
        `SELECT any_value(m) AS keep, count(DISTINCT ${c})::INT AS n,
         string_agg(DISTINCT ${c}, '\u0001') AS seen, (count(*) FILTER (${c} <> m))::INT AS touched
         FROM (SELECT ${c}, ${best(c, ` OVER (PARTITION BY ${same(c)})`)} AS m FROM ${t} WHERE ${c} <> '')
         GROUP BY ${same(c)} HAVING count(DISTINCT ${c}) > 1 ORDER BY n DESC, 1`,
      );
      out.push({
        id: "spelling",
        column,
        count: groups.reduce((sum, g) => sum + g.touched, 0),
        groups: groups.map((g) => ({ keep: g.keep, seen: g.seen.split("\u0001").filter((x) => x !== g.keep) })),
      });
    }
  }
  return out;
}
