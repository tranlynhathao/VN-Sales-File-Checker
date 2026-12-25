// The Vietnamese description that the measured models were given, frozen with the graded runs.
// What the files hold, in words: names, types, date ranges and the values of short lists. No row.

import { name } from "../../web/lib/engine.js";

const TYPES = [
  [/^(TINY|SMALL|BIG|HUGE|U\w*)?INT|^INTEGER|^DECIMAL|^DOUBLE|^FLOAT/, "số"],
  [/^TIMESTAMP/, "ngày giờ"],
  [/^DATE/, "ngày"],
];

/** The structure of each table after the repairs. */
export async function describe(run, reports) {
  const tables = [];
  for (const { table, view, columns } of reports) {
    const v = name(view ?? table);
    const [{ n }] = await run(`SELECT count(*)::INT AS n FROM ${v}`);
    const out = { name: view ?? table, rows: n, columns: [] };
    for (const { column_name: column, column_type: type } of await run(`DESCRIBE ${v}`)) {
      const c = name(column);
      const found = columns.find((x) => x.column === column);
      const kind = found?.kind === "percent" ? "tỉ lệ, 0.1 là 10%" : (TYPES.find(([re]) => re.test(type))?.[1] ?? "chữ");
      const item = { name: column, type: kind };
      if (kind.startsWith("ngày")) {
        const [r] = await run(`SELECT strftime(min(${c}), '%d/%m/%Y') AS a, strftime(max(${c}), '%d/%m/%Y') AS b FROM ${v}`);
        if (r.a) Object.assign(item, { from: r.a, to: r.b });
      } else if (kind === "chữ" && found?.category) {
        item.values = (await run(`SELECT DISTINCT ${c} AS x FROM ${v} WHERE ${c} <> '' ORDER BY 1`)).map((r) => r.x);
      } else if (kind === "chữ" || (/INT/.test(type) && !out.columns.length)) {
        // A code that repeats, such as an order number with one row per item: counting rows would count it twice.
        const [{ d }] = await run(`SELECT count(DISTINCT ${c})::INT AS d FROM ${v}`);
        if (d > 1 && d < n) item.distinct = d;
      }
      const [{ empty }] = await run(`SELECT count(*) FILTER (${c} IS NULL)::INT AS empty FROM ${v}`);
      if (empty) item.empty = empty;
      out.columns.push(item);
    }
    tables.push(out);
  }
  return tables;
}

/** Columns with the same name in two tables are how the tables join. */
export function links(tables) {
  const out = [];
  tables.forEach((a, i) =>
    tables.slice(i + 1).forEach((b) => {
      const shared = a.columns.filter((c) => b.columns.some((d) => d.name === c.name && d.type === c.type)).map((c) => c.name);
      if (shared.length) out.push(`${a.name} nối với ${b.name} qua cột ${shared.join(", ")}`);
    }),
  );
  return out;
}

export function schemaText(tables) {
  const joined = links(tables);
  return tables
    .map(({ name: table, rows, columns }) => {
      const lines = columns.map((c) => {
        const more = [
          c.from && `từ ${c.from} đến ${c.to}`,
          c.values && `gồm: ${c.values.join("; ")}`,
          c.distinct && `${c.distinct} giá trị khác nhau, lặp lại trên nhiều dòng`,
          c.empty && `${c.empty} ô trống`,
        ].filter(Boolean);
        return `- ${c.name} (${c.type})${more.length ? `: ${more.join(", ")}` : ""}`;
      });
      return `Bảng ${table}, ${rows} dòng\n${lines.join("\n")}`;
    })
    .join("\n\n")
    .concat(joined.length ? `\n\n${joined.join("\n")}` : "");
}
