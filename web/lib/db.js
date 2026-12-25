// DuckDB in the page, with the same shape as the one in the tests: run(sql) -> plain objects.

import * as duckdb from "../vendor/duckdb.js";
import { name } from "./engine.js";

const HOME = new URL("../vendor/", import.meta.url);
const [DATE, TIMESTAMP] = [8, 10]; // Arrow type numbers

function rows(result) {
  const when = result.schema.fields.filter((f) => [DATE, TIMESTAMP].includes(f.type.typeId)).map((f) => f.name);
  return result.toArray().map((r) => {
    const row = r.toJSON();
    for (const c of when) if (row[c] !== null) row[c] = new Date(Number(row[c]));
    return row;
  });
}

export async function open() {
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(new URL("duckdb-browser-eh.worker.js", HOME)));
  await db.instantiate(new URL("duckdb-eh.wasm", HOME).href);
  await db.open({ query: { castBigIntToDouble: true, castDecimalToDouble: true } });
  const connection = await db.connect();
  const run = async (sql) => rows(await connection.query(sql));
  await run(`SET custom_extension_repository = '${new URL("ext", HOME).href}'`);
  await run("INSTALL json");
  await run("LOAD json");
  return { db, run, close: () => db.terminate() };
}

/** A file name as a table name: "Đơn hàng T6.xlsx" -> don_hang_t6. */
export function tableName(file) {
  const plain = file
    .replace(/\.[^.]+$/, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return /^[a-z]/.test(plain) ? plain : `bang_${plain || "1"}`;
}

/** Load one CSV (as text, nothing guessed) or the first sheet of one Excel file. Returns the name of the raw table. */
export async function load({ db, run }, file, bytes) {
  const raw = `${tableName(file)}_goc`;
  const excel = /\.xlsx$/i.test(file);
  const inside = `${raw}.${excel ? "xlsx" : "csv"}`;
  await db.registerFileBuffer(inside, new Uint8Array(bytes));
  if (excel) {
    await run("INSTALL excel");
    await run("LOAD excel");
  }
  await run(`CREATE TABLE ${name(raw)} AS SELECT * FROM ${excel ? `read_xlsx('${inside}', header = true)` : `read_csv('${inside}', all_varchar = true)`}`);
  await db.dropFile(inside);
  return raw;
}
