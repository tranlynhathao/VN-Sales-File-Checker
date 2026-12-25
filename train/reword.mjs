// Puts another wording on a generated question: the template the question came from is found, its blanks are read
// back out of the question, and one of the rewritten forms of that template is filled with them.

import { fill, tidy } from "./slots.mjs";

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const oneOf = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => b.length - a.length).map(escape).join("|");

/** What may stand in each blank for this workbook. */
function patterns(h) {
  const { w } = h, period = "(?:tháng|quý|năm) \\d{1,4}(?:/\\d{4}| năm \\d{4})?";
  return {
    TIEN: oneOf([h.M]),
    LUOT: oneOf([h.K]),
    MON: oneOf([h.I]),
    DONVI: oneOf([h.U]),
    KY: period,
    SO: "\\d+",
    NHOM: oneOf([...h.cats.map((c) => c.noun), h.I, w.group?.[1]]),
    KHACH: oneOf([w.customer?.[1]]),
    TT: oneOf((w.status?.[2] ?? []).map((s) => s[1])),
    TT2: oneOf([h.done?.toLowerCase()]),
    PHANLOAI: oneOf(w.cats.slice(1).map((c) => c[1])),
    HANG: "[^?,]+?",
  };
}

/** rewrites: { template: [other forms] }. Returns (question) => { template, values } | null. */
export function finder(h, rewrites) {
  const slot = patterns(h), known = Object.keys(rewrites).map((template) => {
    const keys = [];
    let literal = 0;
    const source = template.split(/(\[[A-Z]+\d?\])/).map((part) => {
      const key = part.match(/^\[([A-Z]+\d?)\]$/)?.[1];
      if (!key) return ((literal += part.length), escape(part).replace(/ /g, "\\s*"));
      keys.push(key);
      return `(${slot[key] ?? slot[key.replace(/\d$/, "")] ?? "(?!)"})`;
    }).join("");
    return { template, keys, literal, test: new RegExp(`^${source}$`, "iu") };
  }).sort((a, b) => b.literal - a.literal);
  return (question) => {
    // The numbers stay: they are parts of names ("Điều hòa 2 chiều") and of periods, which are read out of the question.
    const text = tidy(question);
    for (const { template, keys, test } of known) {
      const m = text.match(test);
      if (!m) continue;
      const values = {};
      keys.forEach((k, i) => (values[k] = k in values ? [values[k]].flat().concat(m[i + 1]) : m[i + 1]));
      // A first word that was capitalised for its place goes back to lower case; names keep theirs.
      for (const [k, v] of Object.entries(values)) if (m.index === 0 && template.startsWith(`[${k}]`) && !k.startsWith("HANG") && !Array.isArray(v)) values[k] = v.charAt(0).toLowerCase() + v.slice(1);
      return { template, values };
    }
    return null;
  };
}

/** The question in one of its wordings, the old one included, chosen by `one`. */
export function reworded(question, find, rewrites, one) {
  const found = find(question);
  if (!found) return { text: question, matched: false };
  const form = one([null, ...rewrites[found.template]]);
  if (!form) return { text: question, matched: true };
  const end = /\?\s*$/.test(question) && !/[?.]$/.test(form) ? "?" : "";
  return { text: fill(form, found.values) + end, matched: true };
}
