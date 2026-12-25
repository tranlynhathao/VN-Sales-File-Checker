// Lets the graders ask a model that runs in the browser, through the page's own model code (web/lib/model.js).
//
//   PLAYWRIGHT=FOLDER node eval/browser/bridge.mjs --models FOLDER --file model.gguf [--port 8798]
//   node train/grade.mjs --base http://127.0.0.1:8798/v1 --model NAME --out result.jsonl

import { createReadStream } from "node:fs";
import { mkdtemp, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { parseArgs } from "node:util";

const { values: a } = parseArgs({ options: { models: { type: "string" }, file: { type: "string" }, port: { type: "string", default: "8798" } } });
const { chromium } = createRequire(join(process.env.PLAYWRIGHT, "x.js"))(process.env.PLAYWRIGHT);
const web = join(import.meta.dirname, "../../web"), TYPES = { ".js": "text/javascript", ".wasm": "application/wasm", ".html": "text/html" };
let page, queue = Promise.resolve();

createServer(async (q, r) => {
  // Only the graders on this machine: a web page sends an Origin, and a rebound name sends another Host.
  if (q.headers.host !== `127.0.0.1:${a.port}` && q.headers.host !== `localhost:${a.port}`) return r.writeHead(403).end();
  if (q.method === "POST") {
    // The page itself posts nothing, so every POST with an Origin comes from somewhere else.
    if (q.headers.origin || q.headers["content-type"]?.split(";")[0] !== "application/json") return r.writeHead(403).end();
    let messages, schema;
    try {
      const parts = [];
      for await (const part of q) parts.push(part);
      const body = JSON.parse(Buffer.concat(parts));
      messages = body.messages;
      schema = body.response_format.json_schema.schema;
      if (!Array.isArray(messages)) throw new Error("no messages");
    } catch {
      return r.writeHead(400).end();
    }
    // One question at a time: the engine in the page has one place to work in.
    queue = queue.then(async () => {
      try {
        const content = await page.evaluate(async ({ messages, schema }) => (await import("/lib/model.js")).writer(() => {})(messages, schema), { messages, schema });
        r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content } }] }));
      } catch (error) {
        r.writeHead(500).end(String(error.message));
      }
    });
    return;
  }
  const path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname));
  const headers = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" };
  if (path === "/health") return r.writeHead(page ? 200 : 503).end();
  if (path === "/bridge.html") return r.writeHead(200, { ...headers, "content-type": "text/html" }).end("<!doctype html><title>bridge</title>");
  const file = path.startsWith("/models/") ? join(a.models, path.slice(8)) : join(web, path);
  const size = await stat(file).then((s) => s.isFile() && s.size, () => false);
  if (size === false) return r.writeHead(404).end();
  r.writeHead(200, { ...headers, "content-type": TYPES[extname(file)] ?? "application/octet-stream", "content-length": size });
  if (q.method === "HEAD") return r.end();
  createReadStream(file).pipe(r);
}).listen(Number(a.port), "127.0.0.1");

const browser = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), "profile-")), { channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal"] });
const opened = await browser.newPage();
await opened.goto(`http://127.0.0.1:${a.port}/bridge.html?model=/models/${a.file}`);
const card = await opened.evaluate(async () => {
  const model = await import("/lib/model.js");
  await model.load();
  return model.onCard();
});
if (!card) throw new Error("no WebGPU: this would grade the CPU again");
page = opened;
console.log("ready");
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => browser.close().finally(() => process.exit()));
