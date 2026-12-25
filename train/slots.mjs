// The wordings of the questions with their blanks left open: a period, a thing, a noun of the business.
// An intent run on `slotted(h)` gives sentences with blanks; `fill` puts the values of this sample back.

const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function slotted(h) {
  const values = {};
  const blank = (key, value) => ((values[key] = value), `[${key}]`);
  let periods = 0, things = 0;
  const period = (t) => ({ ...t, text: blank(`KY${++periods}`, t.text) });
  const w = h.w, noun = (pair, key) => [pair[0], blank(key, pair[1]), ...pair.slice(2)];
  // The word for a status is read only for the status that the question is about.
  const states = (pairs = []) => pairs.map(([value, word]) => Object.defineProperty([value], 1, { get: () => blank("TT", word), enumerable: true }));
  const word = (value) => Object.defineProperty(["", ""], 1, { get: () => blank("GT", value), enumerable: true });
  const choices = (list) => list && Object.defineProperties([...list], Object.fromEntries(list.map((x, i) => [i, { get: () => blank("GT", x), enumerable: true }])));
  const out = {
    ...h,
    bad: h.bad && states(h.bad),
    done: h.done && blank("TT2", h.done.toLowerCase()),
    K: blank("LUOT", h.K),
    I: blank("MON", h.I),
    U: blank("DONVI", h.U),
    M: blank("TIEN", h.M),
    w: { ...w, group: w.group && noun(w.group, "NHOM"), customer: w.customer && noun(w.customer, "KHACH"), goods: w.goods?.map((g) => word(g[1])), cats: w.cats.map((c, i) => (i ? [c[0], blank("PHANLOAI", c[1]), choices(c[2])] : c)), status: w.status && [w.status[0], w.status[1], states(w.status[2])] },
    time: () => period(h.time()),
    month: (d) => period(h.month(d)),
    thing: (kind) => {
      const x = h.thing(kind);
      return { ...x, text: blank(`HANG${++things}`, x.text) };
    },
    dimension: () => {
      const d = h.dimension();
      return { ...d, noun: blank("NHOM", d.noun) };
    },
  };
  return { h: out, values };
}

/** A blank that stands twice in a template ("tháng [SO] năm [SO]") takes a list, used in order. */
export function fill(text, values) {
  const used = {};
  return text.replace(/\[([a-z]+\d?)\]/gi, (all, name, at) => {
    const key = name.toUpperCase(), given = values[key];
    const value = Array.isArray(given) ? given[Math.min((used[key] = (used[key] ?? -1) + 1), given.length - 1)] : given;
    return value === undefined ? all : at === 0 ? upper(value) : value;
  });
}

/** One form for comparing templates: spaces and the end mark do not count. */
/** A group or second category named with its value is a "thing", the same blank as in the questions that have an answer. */
export const tidy = (t) => t.replace(/\[(NHOM|PHANLOAI)\] \[GT\]/g, "[HANG1]").replace(/\[tt2\]/g, "[TT2]").replace(/\s+/g, " ").replace(/\s+([?.,])/g, "$1").replace(/[?.\s]+$/, "").trim();
export const bare = (t) => tidy(t.replace(/(?<![A-Z\d])\d+(?![\d\]])/g, "[SO]"));

/** The other way round from `fill`: each real word of a sentence goes back to its blank, the longest word first. */
export function unfill(text, values) {
  let out = text.normalize("NFC");
  for (const [key, value] of Object.entries(values).sort((a, b) => b[1].length - a[1].length))
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}\\[])${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}\\]])`, "giu"), `[${key}]`);
  return out;
}
