// Keeps the rewritten templates that still ask the same thing.
//
//   node train/filter-rewrites.mjs rewrites.jsonl [more.jsonl] --graded graded-questions.json [--drop read-and-rejected.json] --out train/rewrites.json

import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { cores } from "./core.mjs";
import { bare, unfill } from "./slots.mjs";

export const plainLetters = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** The graded questions, from a list of them or from the file that train/avoid-graded.mjs writes. */
export async function gradedList(file) {
  const text = await readFile(file, "utf8");
  return file.endsWith(".jsonl") ? text.trim().split("\n").map((l) => JSON.parse(l).messages[1].content) : JSON.parse(text);
}

export const gradedKeys = (list) => ({ plain: list.map((q) => plainLetters(bare(q))), cores: new Set(list.flatMap(cores)) });

/** Words that change what is asked. A rewrite has to hold the same kinds of them as its template. */
const CUES = {
  // Up to two words may stand between: "chi nhiều tiền nhất", "ít [LUOT] nhất".
  high: /(cao|nhiều|lớn|mạnh|chạy|đắt)( (?!nhất)\S+){0,2} nhất|đứng đầu|dẫn đầu/,
  low: /(thấp|ít(?! nhất \[so\])|nhỏ|rẻ|kém|yếu|chậm)( (?!nhất)\S+){0,2} nhất(?! \[so\])/,
  atLeast: /ít nhất \[so\]|trở lên|tối thiểu/,
  percent: /phần trăm|%|t[ỉỷ] lệ|t[ỉỷ] trọng|mấy phần|(chi ph[ií]|gi[aá] \S+) trên gi[aá]/,
  average: /trung bình|bình quân/,
  profit: /lãi|lời/,
  discount: /giảm giá|khuyến mãi|chiết khấu|bớt giá/,
  change: /tăng|giảm(?! giá)|thay đổi|chênh|hơn|kém(?! nhất)|so với|biến động|khác bao nhiêu/,
  // "chưa" closing a question ("... chưa ạ?") asks, it does not say "never".
  never: /chưa(?!\s*(ạ|nhỉ|nè|nào)?\s*(\?|$))|không (từng|ai|có ai)/,
  distinct: /khác nhau/,
  monthly: /từng tháng|theo tháng|hàng tháng|các tháng|mỗi tháng|qua tháng/,
  daily: /mỗi ngày|một ngày|hàng ngày|theo ngày/,
  both: /lẫn|cùng lúc|cả .+ và |vừa .+ vừa|đồng thời/,
  weekend: /cuối tuần|thứ bảy/,
  hour: /giờ/,
  back: /quay lại/,
  ranking: /xếp|liệt kê|top/,
  listed: /danh mục/,
};
const blanks = (s) => (s.match(/\[[^\]]*\]/g) ?? []).sort().join(" ");
// "never bought" already means the catalogue, so the word for it may be left out there.
const cues = (s) => {
  const found = Object.keys(CUES).filter((k) => CUES[k].test(s.toLowerCase()));
  return found.filter((k) => !(k === "listed" && found.includes("never"))).join(" ");
};

/** Spoken Vietnamese: it has a word one says aloud and none that belongs to a written report. */
const SPOKEN = /(?<!\p{L})(vậy|thế|nhỉ|à|ạ|hả|nha|nhé|nhe|đấy|giúp|giùm|xem|coi|mình|em|chị|anh|cô|chú|bác|tui|mấy|sao|nè|ơi|đi)(?!\p{L})|(?<!bao )nhiêu/iu;
const WRITTEN = /con số|giá trị|số lượng|trong khoảng|liên quan|thuộc|đối với|tình trạng|trạng thái|bằng bao nhiêu|đạt bao nhiêu|hiện tại|được ghi nhận|như thế nào/i;
export const spoken = (s) => SPOKEN.test(s) && !WRITTEN.test(s);

/** A template whose answer is a number of things: the rewrite still has to ask how many, not whether. */
const COUNT = /^đếm|^mấy|^số \[|(có|bán được) (bao nhiêu|mấy) \[(luot|khach|donvi|mon)\]|có (mấy|bao nhiêu) \[luot\]|(bao nhiêu|mấy) \[(donvi|khach)\]|^bao nhiêu \[luot\]/;
const yesOrNo = (form) => {
  const t = form.toLowerCase().replace(/[\s?.!,]+$/, "").replace(/(\s+(ạ|nhỉ|nè|vậy|thế|hả|nhé|đó|đây|mà|á))+$/u, "");
  if (/chưa$/.test(t) || (/không$/.test(t) && !/nhiêu/.test(t))) return true;
  return !/nhiêu|mấy|đếm|tổng|(?<!\p{L})số(?!\p{L})|là bao(?!\p{L})|thống kê/u.test(t);
};

export function judge(template, form, kept, graded, said = form) {
  if (blanks(form) !== blanks(template)) return "blanks";
  const words = form.replace(/\[[^\]]*\]/g, "");
  if (/[^\p{Script=Latin}\p{M}\s\d?.,;:!'"()%/-]/u.test(words)) return "not Vietnamese";
  if ((words.match(/\d+/g) ?? []).join() !== (template.replace(/\[[^\]]*\]/g, "").match(/\d+/g) ?? []).join()) return "a number of its own";
  if (COUNT.test(template.toLowerCase()) && yesOrNo(form)) return "yes or no";
  if (cues(form) !== cues(template)) return "meaning words";
  const plain = plainLetters(bare(form));
  if (kept.has(plain)) return "seen";
  // With blanks standing for anything, the accents-off sentence must not be a graded one.
  const like = new RegExp(`^${plain.split(/\[[a-z]+\d?\]/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".{1,40}")}$`);
  if (graded.plain.some((q) => like.test(q))) return "a graded question";
  // And the sentence with its real words must not have the core of one, whatever address or particle it wears.
  if ([...cores(said), ...cores(form)].some((c) => graded.cores.has(c))) return "a graded question";
  return null;
}

if (process.argv[1]?.endsWith("filter-rewrites.mjs")) {
  const { values: a, positionals: files } = parseArgs({ allowPositionals: true, options: { graded: { type: "string" }, drop: { type: "string" }, out: { type: "string" }, dropped: { type: "string" } } });
  const graded = gradedKeys(await gradedList(a.graded));
  const rejected = new Set(a.drop ? JSON.parse(await readFile(a.drop, "utf8")) : []);
  const rows = (await Promise.all(files.map((f) => readFile(f, "utf8")))).flatMap((t) => t.trim().split("\n").map((l) => JSON.parse(l)));
  const kept = new Set(rows.map((r) => plainLetters(bare(r.template)))), out = {}, count = { kept: 0 }, lost = [];
  for (const { template, values, text } of rows) {
    let forms = [];
    try {
      forms = Object.values(JSON.parse(text)).flat();
    } catch {
      count.unreadable = (count.unreadable ?? 0) + 1;
    }
    out[template] ??= [];
    for (const raw of forms) {
      const form = unfill(raw, values).replace(/\s+/g, " ").trim();
      const why = rejected.has(form) ? "rejected on reading" : judge(template, form, kept, graded, raw);
      count[why ?? "kept"] = (count[why ?? "kept"] ?? 0) + 1;
      if (why) {
        lost.push({ why, template, form });
        continue;
      }
      kept.add(plainLetters(bare(form)));
      out[template].push(form);
    }
  }
  await writeFile(a.out, JSON.stringify(out, null, 1) + "\n");
  if (a.dropped) await writeFile(a.dropped, lost.map((x) => JSON.stringify(x)).join("\n") + "\n");
  console.log(rows.length, "requests", JSON.stringify(count));
}
