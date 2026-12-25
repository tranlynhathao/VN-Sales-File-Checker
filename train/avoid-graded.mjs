// Writes every question that any model is graded on, in the form that train/make.mjs --avoid reads: the three graded
// sets, their rewordings and the three shops.  node train/avoid-graded.mjs
import { readFile, writeFile } from "node:fs/promises";
import { SHOPS } from "../eval/shops.mjs";
import { graded } from "./grade.mjs";

const read = async (f) => JSON.parse(await readFile(new URL(f, import.meta.url), "utf8"));
const asks = new Set();
for (const set of [undefined, await read("graded-2.json"), await read("graded-3.json")]) for (const q of await graded(undefined, set)) asks.add(q.ask);
for (const f of ["reworded.json", "reworded-2.json", "reworded-3.json"]) for (const t of Object.values(await read(f))) asks.add(t);
for (const s of Object.values(SHOPS)) for (const q of [...s.possible, ...s.impossible]) asks.add(q.ask);
const lines = [...asks].map((content) => JSON.stringify({ messages: [null, { role: "user", content }] }));
await writeFile(new URL("avoid-graded.jsonl", import.meta.url), lines.join("\n") + "\n");
console.log(asks.size, "questions to keep out");
