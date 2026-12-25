// Can the form say what the graded questions ask? For the generated sets the form is read off the reference query
// of each kind of question; for the coffee shop each one is filled in without a model. Each one is translated, run and graded.
//
//   node eval/frames.mjs

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { graded } from "../train/grade.mjs";
import { translate } from "./ask/frame.js";
import { ask } from "./ask/agent.js";
import { grade } from "./score.mjs";
import { openShop, SHOPS } from "./shops.mjs";
import { coffee, form, v } from "./frames-coffee.mjs";

const PART = { year: "year", quarter: "quarter", month: "month", dayofweek: "weekday", hour: "hour" };
const unquote = (s) => s.slice(1, -1).replaceAll("''", "'");
/** The simple conditions that the generator writes, joined by AND. */
function conditions(text = "") {
  return text.split(" AND ").filter(Boolean).flatMap((c) => {
    let m;
    if ((m = c.match(/^(\w+) <> ('.*')$/))) return [{ column: m[1], op: "!=", value: unquote(m[2]) }];
    if ((m = c.match(/^(year|quarter|month|dayofweek|hour)\((\w+)\) (=|>=) (\d+)$/))) return [{ column: m[2], part: PART[m[1]], op: m[3], number: Number(m[4]) }];
    if ((m = c.match(/^(year|quarter|month|dayofweek|hour)\((\w+)\) IN \(([\d, ]+)\)$/))) return m[3].split(",").map((n) => ({ column: m[2], part: PART[m[1]], op: "=", number: Number(n) }));
    if ((m = c.match(/^(\w+) IN \(('.*?'), ('.*')\)$/))) return [m[2], m[3]].map((x) => ({ column: m[1], op: "=", value: unquote(x) }));
    if ((m = c.match(/^(\w+) = ('.*')$/))) return [{ column: m[1], op: "=", value: unquote(m[2]) }];
    throw new Error(`condition: ${c}`);
  });
}

/** The row value of a sum in the generator's words: qty * price, the discount, and what is taken off. */
function amount(expression) {
  let m;
  if ((m = expression.match(/^(\w+) \* (\w+) \* coalesce\((\w+), 0\)$/))) return v("sum", [m[1], m[2], m[3]]);
  if ((m = expression.match(/^(\w+)(?: \* (\w+))?(?: \* \(1 - coalesce\((\w+), 0\)\))?(?: - (\w+) \* (\w+))?$/))) return v("sum", [m[1], m[2]].filter(Boolean), m[3] ?? "", m[4] ? [m[4], m[5]] : []);
  throw new Error(`amount: ${expression}`);
}

/** The reference query of one kind of question, written as a form; throws where it does not fit. */
export function formOf(kind, sql) {
  const from = sql.match(/ FROM (\w+)(?: JOIN (\w+) USING \((\w+)\))?/);
  const tail = (s) => s.replace(/ (GROUP BY|ORDER BY|LIMIT) .*$/, "");
  const where = () => conditions(sql.includes(" WHERE ") ? tail(sql.slice(sql.indexOf(" WHERE ") + 7)) : "");
  const table = from?.[1], money = { show: "tien" };
  let m;
  switch (kind) {
    case "total": case "whole": case "badMoney": case "profit": case "discount":
      m = sql.match(/^SELECT sum\((.*)\) AS \w+ FROM /);
      return form(table, amount(m[1]), { where: where(), ...money });
    case "quantity":
      return form(table, v("sum", [sql.match(/^SELECT sum\((\w+)\)/)[1]]), { where: where() });
    case "orders": case "people":
      return form(table, v("count_distinct", [sql.match(/count\(DISTINCT (\w+)\)/)[1]]), { where: where() });
    case "best": case "ranking": {
      m = sql.match(/^SELECT (\w+), (sum|count)\((DISTINCT )?(.*)\) AS (\w+) FROM .* GROUP BY \w+ ORDER BY \w+( DESC)?(?: LIMIT (\d+))?$/);
      const value = m[2] === "count" ? v("count_distinct", [m[4]]) : amount(m[4]);
      return form(table, value, { where: where(), group_by: m[1], order: m[6] ? "desc" : "asc", limit: Number(m[7] ?? 0), show: m[2] === "sum" && value.times.length > 1 ? "tien" : "so" });
    }
    case "basket": case "daily": {
      m = sql.match(/^SELECT sum\((.*)\) \/ count\(DISTINCT (\w+)(?:::DATE)?\) AS/);
      return form(table, amount(m[1]), { divide_by: v("count_distinct", [m[2]]), where: where(), ...money });
    }
    case "share":
      m = sql.match(/^SELECT sum\((.*?)\) FILTER \((.*)\) \/ sum/);
      return form(table, amount(m[1]), { share_of: conditions(m[2]), where: where(), show: "phan_tram" });
    case "rate": case "hours":
      m = sql.match(/^SELECT count\(DISTINCT (\w+)\) FILTER \((.*?)\) \/ count/) ;
      return form(table, v("count_distinct", [m[1]]), { share_of: conditions(m[2]), where: where(), show: "phan_tram" });
    case "growth":
      m = sql.match(/^SELECT sum\((.*?)\) FILTER \((.*?)\) \/ sum\(.*?\) FILTER \((.*?)\) - 1 AS/);
      return form(table, amount(m[1]), { compare: { how: "change", first: conditions(m[2]), second: conditions(m[3]) }, where: where(), show: "phan_tram" });
    case "gap":
      m = sql.match(/^SELECT sum\((.*?)\) FILTER \((.*?)\) - sum\(.*?\) FILTER \((.*?)\) AS/);
      return form(table, amount(m[1]), { compare: { how: "difference", first: conditions(m[2]), second: conditions(m[3]) }, where: where(), ...money });
    case "margin":
      m = sql.match(/^SELECT (\w+), sum\((.*?)\) \/ sum\((.*?)\) AS bien_lai .* ORDER BY bien_lai( DESC)? LIMIT 1$/);
      return form(table, amount(m[2]), { divide_by: amount(m[3]), group_by: m[1], where: where(), order: m[4] ? "desc" : "asc", limit: 1, show: "phan_tram" });
    case "listed":
      m = sql.match(/^SELECT (\w+), (\w+) \/ (\w+) AS ti_le FROM (\w+) ORDER BY ti_le( DESC)? LIMIT 1$/);
      return form(m[4], v("sum", [m[2]]), { divide_by: v("sum", [m[3]]), group_by: m[1], order: m[5] ? "desc" : "asc", limit: 1, show: "phan_tram" });
    case "price":
      m = sql.match(/^SELECT (min|max)\((\w+)\)/);
      return form(table, v(m[1], [m[2]]), { where: where(), ...money });
    case "monthly":
      m = sql.match(/^SELECT date_trunc\('month', \w+\)::DATE AS thang, sum\((.*?)\) AS doanh_thu /);
      return form(table, amount(m[1]), { where: where(), group_by: "month", ...money });
    case "regulars":
      m = sql.match(/FROM \(SELECT (\w+) FROM (\w+)(?: WHERE (.*?))? GROUP BY \w+ HAVING count\(DISTINCT (\w+)\) >= (\d+)\)$/);
      return form(m[2], v("count_distinct", [m[4]]), { where: conditions(m[3]), then: { take: "count", per: m[1], at_least: Number(m[5]) } });
    case "both":
      m = sql.match(/FROM \(SELECT (\w+) FROM (\w+) JOIN \w+ USING \(\w+\) WHERE (.*?) GROUP BY \w+ HAVING count\(DISTINCT (\w+)\) = 2\)$/);
      return form(m[2], v("count_distinct", [m[4]]), { where: conditions(m[3]), then: { take: "count", per: m[1], at_least: 2 } });
    case "largest":
      m = sql.match(/FROM \(SELECT sum\((.*?)\) AS tong FROM (\w+)(?: WHERE (.*?))? GROUP BY (\w+)\)$/);
      return form(m[2], amount(m[1]), { where: conditions(m[3]), then: { take: "max", per: m[4], at_least: 0 }, ...money });
    case "unsold":
      m = sql.match(/^SELECT count\(\*\) AS chua_ban FROM (\w+) WHERE (\w+) NOT IN \(SELECT \w+ FROM (\w+)\)$/);
      return form(m[1], v("count"), { never_in: m[3] });
  }
  throw new Error(`kind: ${kind}`);
}

/** Does the form, put through the page, give the answer the grader expects? */
export async function says(question, filled, tables, notes, run, clean) {
  const model = async () => JSON.stringify(translate(filled, tables));
  const reply = await ask({ question: question.ask, tables, notes, run, model, tries: 1 });
  return { grade: grade(question, reply, clean), problem: reply.steps?.at(-1)?.problem };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const count = async (label, visitAll) => {
    const out = { fits: 0, total: 0, not: {} };
    await visitAll(async (kind, work) => {
      out.total++;
      let got;
      try {
        got = await work();
      } catch (error) {
        got = { grade: "error", problem: error.message };
      }
      if (got.grade === "right") out.fits++;
      else (out.not[kind] ??= []).push(got.problem ?? got.grade);
    });
    console.log(label, `${out.fits}/${out.total}`, JSON.stringify(Object.fromEntries(Object.entries(out.not).map(([k, l]) => [k, [l.length, String(l[0]).slice(0, 200)]]))));
  };
  const second = JSON.parse(await readFile(new URL("../train/graded-2.json", import.meta.url), "utf8"));
  for (const [label, set] of [["set one", undefined], ["set two", second]])
    await count(label, (each) => graded(async ({ q, sql, tables, notes, run }) => {
      if (!q.missing) await each(q.kind, () => says(q, formOf(q.kind, sql), tables, notes, run));
    }, set));
  const shop = SHOPS["quan-ca-phe"], { run, tables } = await openShop(shop);
  await count("coffee shop", async (each) => {
    for (const q of shop.possible) await each(q.id, () => says(q, coffee(q.id), tables, shop.notes, run, shop.clean));
  });
}
