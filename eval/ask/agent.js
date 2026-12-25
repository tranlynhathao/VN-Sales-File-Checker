// Turns a question into a number. The model only writes a query and a sentence with gaps; the gaps are
// filled from the result of the query, so a number can never come from the model itself.
//
// model(messages, schema) -> Promise<string>, any chat model that can answer in JSON.

import { offTime, offValue } from "./asked.js";
import { links, schemaText } from "../../web/lib/describe.js";
import { cutShort, select, strayed, swallowed } from "../../web/lib/engine.js";

// The order matters: a model writes the fields in this order, so it plans before it decides.
export const REPLY = {
  type: "object",
  additionalProperties: false,
  required: ["plan", "missing", "sql", "sentence", "formats"],
  properties: {
    plan: { type: "string", description: "Một hoặc hai câu: dùng cột nào của bảng nào, tính thế nào" },
    missing: { type: "string", description: "Dữ liệu còn thiếu trong các bảng. Để trống nếu đủ" },
    sql: { type: "string", description: "Một câu SELECT của DuckDB. Để trống nếu còn thiếu dữ liệu" },
    sentence: { type: "string", description: "Câu trả lời, mỗi số liệu viết là {ten_cot}" },
    formats: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["column", "as"],
        properties: { column: { type: "string" }, as: { enum: ["tien", "phan_tram", "so", "ngay", "chu"] } },
      },
    },
  },
};

// Another business on purpose: an example should show the form, not the answer.
const EXAMPLES = `Ví dụ với một sổ khác, có bảng phieu_muon (ngay_muon, ma_sach, so_cuon) và sach (ma_sach, the_loai):
Hỏi: Thể loại nào được mượn nhiều nhất trong quý 1?
{"plan":"Nối phieu_muon với sach qua ma_sach, lọc quý 1 theo ngay_muon, cộng so_cuon theo the_loai rồi lấy dòng lớn nhất.","missing":"","sql":"SELECT the_loai, sum(so_cuon) AS tong FROM phieu_muon JOIN sach USING (ma_sach) WHERE quarter(ngay_muon) = 1 GROUP BY the_loai ORDER BY tong DESC LIMIT 1","sentence":"Quý 1, thể loại được mượn nhiều nhất là {the_loai} với {tong} cuốn.","formats":[{"column":"the_loai","as":"chu"},{"column":"tong","as":"so"}]}
Hỏi: Nhà xuất bản nào có nhiều sách nhất?
{"plan":"Cần cột nhà xuất bản nhưng không bảng nào có.","missing":"nhà xuất bản của từng cuốn sách","sql":"","sentence":"","formats":[]}`;

export function instructions(tables, notes = []) {
  return `Bạn viết câu truy vấn DuckDB để trả lời câu hỏi tiếng Việt về các bảng dưới đây. Bạn không thấy các dòng dữ liệu.

${schemaText(tables)}
${notes.length ? `\nCách tính của người dùng:\n${notes.map((n) => `- ${n}`).join("\n")}\n` : ""}
Quy tắc:
- Viết plan trước. Phần lớn câu hỏi trả lời được bằng cách lọc, nối, đếm, cộng hoặc chia các cột đã có.
- Chỉ khi không cột nào chứa dữ liệu cần thiết thì ghi dữ liệu đó ở missing và để trống sql. Không thay bằng một câu hỏi khác.
- Cột ngày cho biết cả tháng, quý, năm, thứ và giờ: month(c), quarter(c), year(c), hour(c), dayofweek(c) với 0 là chủ nhật.
- Ô trống làm hỏng phép tính của cả dòng: dùng coalesce(c, 0) khi ô trống nghĩa là không có.
- Mã lặp lại trên nhiều dòng thì đếm bằng count(DISTINCT c), không phải count(*).
- sql là một câu SELECT duy nhất. Đặt tên cột kết quả không dấu, ví dụ doanh_thu.
- Tỉ lệ để ở dạng phân số, ví dụ 0.125, và khai là phan_tram.
- sentence là một câu tiếng Việt trả lời thẳng câu hỏi. Mỗi số liệu viết là tên cột trong ngoặc nhọn, ví dụ "Tháng 3 bán được {so_don} đơn." Không tự viết ra con số nào. Nếu kết quả có nhiều dòng, câu chỉ nói về dòng đầu tiên hoặc giới thiệu bảng.
- formats khai cách hiển thị từng cột kết quả: tien (đồng), phan_tram, so, ngay hoặc chu.

${EXAMPLES}`;
}

export { describe, schemaText } from "../../web/lib/describe.js";

const digits = (text) => text.match(/\d+/g) ?? [];

/** What is wrong with a reply, in words the model can act on; null when nothing is. */
export function faults(reply, question) {
  if (!reply.sql.trim()) return "Thiếu câu truy vấn.";
  if (!/\{[^{}]+\}/.test(reply.sentence)) return "sentence phải chứa ít nhất một cột kết quả trong ngoặc nhọn.";
  const allowed = new Set(digits(question));
  const own = digits(reply.sentence.replace(/\{[^{}]+\}/g, "")).filter((d) => !allowed.has(d));
  if (own.length) return `sentence có số tự viết (${own.join(", ")}). Hãy thay bằng tên cột trong ngoặc nhọn.`;
  return null;
}

function parse(text) {
  try {
    const r = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    if (typeof r.sql !== "string") return null;
    const reply = { plan: "", missing: "", sentence: "", formats: [], ...r };
    if (/^\W*(không|không có|không thiếu( gì)?|đủ|none|null|n\/a)?\W*$/iu.test(reply.missing.normalize("NFC"))) reply.missing = "";
    return reply;
  } catch {
    return null;
  }
}

/** Mistakes that run without an error and give a wrong number: told to the model in its own terms, or null. */
async function silent(run, { sql, formats }, { gappy, timed }) {
  const lost = await swallowed(run, sql, gappy);
  if (lost.length)
    return `Cột ${lost.join(", ")} có ô trống, nên phép cộng trừ ra rỗng và cả dòng bị bỏ khỏi kết quả. Viết coalesce(${lost[0]}, 0) nếu ô trống nghĩa là không có, hoặc lọc ${lost[0]} IS NOT NULL nếu muốn bỏ các dòng đó.`;
  const [cut] = await cutShort(run, sql, timed);
  if (cut) return `Cột ${cut} có cả giờ, nên so với một ngày cuối kỳ thì mất trọn ngày đó. Dùng ${cut}::DATE khi so với ngày, hoặc dùng month, quarter, year.`;
  if (formats.some((f) => f.as === "phan_tram") && /\*\s*100(\.0*)?(?![\d.])|(?<![\d.])100(\.0*)?\s*\*/.test(sql.replace(/'[^']*'/g, "''")))
    return "Cột khai là phan_tram phải để dạng phân số, ví dụ 0.125 cho 12,5%. Bỏ phép nhân 100.";
  return null;
}

/** A filter on a value that its column does not hold: where the value is, and how to get there. Null when all are in place. */
async function misplaced(run, sql, tables) {
  const [stray] = await strayed(run, sql, tables);
  if (!stray) return null;
  const { column, value, values, at: [there] } = stray;
  if (!there) return `Cột ${column} không có giá trị '${value}', chỉ có: ${values.join("; ")}. Chọn đúng giá trị trong bảng.`;
  const home = tables.find((t) => t.columns.some((c) => c.name === column && c.values)), other = tables.find((t) => t.name === there.table);
  const [link] = home === other ? [] : links([home, other]);
  return `Cột ${column} không có giá trị '${value}'. Giá trị đó nằm ở cột ${there.column} của bảng ${there.table}${link ? ` (${link})` : ""}. Lọc theo cột ${there.column}.`;
}

/** "{x}%" with x already shown as a percentage would read "12,5%%". */
const oneSign = ({ sentence, formats }) =>
  formats.filter((f) => f.as === "phan_tram").reduce((s, f) => s.replace(new RegExp(`(\\{${f.column.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\})\\s*(%|phần trăm)(?!\\p{L})`, "giu"), "$1"), sentence);

/**
 * Ask, check, let the model repair, answer. `tries` = 1 is the one-shot system of the evaluation.
 * Resolves to { kind: "answer" | "declined" | "unsure" | "empty" | "failed", ... } with every step kept.
 */
export async function ask({ question, tables, notes, run, model, tries = 3, limit = 200 }) {
  const known = tables.map((t) => t.name);
  const named = (test) => [...new Set(tables.flatMap((t) => t.columns.filter(test).map((c) => c.name)))];
  const traps = { gappy: named((c) => c.empty && /^(số|tỉ lệ)/.test(c.type)), timed: named((c) => c.type === "ngày giờ") };
  const messages = [
    { role: "system", content: instructions(tables, notes) },
    { role: "user", content: question },
  ];
  const steps = [];
  let emptyBefore = false, tornBefore = false, strayBefore = false;
  let doubt = null; // the query of the last try still does not keep to the question
  for (let i = 0; i < tries; i++) {
    const text = await model(messages, REPLY);
    const reply = parse(text);
    let problem = reply ? null : "Câu trả lời không phải JSON đúng mẫu.";
    doubt = null;
    if (reply?.missing && (!reply.sql.trim() || tornBefore)) {
      steps.push({ sql: "", problem: null });
      return { kind: "declined", missing: reply.missing, steps };
    }
    let rows;
    if (reply?.missing) {
      tornBefore = true; // it says something is missing and still writes a query: ask once, then believe the doubt
      problem = `Bạn ghi còn thiếu "${reply.missing}" nhưng vẫn viết truy vấn. Nếu thật sự thiếu, để trống sql. Nếu các cột đã đủ, để trống missing.`;
    } else if (reply) {
      problem = faults(reply, question);
      if (!problem) {
        try {
          rows = await select(run, reply.sql, limit, known);
          const gaps = [...reply.sentence.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]);
          const blank = !rows.length || Object.values(rows[0]).every((v) => v === null);
          const unknown = rows.length ? gaps.filter((g) => !(g in rows[0])) : [];
          if (unknown.length) problem = `Kết quả không có cột ${unknown.join(", ")}. Các cột: ${Object.keys(rows[0]).join(", ")}. Dùng AS để đặt tên cột đúng như trong ngoặc nhọn.`;
          else if ((problem = await silent(run, reply, traps))) {
            // told below
          } else if (!strayBefore && (problem = await misplaced(run, reply.sql, tables))) {
            strayBefore = emptyBefore = true; // told once: the visitor may really ask about something the shop does not sell
          } else if ((problem = (await offTime(run, reply.sql, question, tables)) ?? (await offValue(run, reply.sql, question, tables)))) {
            doubt = problem;
          } else if (blank && !emptyBefore) {
            emptyBefore = true;
            problem = "Truy vấn chạy được nhưng kết quả rỗng. Kiểm tra lại điều kiện lọc và giá trị viết trong bảng.";
          } else if (blank) return { kind: "empty", sql: reply.sql, steps: [...steps, { sql: reply.sql, problem: null }] };
        } catch (error) {
          problem = `Truy vấn bị lỗi: ${String(error.message ?? error).slice(0, 600)}`;
        }
      }
    }
    steps.push({ sql: reply?.sql ?? "", problem });
    if (!problem)
      return {
        kind: "answer",
        sql: reply.sql,
        rows,
        sentence: oneSign(reply),
        formats: Object.fromEntries(reply.formats.map((f) => [f.column, f.as])),
        steps,
      };
    messages.push({ role: "assistant", content: text }, { role: "user", content: `${problem}\nViết lại toàn bộ câu trả lời.` });
  }
  return doubt ? { kind: "unsure", why: doubt, steps } : { kind: "failed", steps };
}
