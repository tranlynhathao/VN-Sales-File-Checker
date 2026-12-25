// The shops a model can be asked about, all in one shape.

import { records as coffee } from "../scripts/make_shop.mjs";
import { load, open } from "../scripts/duck.mjs";
import { describe } from "./ask/agent.js";
import { lockDown } from "../web/lib/engine.js";
import { inspect, tidyView } from "../web/lib/tidy.js";
import * as first from "./questions.mjs";
import * as second from "./shops/quan-ao.mjs";
import * as third from "./shops/thu-cung.mjs";

const shop = (set, clean, folder, tables) => ({ notes: set.NOTES, possible: set.QUESTIONS, impossible: set.IMPOSSIBLE, clean, folder: new URL(folder, import.meta.url), tables });

export const SHOPS = {
  "quan-ca-phe": shop(first, coffee(), "../web/data/quan-ca-phe/", ["don_hang", "thuc_don", "cua_hang"]), // guides decisions
  "quan-ao": shop(second, second.records(), "./shops/quan-ao/", ["don", "san_pham", "quang_cao"]), // final figures only
  "thu-cung": shop(third, third.records(), "./shops/thu-cung/", ["hoa_don", "san_pham", "chi_nhanh"]), // third set: decides about the next model
};

export async function openShop({ folder, tables }, options) {
  const run = await open(), reports = [];
  for (const table of tables) {
    await load(run, `${table}_goc`, new URL(`${table}.csv`, folder));
    const report = { ...(await inspect(run, `${table}_goc`)), view: table };
    await run(tidyView(report, table, options));
    reports.push(report);
  }
  await lockDown(run);
  return { run, reports, tables: await describe(run, reports) };
}
