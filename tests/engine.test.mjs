import assert from "node:assert/strict";
import { test } from "node:test";
import { open } from "../scripts/duck.mjs";
import { check, cutShort, lockDown, select, swallowed } from "../web/lib/engine.js";

const run = await open();
await run(`CREATE TABLE t AS SELECT i, 'x' AS "update" FROM range(5000) r(i)`);
await run("CREATE TABLE s AS SELECT * FROM (VALUES (2, 100, 0.1), (1, 50, NULL)) v(qty, price, off)");
await lockDown(run);

test("one SELECT passes, whatever its columns are called", async () => {
  assert.deepEqual(await check(run, `SELECT "update", count(*) FROM t GROUP BY 1`), { ok: true });
  assert.deepEqual(await check(run, "WITH a AS (SELECT 1 AS x) SELECT x FROM a;"), { ok: true });
});

for (const sql of [
  "DROP TABLE t",
  "SELECT 1; DROP TABLE t",
  "UPDATE t SET i = 0",
  "INSERT INTO t VALUES (1, 'y')",
  "COPY t TO 'out.csv'",
  "ATTACH 'other.db'",
  "INSTALL httpfs",
  "SET lock_configuration = false",
  "SELECT * FROM read_csv('/etc/passwd')",
  "SELECT * FROM '/etc/passwd'",
  "SELECT content FROM read_text('/etc/hosts')",
  "SELECT nothing FROM t",
])
  test(`refused: ${sql}`, async () => {
    assert.equal((await check(run, sql)).ok, false);
    await assert.rejects(select(run, sql));
  });

test("the table survived and results are cut", async () => {
  assert.equal((await run("SELECT count(*)::INT AS n FROM t"))[0].n, 5000);
  assert.equal((await select(run, "SELECT * FROM t -- a comment at the end", 10)).length, 10);
});

test("an empty cell that would take its row along is noticed", async () => {
  const lost = (sql) => swallowed(run, sql, ["off"]);
  assert.equal((await run("SELECT sum(qty * price * (1 - off))::INT AS x FROM s"))[0].x, 180); // 230 is right: the second row vanished
  for (const sql of [
    "SELECT sum(qty * price * (1 - off)) FROM s",
    "SELECT sum(qty * price * (1 - s.off)) FROM s",
    'SELECT sum(price - price * "OFF") FROM s',
    "WITH a AS (SELECT qty * price * (1 - off) AS paid FROM s) SELECT avg(paid) FROM a",
    "SELECT sum(CASE WHEN qty > 1 THEN price * (1 - off) ELSE 0 END) FROM s",
  ])
    assert.deepEqual(await lost(sql), ["off"], sql);
  for (const sql of [
    "SELECT sum(qty * price * (1 - coalesce(off, 0))) FROM s",
    "SELECT sum(qty * price * (1 - off)) FROM s WHERE off IS NOT NULL",
    "SELECT sum(CASE WHEN off IS NULL THEN price ELSE price * (1 - off) END) FROM s",
    "WITH a AS (SELECT price, coalesce(off, 0) AS off FROM s) SELECT sum(price * (1 - off)) FROM a",
    "SELECT sum(qty * price * off) FROM s", // an empty factor adds nothing, and nothing was given away
    "SELECT sum(price) - sum(off) FROM s",
    "SELECT avg(off) FROM s",
    "SELECT sum(price - qty) FROM s",
  ])
    assert.deepEqual(await lost(sql), [], sql);
});

test("a last day that would be cut off at midnight is noticed", async () => {
  const cut = (where) => cutShort(run, `SELECT count(*) FROM s x WHERE ${where}`, ["sold_at"]);
  for (const where of ["sold_at BETWEEN '2026-01-01' AND '2026-06-30'", "x.sold_at <= DATE '2026-06-30'", "sold_at <= '2026-06-30 00:00:00'::TIMESTAMP", "'2026-06-30' >= sold_at"]) assert.deepEqual(await cut(where), ["sold_at"], where);
  for (const where of ["sold_at::DATE <= '2026-06-30'", "sold_at < '2026-07-01'", "sold_at >= '2026-01-01'", "sold_at <= '2026-06-30 23:59:59'", "month(sold_at) <= 6", "day <= '2026-06-30'"]) assert.deepEqual(await cut(where), [], where);
});
