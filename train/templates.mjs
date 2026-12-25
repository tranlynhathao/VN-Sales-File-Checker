// Lists every wording of the generator with its blanks, each one also filled with the words of two businesses
// that are trained on, so that a model can be asked to say the sentence another way:
//
//   node train/templates.mjs --graded graded-questions.json > templates.json
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { makeBook } from "./book.mjs";
import { plainLetters } from "./filter-rewrites.mjs";
import { helpers, INTENTS, Skip } from "./intents.mjs";
import { bare, fill, slotted, unfill } from "./slots.mjs";
import { WORLDS } from "./worlds.mjs";
import { random } from "../scripts/make_shop.mjs";

const rnd = random(1), worlds = Object.keys(WORLDS).filter((w) => !WORLDS[w].held);
const found = new Map();
for (let n = 0; n < 400; n++) {
  const h = helpers(makeBook(worlds[n % worlds.length], rnd));
  for (const [kind, [, make]] of Object.entries(INTENTS)) {
    // The wordings of the world itself are about things the files lack, and stay as they are.
    if (kind === "lacks") continue;
    for (let i = 0; i < 6; i++) {
      try {
        for (const ask of make(slotted(h).h).ask) {
          const t = bare(ask);
          if (!found.has(t)) found.set(t, new Set());
          found.get(t).add(kind);
        }
      } catch (e) {
        if (!(e instanceof Skip)) throw e;
      }
    }
  }
}
// Values a blank may take in one business. Held businesses (the two watched during training and the two of the
// third set) are not in `worlds`, and the three graded shops are not worlds at all.
const named = (noun, value) => (value.toLowerCase().startsWith(noun.split(" ")[0].toLowerCase()) ? value : `${noun} ${value}`);
const one = (list) => list[Math.floor(rnd() * list.length)];

function draw(template, kinds, world) {
  const w = WORLDS[world], [, I, U] = w.item, group = w.group[1];
  const goods = (kinds.includes("price") ? ["item"] : kinds.includes("both") ? ["group"] : kinds.includes("quantity") ? ["item", "group"] : ["item", "group", "cat"]);
  const kind = one(goods), i = Math.floor(rnd() * w.cats.length);
  const [noun, list] = kind === "item" ? [I, w.goods.map((g) => g[0])] : kind === "group" ? [group, [...new Set(w.goods.map((g) => g[1]))]] : [w.cats[i][1], w.cats[i][2]];
  const first = one(list), second = one(list.filter((x) => x !== first));
  const all = {
    TIEN: w.money ?? "doanh thu", LUOT: w.key[1], MON: I, DONVI: U, KY1: "tháng 5", KY2: "tháng 6", SO: /giờ/.test(template) ? "18" : "3",
    NHOM: one([w.cats[0][1], group, I]), KHACH: w.customer[1], TT: w.status[2][0][1], TT2: w.status[1].toLowerCase(), PHANLOAI: w.cats.at(-1)[1],
    HANG1: named(noun, first), HANG2: named(noun, second),
  };
  return Object.fromEntries([...new Set(template.match(/(?<=\[)[A-Z]+\d?(?=\])/g) ?? [])].map((k) => [k, all[k]]));
}

const { values: a } = parseArgs({ options: { graded: { type: "string" } } });
const graded = new Set(JSON.parse(readFileSync(a.graded, "utf8")).map((q) => plainLetters(bare(q))));
const rows = [];
for (const [template, kinds] of found) {
  const filled = [];
  for (let tries = 0; filled.length < 2 && tries < 500; tries++) {
    const world = one(worlds);
    if (filled.some((f) => f.world === world)) continue;
    const values = draw(template, [...kinds], world), words = Object.values(values);
    const literal = template.replace(/\[[^\]]*\]/g, " ");
    const text = fill(template, values).replace(/^./, (c) => c.toUpperCase());
    // Two blanks with one word, or a word the sentence already holds, could not be turned back into blanks.
    if (words.some((v) => !v) || new Set(words.map((v) => v.toLowerCase())).size !== words.length || words.some((v) => unfill(literal, { X: v }) !== literal)) continue;
    if (graded.has(plainLetters(bare(text))) || unfill(text, values).toLowerCase() !== template.toLowerCase()) continue;
    filled.push({ world, text, values });
  }
  rows.push({ template, kinds: [...kinds], filled });
}
console.error(rows.length, "templates,", rows.filter((r) => r.filled.length === 2).length, "filled from two businesses");
console.log(JSON.stringify(rows, null, 1));
