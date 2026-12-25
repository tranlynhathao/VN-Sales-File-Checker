// Puts everything the page needs into web/vendor, so that a visit contacts no other server.
//
//   node scripts/vendor.mjs

import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const at = (path) => new URL(path, import.meta.url);
const out = at("../web/vendor/");
const dist = at("../node_modules/@duckdb/duckdb-wasm/dist/");
const fonts = at("../node_modules/@fontsource/");

// DuckDB refuses an extension of another version or with a broken signature; the digests also stop a changed file here.
const DUCKDB = "v1.5.4";
const EXTENSIONS = JSON.parse(await readFile(at("extensions.json"), "utf8"));

await mkdir(new URL(`ext/${DUCKDB}/wasm_eh/`, out), { recursive: true });
await mkdir(new URL("fonts/", out), { recursive: true });
await build({
  stdin: { contents: 'export * from "@duckdb/duckdb-wasm";', resolveDir: at("..").pathname },
  bundle: true,
  format: "esm",
  minify: true,
  outfile: new URL("duckdb.js", out).pathname,
});
for (const f of ["duckdb-eh.wasm", "duckdb-browser-eh.worker.js"]) await copyFile(new URL(f, dist), new URL(f, out));
for (const [name, sha256] of Object.entries(EXTENSIONS)) {
  const file = new URL(`ext/${DUCKDB}/wasm_eh/${name}.duckdb_extension.wasm`, out);
  let bytes = await readFile(file).catch(() => null);
  if (!bytes) {
    const reply = await fetch(`https://extensions.duckdb.org/${DUCKDB}/wasm_eh/${name}.duckdb_extension.wasm`);
    if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
    bytes = Buffer.from(await reply.arrayBuffer());
  }
  const got = createHash("sha256").update(bytes).digest("hex");
  if (sha256 && got !== sha256) throw new Error(`${name}: the file has changed, sha256 ${got}`);
  await writeFile(file, bytes);
  console.log(name, bytes.length, got);
}
const licences = [["@fontsource/andika/LICENSE", "Andika (OFL-1.1)"]];
const texts = await Promise.all(licences.map(async ([file, name]) => `${name}\n\n${await readFile(at(`../node_modules/${file}`), "utf8")}`));
await writeFile(new URL("LICENCES.txt", out), ["DuckDB-Wasm and the DuckDB extensions json and excel (MIT): https://github.com/duckdb/duckdb-wasm/blob/main/LICENSE", ...texts].join(`\n\n${"-".repeat(72)}\n\n`));
for (const [family, weights] of [["andika", [400, 700]]])
  for (const w of weights)
    for (const set of ["latin", "vietnamese"])
      await copyFile(new URL(`${family}/files/${family}-${set}-${w}-normal.woff2`, fonts), new URL(`fonts/${family}-${set}-${w}.woff2`, out));
