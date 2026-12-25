// A small model on the visitor's own computer, run by llama.cpp in WebAssembly (wllama): on the graphics card where the
// browser allows it, on the CPU otherwise.
//
// The page offers no model: the one that was trained did not reach the bar set for it (README.md). A model file is
// loaded only for a trial on the developer's own machine, with ?model= on localhost.

import { Wllama } from "../vendor/wllama.js";

const local = ["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).get("model");
const url = local ? new URL(local, location.href).href : null;
export const available = url !== null;
const vendor = (file) => new URL(`../vendor/${file}`, import.meta.url).href;
const silent = { debug() {}, log() {}, warn() {}, error: (...a) => console.error(...a) };

let engine, ready;
function make() {
  if (engine) return engine;
  engine = new Wllama({ default: vendor("wllama.wasm") }, { logger: silent, suppressNativeLog: true, allowOffline: true });
  engine.setCompat({ wasm: vendor("wllama-compat.wasm") }); // Safari and older browsers
  return engine;
}

export const megabytes = 535; // the 0.8B file of the trials, 4 bits
export const loaded = () => ready === true;
export const onCard = async () => !!(await navigator.gpu?.requestAdapter().catch(() => null));
export const stored = async () => {
  try {
    return (await make().cacheManager.list()).some((e) => e.metadata.originalURL === url && e.size === e.metadata.originalSize);
  } catch {
    return false;
  }
};

/** progress(share) is called while the file comes in; 1 means that it is here and being opened. */
export async function load(progress = () => {}) {
  if (ready === true) return;
  ready ??= make()
    .loadModelFromUrl(url, { n_ctx: 8192, jinja: true, progressCallback: ({ loaded, total }) => progress(total ? loaded / total : 0) })
    .then(() => (ready = true), (error) => {
      ready = engine = undefined;
      throw error;
    });
  await ready;
}

/** The plan as far as it has been written, from a reply that is still being written. */
export function planSoFar(text) {
  const m = text.match(/"plan"\s*:\s*"((?:[^"\\]|\\.)*)/);
  return m ? m[1].replace(/\\n/g, " ").replace(/\\(["\\/])/g, "$1") : "";
}

/** A model for ask(): the settings are those of the evaluation. told(plan) is called while it writes. */
export const writer = (told, signal) => async (messages, schema) => {
  let text = "";
  const parts = await make().createChatCompletion({
    messages,
    temperature: 0,
    seed: 0,
    max_tokens: 600,
    chat_template_kwargs: { enable_thinking: false },
    response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema } },
    stream: true,
    abortSignal: signal,
  });
  for await (const part of parts) {
    text += part.choices?.[0]?.delta?.content ?? "";
    told(planSoFar(text));
  }
  return text;
};
