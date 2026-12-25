// Times a model in headless Chromium with the page's own prompt, and records the peak memory of the browser.
//
//   PLAYWRIGHT=FOLDER node eval/browser/measure.mjs --models FOLDER --file model.gguf --replies graded.jsonl --gpu 1 --out result.json
//
// The questions are every fourth of the first graded set. --replies holds the answers of llama-server on the
// same file (train/grade.mjs), against which the first reply of each question is compared word for word.

import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { instructions, REPLY } from "../ask/agent.js";
import { graded } from "../../train/grade.mjs";

const { values: a } = parseArgs({ options: { models: { type: "string" }, file: { type: "string" }, replies: { type: "string" }, gpu: { type: "string", default: "1" }, out: { type: "string" }, port: { type: "string", default: "8797" } } });
const { chromium } = createRequire(join(process.env.PLAYWRIGHT, "x.js"))(process.env.PLAYWRIGHT);

const asks = [];
let n = 0;
await graded(async ({ q, tables, notes }) => {
  if (n++ % 4 === 0) asks.push({ id: q.id, messages: [{ role: "system", content: instructions(tables, notes) }, { role: "user", content: q.ask }] });
});
await writeFile(join(a.models, "asks30.json"), JSON.stringify({ schema: REPLY, asks }));

const swap = () => execFileSync("sysctl", ["-n", "vm.swapusage"]).toString().trim();
const server = spawn("node", [join(import.meta.dirname, "serve.mjs"), join(import.meta.dirname, "../../node_modules/@wllama/wllama"), a.models, a.port], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((done) => server.stdout.once("data", done));

/** Physical footprint in MB of every process started under this one, the file server aside. */
function memory() {
  const parents = execFileSync("ps", ["-axo", "pid=,ppid="]).toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  const mine = new Set([process.pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, parent] of parents) if (mine.has(parent) && !mine.has(pid) && pid !== server.pid) (mine.add(pid), (grew = true));
  }
  mine.delete(process.pid);
  const unit = { B: 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 };
  return execFileSync("top", ["-l", "1", "-stats", "pid,mem"]).toString().split("\n").reduce((t, line) => {
    const m = line.match(/^\s*(\d+)\*?\s+([\d.]+)([BKMG])/);
    return m && mine.has(Number(m[1])) ? t + Number(m[2]) * unit[m[3]] : t;
  }, 0);
}

const before = swap();
// A profile on disk: a private window may store only about 1 GB, less than the model file.
const profile = await mkdtemp(join(tmpdir(), "profile-"));
const browser = await chromium.launchPersistentContext(profile, { channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal"] });
let peak = 0, result;
const watch = setInterval(() => (peak = Math.max(peak, memory())), 2000);
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${a.port}/?model=${a.file}&gpu=${a.gpu}&ctx=8192&max=600&asks=/models/asks30.json`);
  await page.waitForFunction(() => window.result, null, { timeout: 3 * 3600_000, polling: 2000 });
  result = await page.evaluate(() => window.result);
} finally {
  clearInterval(watch);
  await browser.close();
  server.kill();
}
if (result.error) throw new Error(result.error);

const stored = new Map((await readFile(a.replies, "utf8")).trim().split("\n").map((l) => JSON.parse(l)).map((r) => [r.id, r.replies[0]]));
const later = result.answers.slice(1).map((r) => r.seconds).sort((x, y) => x - y);
const summary = {
  gpu: result.gpu, adapter: result.adapter, load: result.load, first: result.answers[0].seconds,
  median: (later[Math.floor((later.length - 1) / 2)] + later[Math.ceil((later.length - 1) / 2)]) / 2,
  peakMB: Math.round(peak), same: result.answers.filter((r) => r.text === stored.get(r.id)).length, of: result.answers.length,
  swapBefore: before, swapAfter: swap(),
};
await writeFile(a.out, JSON.stringify({ summary, result }, null, 1));
console.log(JSON.stringify(summary, null, 1));
