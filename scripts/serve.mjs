// Look at the page on this computer:  node scripts/serve.mjs [PORT]
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const [port = "8124"] = process.argv.slice(2), root = resolve(import.meta.dirname, "../web");
const kinds = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".woff2": "font/woff2", ".csv": "text/csv; charset=utf-8" };
createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
  let file = join(root, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) return response.writeHead(404).end();
  const { size, mtimeMs } = statSync(file), head = { "content-type": kinds[extname(file)] ?? "application/octet-stream", "accept-ranges": "bytes", etag: `"${size}-${Math.round(mtimeMs)}"` };
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? ""), start = range ? +range[1] : 0, end = range?.[2] ? Math.min(+range[2], size - 1) : size - 1;
  response.writeHead(range ? 206 : 200, { ...head, "content-length": end - start + 1, ...(range && { "content-range": `bytes ${start}-${end}/${size}` }) });
  if (request.method === "HEAD") return response.end();
  createReadStream(file, { start, end }).pipe(response);
}).listen(+port, "127.0.0.1", () => console.log(`http://localhost:${port}/`));
