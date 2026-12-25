// A second way to ask a model, on trial: it fills a fixed form and the page writes the query from it.
// The grammar of the form is built from the open files, so a column or a listed value cannot be invented.

import { name } from "../../web/lib/engine.js";

const AGG = ["sum", "count", "count_distinct", "min", "max", "avg"];
const PARTS = { year: "year", quarter: "quarter", month: "month", weekday: "dayofweek", hour: "hour" };
const literal = (v) => `'${String(v).replaceAll("'", "''")}'`;
const object = (properties) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
const list = (items, maxItems) => ({ type: "array", items, maxItems });

function columnsOf(tables) {
  const all = new Map();
  for (const t of tables) for (const c of t.columns) if (!all.has(c.name)) all.set(c.name, c);
  return [...all.values()];
}

/** The JSON schema of the form for these files; llama.cpp turns it into a grammar. */
export function frameSchema(tables) {
  const columns = columnsOf(tables);
  const names = columns.map((c) => c.name), dates = columns.filter((c) => c.type.startsWith("ngày")).map((c) => c.name), numbers = columns.filter((c) => c.type === "số").map((c) => c.name);
  const some = (values) => ({ enum: values.length ? values : [""] });
  const condition = {
    anyOf: [
      ...columns.filter((c) => c.values).map((c) => object({ column: { const: c.name }, op: { enum: ["=", "!="] }, value: { enum: c.values } })),
      ...(dates.length ? [object({ column: { enum: dates }, part: { enum: Object.keys(PARTS) }, op: { enum: ["=", ">=", "<="] }, number: { type: "integer" } })] : []),
      ...(numbers.length ? [object({ column: { enum: numbers }, op: { enum: ["=", ">=", "<="] }, number: { type: "number" } })] : []),
    ],
  };
  const conditions = list(condition, 4);
  // Only counting lines needs no column: without this split a small model leaves the list empty.
  const rest = { discount: { enum: ["", ...names] }, minus: list(some(names), 2) };
  const amount = {
    anyOf: [
      object({ agg: { enum: AGG.filter((a) => a !== "count") }, times: { ...list(some(names), 3), minItems: 1 }, ...rest }),
      object({ agg: { const: "count" }, times: list(some(names), 0), ...rest }),
    ],
  };
  const none = object({ agg: { const: "none" } });
  return {
    anyOf: [
      object({ plan: { type: "string" }, missing: { type: "string", minLength: 1 } }),
      object({
        plan: { type: "string" },
        table: { enum: tables.map((t) => t.name) },
        value: amount,
        divide_by: { anyOf: [none, amount] },
        where: conditions,
        share_of: conditions,
        compare: { anyOf: [object({ how: { const: "none" } }), object({ how: { enum: ["change", "difference"] }, first: conditions, second: conditions })] },
        group_by: { enum: ["", "month", ...names] },
        then: { anyOf: [object({ take: { const: "none" } }), object({ take: { enum: ["count", "max", "min"] }, per: some(names), at_least: { type: "integer" } })] },
        never_in: { enum: ["", ...tables.map((t) => t.name)] },
        order: { enum: ["", "desc", "asc"] },
        limit: { type: "integer" },
        show: { enum: ["tien", "phan_tram", "so"] },
      }),
    ],
  };
}

/** The query and the sentence that a filled form stands for, in the shape of a normal reply. Throws what the model should hear. */
export function translate(frame, tables) {
  if (typeof frame.missing === "string") return { plan: frame.plan, missing: frame.missing, sql: "", sentence: "", formats: [] };
  const columns = new Map(columnsOf(tables).map((c) => [c.name, c]));
  const base = tables.find((t) => t.name === frame.table);
  if (!base) throw new Error(`Không có bảng ${frame.table}.`);
  const joins = new Map();
  const col = (c) => {
    if (!columns.has(c)) throw new Error(`Không có cột ${c}.`);
    if (!base.columns.some((x) => x.name === c) && ![...joins.values()].some((j) => j.table.columns.some((x) => x.name === c))) {
      const table = tables.find((t) => t.columns.some((x) => x.name === c) && t.columns.some((x) => base.columns.some((b) => b.name === x.name)));
      if (!table) throw new Error(`Cột ${c} không nối được với bảng ${base.name}.`);
      joins.set(table.name, { table, on: table.columns.find((x) => base.columns.some((b) => b.name === x.name)).name });
    }
    return name(c);
  };
  const number = (c) => (columns.get(c)?.empty ? `coalesce(${col(c)}, 0)` : col(c));
  /** Equal tests on one column are alternatives; everything else has to hold together. */
  const all = (conditions = []) => {
    const groups = new Map();
    conditions.forEach((c, i) => {
      const left = c.part ? `${PARTS[c.part]}(${col(c.column)})` : col(c.column);
      const text = `${left} ${c.op === "!=" ? "<>" : c.op} ${"value" in c ? literal(c.value) : Number(c.number)}`;
      const key = c.op === "=" ? left : `${left}#${i}`;
      groups.set(key, [...(groups.get(key) ?? []), text]);
    });
    return [...groups.values()].map((g) => (g.length > 1 ? `(${g.join(" OR ")})` : g[0])).join(" AND ");
  };
  const amount = (v, only) => {
    const filter = only ? ` FILTER (${only})` : "";
    if (v.agg === "count") return `count(*)${filter}`;
    if (!v.times.length) throw new Error("value phải nêu cột cần tính.");
    if (v.agg === "count_distinct") {
      const c = v.times[0];
      return `count(DISTINCT ${col(c)}${columns.get(c).type.startsWith("ngày") ? "::DATE" : ""})${filter}`;
    }
    let row = v.times.map(number).join(" * ");
    if (v.discount) row += ` * (1 - coalesce(${col(v.discount)}, 0))`;
    if (v.minus.length) row += ` - ${v.minus.map(number).join(" * ")}`;
    return `${v.agg}(${row})${filter}`;
  };
  const measure = (only) => (frame.divide_by.agg === "none" ? amount(frame.value, only) : `${amount(frame.value, only)} / ${amount(frame.divide_by, only)}`);
  let value, show = frame.show;
  if (frame.compare.how !== "none") {
    const [a, b] = [all(frame.compare.first), all(frame.compare.second)];
    if (!a || !b) throw new Error("compare cần điều kiện cho cả hai bên.");
    value = frame.compare.how === "change" ? `${measure(a)} / ${measure(b)} - 1` : `${measure(a)} - ${measure(b)}`;
    if (frame.compare.how === "change") show = "phan_tram";
  } else if (frame.share_of.length) {
    value = `${measure(all(frame.share_of))} / ${measure()}`;
    show = "phan_tram";
  } else value = measure();

  const tests = [all(frame.where)];
  if (frame.never_in) {
    const other = tables.find((t) => t.name === frame.never_in), link = other?.columns.find((x) => base.columns.some((b) => b.name === x.name))?.name;
    if (!link) throw new Error(`Bảng ${frame.never_in} không nối được với ${base.name}.`);
    tests.push(`${name(link)} NOT IN (SELECT ${name(link)} FROM ${name(other.name)} WHERE ${name(link)} IS NOT NULL)`);
  }
  let group = "", label = "";
  if (frame.group_by === "month") {
    const date = base.columns.find((c) => c.type.startsWith("ngày"))?.name;
    if (!date) throw new Error(`Bảng ${base.name} không có cột ngày.`);
    [group, label] = [`date_trunc('month', ${col(date)})::DATE AS thang`, "thang"];
  } else if (frame.group_by) [group, label] = [col(frame.group_by), frame.group_by];
  const per = frame.then.take === "none" ? "" : col(frame.then.per);
  const inner = frame.then.take !== "none" && frame.then.at_least > 0 ? ` HAVING count(DISTINCT ${col(frame.value.times[0] ?? frame.then.per)}) >= ${Math.trunc(frame.then.at_least)}` : "";
  // Built last, so that every column named above has had its table joined.
  const from = [name(base.name), ...[...joins.values()].map((j) => `JOIN ${name(j.table.name)} USING (${name(j.on)})`)].join(" ");
  const where = tests.filter(Boolean).length ? ` WHERE ${tests.filter(Boolean).join(" AND ")}` : "";
  let sql;
  if (per) sql = `SELECT ${frame.then.take}(gia_tri) AS gia_tri FROM (SELECT ${value} AS gia_tri FROM ${from}${where} GROUP BY ${per}${inner}) x`;
  else if (group) {
    const by = label === "thang" ? "thang" : name(label);
    const order = label === "thang" && !frame.order ? "thang" : `gia_tri${frame.order === "asc" ? "" : " DESC"}`;
    sql = `SELECT ${group}, ${value} AS gia_tri FROM ${from}${where} GROUP BY ${by} ORDER BY ${order}${frame.limit > 0 ? ` LIMIT ${Math.trunc(frame.limit)}` : ""}`;
  } else sql = `SELECT ${value} AS gia_tri FROM ${from}${where}`;
  const grouped = !per && label;
  return {
    plan: frame.plan,
    missing: "",
    sql,
    sentence: grouped ? `Đứng đầu là {${label}} với {gia_tri}.` : "Kết quả: {gia_tri}.",
    formats: [...(grouped ? [{ column: label, as: label === "thang" ? "ngay" : "chu" }] : []), { column: "gia_tri", as: per && frame.then.take === "count" ? "so" : show }],
  };
}

const HELP = `Bạn trả lời câu hỏi tiếng Việt về các bảng dưới đây bằng cách điền một mẫu JSON. Trang tự viết truy vấn từ mẫu; bạn không thấy các dòng dữ liệu.

Nếu không cột nào chứa dữ liệu cần thiết: {"plan":..., "missing":"dữ liệu còn thiếu"}.
Nếu đủ, điền các mục:
- table: bảng chính (bảng ghi từng lần bán hay từng lượt; hoặc bảng danh mục nếu hỏi về danh mục). Cột của bảng khác được nối tự động.
- value: agg là phép tính; times là các cột nhân với nhau (ví dụ số lượng và đơn giá); discount là cột tỉ lệ giảm giá nếu cần trừ, không thì ""; minus là các cột nhân với nhau rồi trừ đi (ví dụ số lượng và giá vốn). count_distinct đếm giá trị khác nhau của cột đầu trong times.
- divide_by: {"agg":"none"} hoặc đại lượng làm mẫu số, ví dụ trung bình mỗi đơn là chia cho count_distinct mã đơn.
- where: điều kiện lọc. Lọc thời gian dùng cột ngày với part year, quarter, month, weekday (0 là chủ nhật) hay hour. Hai điều kiện "=" trên cùng cột nghĩa là "hoặc".
- share_of: khi hỏi tỉ lệ phần trăm, ghi điều kiện của phần được tính; không thì [].
- compare: {"how":"none"}; hoặc change (first so với second tăng giảm bao nhiêu phần trăm), difference (first trừ second).
- group_by: "" hoặc cột cần chia nhóm, "month" nếu theo từng tháng. order và limit để xếp hạng; limit 0 là lấy hết.
- then: {"take":"none"}; hoặc tính value cho từng per, giữ nhóm có ít nhất at_least giá trị khác nhau của cột đầu trong value.times, rồi đếm (count) hay lấy lớn nhất (max), nhỏ nhất (min).
- never_in: tên bảng nếu hỏi những dòng của bảng chính chưa từng xuất hiện trong bảng đó; không thì "".
- show: tien (đồng), phan_tram hoặc so.

Ví dụ với một sổ khác, có bảng phieu_muon (ngay_muon, ma_sach, so_cuon) và sach (ma_sach, the_loai):
Hỏi: Thể loại nào được mượn nhiều nhất trong quý 1?
{"plan":"Cộng so_cuon theo the_loai trong quý 1, lấy dòng lớn nhất.","table":"phieu_muon","value":{"agg":"sum","times":["so_cuon"],"discount":"","minus":[]},"divide_by":{"agg":"none"},"where":[{"column":"ngay_muon","part":"quarter","op":"=","number":1}],"share_of":[],"compare":{"how":"none"},"group_by":"the_loai","then":{"take":"none"},"never_in":"","order":"desc","limit":1,"show":"so"}
Hỏi: Nhà xuất bản nào có nhiều sách nhất?
{"plan":"Cần cột nhà xuất bản nhưng không bảng nào có.","missing":"nhà xuất bản của từng cuốn sách"}`;

/** The instructions of the form: the same description of the files as the page's prompt. */
export const frameInstructions = (schemaText, notes = []) => {
  const [head, help] = [HELP.slice(0, HELP.indexOf("\n\nNếu")), HELP.slice(HELP.indexOf("\n\nNếu"))];
  return `${head}\n\n${schemaText}\n${notes.length ? `\nCách tính của người dùng:\n${notes.map((n) => `- ${n}`).join("\n")}\n` : ""}${help}`;
};

/**
 * A model for ask() that answers through the form. talk(messages, schema, ...rest) is the underlying model; what it
 * wrote is kept, so that a repair round shows it its own form and not the query made from it.
 */
export function framed(talk, tables, notes, schemaText) {
  const written = new Map();
  return async (messages, _, ...rest) => {
    const asked = [{ role: "system", content: frameInstructions(schemaText(tables), notes) }, ...messages.slice(1).map((m) => (m.role === "assistant" ? { ...m, content: written.get(m.content) ?? m.content } : m))];
    const text = await talk(asked, frameSchema(tables), ...rest);
    let reply;
    try {
      reply = JSON.stringify(translate(JSON.parse(text), tables));
    } catch (error) {
      // An unreadable or impossible form goes back with its reason, through the same door as a failing query.
      reply = JSON.stringify({ plan: "", missing: "", sql: `SELECT error(${literal(String(error.message).slice(0, 200))})`, sentence: "{gia_tri}", formats: [] });
    }
    written.set(reply, text);
    return reply;
  };
}
