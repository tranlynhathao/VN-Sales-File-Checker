// What the files hold, in words: names, types, date ranges and the values of short lists. No row.

import { name } from "./engine.js";

const TYPES = [
  [/^(TINY|SMALL|BIG|HUGE|U\w*)?INT|^INTEGER|^DECIMAL|^DOUBLE|^FLOAT/, "number"],
  [/^TIMESTAMP/, "date and time"],
  [/^DATE/, "date"],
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
      const kind = found?.kind === "percent" ? "share, where 0.1 means 10%" : (TYPES.find(([re]) => re.test(type))?.[1] ?? "text");
      const item = { name: column, type: kind };
      if (kind.startsWith("date")) {
        const [r] = await run(`SELECT strftime(min(${c}), '%-d %b %Y') AS a, strftime(max(${c}), '%-d %b %Y') AS b FROM ${v}`);
        if (r.a) Object.assign(item, { from: r.a, to: r.b });
      } else if (kind === "text" && found?.category) {
        item.values = (await run(`SELECT DISTINCT ${c} AS x FROM ${v} WHERE ${c} <> '' ORDER BY 1`)).map((r) => r.x);
      } else if (kind === "text" || (/INT/.test(type) && !out.columns.length)) {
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
      if (shared.length) out.push(`${a.name} and ${b.name} share the ${shared.length === 1 ? "column" : "columns"} ${shared.join(", ")}`);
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
          c.from && `from ${c.from} to ${c.to}`,
          c.values && `values: ${c.values.join("; ")}`,
          c.distinct && `${c.distinct.toLocaleString("en-GB")} different values, repeated across rows`,
          c.empty && `${c.empty.toLocaleString("en-GB")} empty ${c.empty === 1 ? "cell" : "cells"}`,
        ].filter(Boolean);
        return `- ${c.name} (${c.type})${more.length ? `: ${more.join(", ")}` : ""}`;
      });
      return `Table ${table}, ${rows.toLocaleString("en-GB")} ${rows === 1 ? "row" : "rows"}\n${lines.join("\n")}`;
    })
    .join("\n\n")
    .concat(joined.length ? `\n\n${joined.join("\n")}` : "");
}
