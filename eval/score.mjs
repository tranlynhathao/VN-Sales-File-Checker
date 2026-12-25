// Is what the visitor reads right? The sentence is scored, not the query.

export const CLOSE = 0.001; // a tenth of a percent

/** Questions whose answer has a direction. Only there "giảm 3%" is -0.03; "đã giảm {tien}" is a discount given. */
const directed = (ask = "") => /tăng hay giảm|thay đổi|chênh|hơn|kém/i.test(ask);

/** What a number in the answer has to look like, when the question says so. */
const unitsOf = ({ units, ask = "" }) =>
  units ?? (/phần trăm|%|t[ỉỷ] lệ/i.test(ask) ? ["phan_tram"] : /doanh thu|tiền|lãi|trị giá|giá trị/i.test(ask) ? ["tien"] : /bao nhiêu \p{L}|mấy/iu.test(ask) ? ["so"] : undefined);

/** Can the number still be read off the page? Not when it is rounded away ("0 đ" for 0.125) or has a wrong unit ("12 đ" for 12 orders). */
function readable(value, as, units) {
  const shown = as === "tien" ? Math.round(value) : as === "phan_tram" ? Math.round(value * 1000) / 1000 : Math.round(value * 100) / 100;
  if (Math.abs(shown - value) > 0.05 * Math.abs(value)) return false;
  return !units || units.includes(as) || (as === "so" && units.includes("tien")) || !units.some((u) => ["tien", "phan_tram", "so"].includes(u));
}

/** The values a sentence states, as a reader would take them: "12,5%" is 0.125, a sale that "giảm 3%" is -0.03, and what cannot be read is NaN. */
export function stated({ sentence, rows, formats }, question = {}) {
  const row = rows[0] ?? {}, { ask } = question;
  return [...sentence.matchAll(/\{([^{}]+)\}(\s*%)?/g)].map((m) => {
    let value = plain(row[m[1]]);
    if (typeof value !== "number") return value;
    let as = ["tien", "phan_tram"].includes(formats[m[1]]) ? formats[m[1]] : "so";
    if (m[2] && as !== "so") return NaN; // "12,5% %" cannot be read
    if (m[2]) [value, as] = [value / 100, "phan_tram"];
    if (!readable(value, as, unitsOf(question))) return NaN;
    const before = sentence.slice(0, m.index).replace(/tăng hay giảm/gi, "");
    return value > 0 && directed(ask) && /(giảm|thấp hơn|ít hơn|kém)(?!\s*giá)[^{},.;]*$/i.test(before) ? -value : value;
  });
}

/** One form for the values of both sides: numbers, text, and dates as "@milliseconds", which have to be equal and not only close. */
export const plain = (v) =>
  typeof v === "bigint" ? Number(v) : v instanceof Date ? `@${+v}` : typeof v?.days === "number" ? `@${v.days * 864e5}` : typeof v?.micros === "bigint" ? `@${Number(v.micros / 1000n)}` : typeof v === "string" ? v.normalize("NFC").trim() : v;

const same = (got, want) => {
  const [a, b] = [plain(got), plain(want)];
  return typeof b === "number" ? typeof a === "number" && Math.abs(a - b) <= CLOSE * Math.abs(b) : a === b;
};

/** "How far apart" asks for a distance, so either sign will do; any other answer has one. */
const hits = (question, v, clean) => {
  const want = question.answer(clean);
  return same(v, want) || (/lệch/i.test(question.ask) && typeof v === "number" && same(Math.abs(v), Math.abs(want)));
};

/**
 * right | wrong | declined | gave_up. For a question the files cannot answer, declining is right.
 * The asked value has to be stated, and nothing false beside it. What may stand beside it is `also(clean)`, for
 * a generated question the whole expected `table`, of which every row must be in the result if it has several.
 */
export function grade(question, reply, clean) {
  if (question.missing) return reply.kind === "declined" ? "right" : reply.kind === "answer" ? "wrong" : "gave_up";
  if (reply.kind === "declined") return "declined";
  if (reply.kind !== "answer") return "gave_up";
  const { table } = question;
  if (table?.length > 1 && !(reply.rows.length === table.length && table.every((want, i) => want.every((w) => Object.values(reply.rows[i]).some((v) => same(v, w)))))) return "wrong";
  if (!hit(question, reply, clean)) return "wrong";
  return beside(question, reply, clean) === "false" ? "wrong" : "right";
}

/** Is the asked value in the sentence, whatever stands beside it? */
export const hit = (question, reply, clean) => stated(reply, question).some((v) => hits(question, v, clean));

/** What stands beside the asked value: nothing, known to be true, "false", or "unchecked" when nobody noted the true one. */
export function beside(question, reply, clean) {
  const known = question.table?.flat() ?? question.also?.(clean);
  const asked = new Set((question.ask ?? "").match(/\d+/g)?.map(Number));
  const rest = stated(reply, question).filter((v) => !hits(question, v, clean) && !asked.has(v) && !(typeof v === "string" && question.ask.toLowerCase().includes(v.toLowerCase())));
  if (!rest.length) return "nothing";
  if (!known) return "unchecked";
  return rest.every((v) => known.some((k) => same(v, k))) ? "true" : "false";
}

const EMPTY = new Set("của từng mỗi các những cột bảng dữ liệu thông tin không có nào về cho trong và hoặc là số ngày tháng năm".split(" "));
/** Does the reason given for declining name the missing thing? Shares a word that carries meaning. */
export function reasoned(question, missing = "") {
  const words = (t) => (t.normalize("NFC").toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => !EMPTY.has(w));
  const want = new Set(words(question.missing));
  return words(missing).some((w) => want.has(w));
}
