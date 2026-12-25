// How many correct queries give a wrong number when one kind of untidiness is left in?
//
//   node eval/untidy.mjs

import { fileURLToPath } from "node:url";
import { load, open } from "../scripts/duck.mjs";
import { records } from "../scripts/make_shop.mjs";
import { inspect, tidyView } from "../web/lib/tidy.js";
import { QUESTIONS } from "./questions.mjs";

const TABLES = ["don_hang", "thuc_don", "cua_hang"];
const file = (t) => new URL(`../web/data/quan-ca-phe/${t}.csv`, import.meta.url);
const clean = records();

async function tidy(options = {}) {
  const run = await open();
  for (const t of TABLES) {
    await load(run, `${t}_goc`, file(t));
    await run(tidyView(await inspect(run, `${t}_goc`), t, options));
  }
  return run;
}

/** Everything typed by DuckDB's own guess, as a plain "open the CSV" would do. */
async function guessed() {
  const run = await open();
  for (const t of TABLES)
    await run(`CREATE TABLE ${t} AS SELECT * FROM read_csv('${fileURLToPath(file(t)).replaceAll("'", "''")}')`);
  return run;
}

const cases = {
  "tidy view": await tidy(),
  "repeated rows left in": await tidy({ repeated: false }),
  "spellings left as typed": await tidy({ spelling: false }),
  "file opened as it is": await guessed(),
};

for (const [label, run] of Object.entries(cases)) {
  const tally = { right: 0, wrong: 0, error: 0 };
  const worst = [];
  for (const q of QUESTIONS) {
    const want = q.answer(clean);
    try {
      const got = Object.values((await run(q.sql))[0])[0];
      const off = typeof want === "string" ? Number(got !== want) : Math.abs(Number(got) - want) / Math.abs(want);
      const ok = off <= 0.001; // a tenth of a percent
      tally[ok ? "right" : "wrong"]++;
      if (!ok) worst.push(`${q.id} ${typeof want === "string" ? got : `${(off * 100).toFixed(1)}%`}`);
    } catch {
      tally.error++;
    }
  }
  console.log(label.padEnd(26), JSON.stringify(tally), worst.join(", "));
}
