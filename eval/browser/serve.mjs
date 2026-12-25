// Serves the speed page with the headers that WebAssembly threads need.
//   node eval/browser/serve.mjs FOLDER_OF_WLLAMA FOLDER_OF_GGUF [PORT]
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const [wllama, models, port = "8790"] = process.argv.slice(2), here = import.meta.dirname;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json" };
createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname));
  const file = path.startsWith("/wllama/") ? join(wllama, path.slice(8)) : path.startsWith("/models/") ? join(models, path.slice(8)) : join(here, path === "/" ? "index.html" : path);
  const size = await stat(file).then((s) => s.isFile() && s.size, () => false);
  if (size === false) return r.writeHead(404).end();
  const [, from, to] = q.headers.range?.match(/^bytes=(\d+)-(\d*)$/) ?? [], a = Number(from ?? 0), b = to ? Math.min(Number(to), size - 1) : size - 1;
  r.writeHead(from ? 206 : 200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "content-length": b - a + 1,
    "accept-ranges": "bytes",
    ...(from && { "content-range": `bytes ${a}-${b}/${size}` }),
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-embedder-policy": "require-corp",
  });
  if (q.method === "HEAD") return r.end();
  createReadStream(file, { start: a, end: b }).pipe(r);
}).listen(Number(port), "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
