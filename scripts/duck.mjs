// DuckDB in Node, shaped like the one in the page: run(sql) -> rows as plain objects.

import { DuckDBInstance } from "@duckdb/node-api";
import { fileURLToPath } from "node:url";

export async function open() {
  const connection = await (await DuckDBInstance.create(":memory:")).connect();
  return async (sql) => (await connection.runAndReadAll(sql)).getRowObjects();
}

/** Load a CSV as text: guessing types is exactly what goes wrong with 45.000 and 03/04/2026. */
export async function load(run, table, file) {
  const path = (file instanceof URL ? fileURLToPath(file) : file).replaceAll("'", "''");
  await run(`CREATE TABLE "${table}" AS SELECT * FROM read_csv('${path}', all_varchar = true)`);
}
