// What stands between a query and the visitor's data. Works on any DuckDB, in the
// browser or in Node, through one function: run(sql) -> Promise<object[]>.

const quote = (text) => `'${String(text).replaceAll("'", "''")}'`;
export const name = (text) => `"${String(text).replaceAll('"', '""')}"`;

const HARMLESS = ["unnest", "range", "generate_series"];

/** Tables read, names defined in WITH, and functions used as tables, from DuckDB's own syntax tree. */
function sources(tree, out = { read: [], defined: [], functions: [] }) {
  if (Array.isArray(tree)) tree.forEach((x) => sources(x, out));
  else if (tree && typeof tree === "object") {
    if (tree.type === "BASE_TABLE") out.read.push(tree.schema_name ? `${tree.schema_name}.${tree.table_name}` : tree.table_name);
    if (tree.type === "TABLE_FUNCTION" && !HARMLESS.includes(tree.function?.function_name)) out.functions.push(tree.function?.function_name);
    for (const entry of tree.cte_map?.map ?? []) out.defined.push(entry.key);
    Object.values(tree).forEach((x) => sources(x, out));
  }
  return out;
}

/** Close every way out of the database, then lock the settings. Load the files first. */
export async function lockDown(run) {
  for (const setting of [
    "autoload_known_extensions = false",
    "autoinstall_known_extensions = false",
    "allow_community_extensions = false",
    "enable_external_access = false",
    "lock_configuration = true",
  ])
    await run(`SET ${setting}`);
}

/**
 * Accept one SELECT and nothing else. DuckDB's own parser decides, not a list of words, so a
 * column called "update" passes and a hidden second statement does not. With `tables`, the query
 * may read only those (and the names it defines itself in WITH).
 */
export async function check(run, sql, tables) {
  const [{ tree }] = await run(`SELECT json_serialize_sql(${quote(sql)})::VARCHAR AS tree`);
  const parsed = JSON.parse(tree);
  if (parsed.error) return { ok: false, why: parsed.error_message };
  if (parsed.statements.length !== 1) return { ok: false, why: "Only one statement is allowed" };
  if (tables) {
    const { read, defined, functions } = sources(parsed.statements[0]);
    const other = read.filter((t) => !tables.includes(t) && !defined.includes(t));
    const real = (await run("SELECT table_name AS t FROM duckdb_tables() UNION SELECT view_name FROM duckdb_views()")).map((r) => r.t);
    const hiding = defined.filter((t) => real.includes(t) && !tables.includes(t));
    if (hiding.length) return { ok: false, why: `Choose another name in WITH: ${hiding.join(", ")}` };
    if (other.length) return { ok: false, why: `Unknown table: ${other.join(", ")}` };
    if (functions.length) return { ok: false, why: `Not allowed as a table: ${functions.join(", ")}` };
  }
  try {
    await run(`EXPLAIN ${sql}`);
  } catch (error) {
    return { ok: false, why: String(error.message ?? error) };
  }
  return { ok: true };
}

export const statements = async (run, sql) => JSON.parse((await run(`SELECT json_serialize_sql(${quote(sql)})::VARCHAR AS tree`))[0].tree).statements;
const column = (x) => (x?.class === "COLUMN_REF" ? x.column_names.at(-1).toLowerCase() : null);

const SUMS = ["+", "-"], PRODUCTS = ["*", "/", "//", "%"];

/**
 * Columns whose empty cells would silently take the rest of a row with them: `price * (1 - discount)` is
 * empty, not `price`, where no discount was noted. Only sums and differences do harm; an empty factor counts
 * as nothing in a total either way. A query that says what it does with the empty cells is left alone.
 */
export async function swallowed(run, sql, columns) {
  if (!columns.length) return [];
  const found = new Set(), handled = new Set();
  const parts = (x) => x.arguments?.map((a) => a.expression) ?? x.children ?? []; // DuckDB has used both shapes
  const operands = (x) => (x?.class === "FUNCTION" && [...SUMS, ...PRODUCTS].includes(x.function_name) ? parts(x).flatMap(operands) : [column(x)]);
  (function walk(x) {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    if (x.class === "FUNCTION" && SUMS.includes(x.function_name) && parts(x).length === 2) operands(x).forEach((c) => c && found.add(c));
    if (/^OPERATOR_IS_(NOT_)?NULL$/.test(x.type)) parts(x).forEach((c) => handled.add(column(c)));
    if (x.alias) handled.add(x.alias.toLowerCase()); // a name the query defines itself is not the column of the file
    Object.values(x).forEach(walk);
  })(await statements(run, sql));
  return columns.filter((c) => found.has(c.toLowerCase()) && !handled.has(c.toLowerCase()));
}

/** Columns with a time of day that are compared with `<= '2026-06-30'`: that is midnight, so the last day is lost. */
export async function cutShort(run, sql, columns) {
  if (!columns.length) return [];
  const found = new Set();
  const midnight = (x) => (x?.class === "CAST" ? midnight(x.child) : x?.class === "CONSTANT" && /^\d{4}-\d\d?-\d\d?( 00:00(:00)?)?$/.test(x.literal?.text ?? x.value?.value ?? ""));
  (function walk(x) {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    const [at, limit] = { COMPARE_BETWEEN: [x.input, x.upper], COMPARE_LESSTHANOREQUALTO: [x.left, x.right], COMPARE_GREATERTHANOREQUALTO: [x.right, x.left] }[x.type] ?? [];
    if (column(at) && midnight(limit)) found.add(column(at));
    Object.values(x).forEach(walk);
  })(await statements(run, sql));
  return columns.filter((c) => found.has(c.toLowerCase()));
}

/**
 * Values looked for in a column that does not hold them, such as product = 'Fridges' where "Fridges" is a group in
 * another table: the query runs and finds nothing. `tables` is the description of the files; only columns with a
 * listed set of values can be judged. Each entry says where the value is instead, if anywhere.
 */
export async function strayed(run, sql, tables) {
  const listed = tables.flatMap((t) => t.columns.filter((c) => c.values).map((c) => ({ table: t.name, column: c.name, values: c.values })));
  if (!listed.length) return [];
  const known = new Set(tables.flatMap((t) => t.columns.filter((c) => !c.values).map((c) => c.name.toLowerCase())));
  const text = (x) => (x?.class === "CONSTANT" ? (x.literal?.text ?? x.value?.value) : undefined);
  const found = [], defined = new Set();
  const look = (col, value) => {
    if (!col || typeof value !== "string" || known.has(col) || found.some((f) => f.column.toLowerCase() === col && f.value === value)) return;
    const own = listed.filter((l) => l.column.toLowerCase() === col);
    if (own.length && !own.some((l) => l.values.includes(value)))
      found.push({ column: own[0].column, value, values: own[0].values, at: listed.filter((l) => l.values.includes(value)).map(({ table, column }) => ({ table, column })) });
  };
  (function walk(x) {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    if (/^COMPARE_(NOT)?EQUAL$/.test(x.type)) look(column(x.left), text(x.right)), look(column(x.right), text(x.left));
    if (/^COMPARE_(NOT_)?IN$/.test(x.type)) {
      const [first, ...rest] = x.children ?? x.arguments?.map((a) => a.expression) ?? [];
      rest.forEach((v) => look(column(first), text(v)));
    }
    if (x.alias) defined.add(x.alias.toLowerCase());
    Object.values(x).forEach(walk);
  })(await statements(run, sql));
  return found.filter((f) => !defined.has(f.column.toLowerCase()));
}

/** Run a checked query and never hand back more rows than asked for. */
export async function select(run, sql, limit = 1000, tables) {
  const verdict = await check(run, sql, tables);
  if (!verdict.ok) throw new Error(verdict.why);
  const body = sql.trim().replace(/;\s*$/, "");
  return run(`SELECT * FROM (\n${body}\n) LIMIT ${Number(limit)}`);
}
