import { NOTES, WORKED } from "./data/quan-ca-phe/bai_mau.js";
import { compose, first, notes, profile, title } from "./lib/build.js";
import { load, open, tableName } from "./lib/db.js";
import { describe, schemaText } from "./lib/describe.js";
import { lockDown, name, select } from "./lib/engine.js";
import { fill, show } from "./lib/format.js";
import { draw as drawMaker } from "./lib/maker.js";
import { inspect, repairs, tidyView } from "./lib/tidy.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children.filter((c) => c !== null && c !== undefined));
  return e;
};
const count = (n) => show(n, "so");

const SAMPLE = ["don_hang.csv", "thuc_don.csv", "cua_hang.csv"];
const ALL = { repeated: true, spelling: true, numbers: true };
let book, options, answer, choice, shown, turn = 0;

/** Jobs that rebuild the views run one after another, so a switch never changes a view that is being read. */
let last = Promise.resolve();
const inTurn = (job) => (last = last.catch(() => {}).then(job));

/* ---------- opening files ---------- */

async function openBook(files, sample) {
  const mine = ++turn;
  $("sheet").replaceChildren(el("p", { className: "wait", textContent: "Đang mở sổ và soát từng cột…" }));
  for (const id of ["repairs", "result", "tabs", "chips", "maker", "question"]) $(id).replaceChildren();
  $("schema").textContent = "";
  book?.close();
  book = null;
  last = Promise.resolve(); // a query that was cut off by close() never answers: nothing may wait for it
  const db = await open();
  try {
    const reports = [];
    for (const { file, bytes } of files) {
      const table = await load(db, file, bytes);
      const report = { ...(await inspect(db.run, table)), view: tableName(file) };
      if (!report.rows) throw new Error(`${file} không có dòng dữ liệu nào.`);
      report.repairs = await repairs(db.run, report);
      report.top = await db.run(`SELECT * FROM ${name(table)} LIMIT 600`);
      reports.push(report);
    }
    await lockDown(db.run);
    if (mine !== turn) return db.close();
    book = { ...db, reports, sample };
    options = { ...ALL };
    answer = null;
    await buildViews(options);
    book.tables = await describe(book.run, reports);
    book.menu = await profile(book.run, reports);
  } catch (error) {
    db.close();
    if (mine === turn) $("sheet").replaceChildren(el("p", { className: "trouble", textContent: trouble(files, error) }));
    return;
  }
  $("book-title").textContent = sample ? "Sổ quán cà phê mẫu" : "Sổ của bạn";
  $("sample").hidden = sample;
  $("schema").textContent = schemaText(book.tables);
  drawTabs();
  drawRepairs();
  drawChips();
  choice = first(book.menu);
  if (sample) solve(WORKED[0].ask);
  else pose(choice);
}

const buildViews = async (o, of = book) => {
  for (const r of of.reports) await of.run(tidyView(r, r.view, o));
};

const trouble = (files, error) =>
  /zip|xlsx|workbook/i.test(error?.message) && files.some((f) => /xlsx$/i.test(f.file))
    ? "Tệp Excel này bị hỏng hoặc không đúng định dạng .xlsx. Bạn thử mở bằng Excel rồi lưu lại, hoặc xuất ra CSV."
    : `Không đọc được tệp này. ${reason(error)}`;

const reason = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 220);

/* ---------- the sheet ---------- */

function drawTabs() {
  $("tabs").replaceChildren(
    ...book.reports.map((r, i) =>
      el("button", { type: "button", role: "tab", textContent: r.view, onclick: () => drawSheet(i, Object.keys(ALL)) }),
    ),
  );
  drawSheet(0, Object.keys(ALL));
}

/** A value as typed, with what the eye cannot see made visible. */
function typed(value) {
  if (/\s$/.test(value)) return [value.trimEnd(), el("span", { className: "space", textContent: "␣", title: "dấu cách thừa" })];
  return [value];
}

/** Rows worth looking at: the first of each kind of repair, in the order of the file. */
function pick(report) {
  const fixes = new Map(report.repairs.filter((r) => r.id === "spelling").map((r) => [r.column, new Map(r.groups.flatMap((g) => g.seen.map((s) => [s, g.keep])))]));
  const first = new Map(), chosen = new Map(), known = new Set();
  report.top.forEach((row, i) => {
    const key = JSON.stringify(Object.values(row));
    if (first.has(key) && [...chosen.values()].filter((x) => x === "twice").length < 2) {
      chosen.set(first.get(key), chosen.get(first.get(key)) ?? "row");
      chosen.set(i, "twice");
    } else if (!first.has(key)) first.set(key, i);
    for (const [column, map] of fixes) {
      const kind = `${column}|${row[column]}`;
      if (map.has(row[column]) && !known.has(kind) && known.size < 6) known.add(kind), chosen.set(i, chosen.get(i) ?? "row");
    }
  });
  for (let i = 0; chosen.size < Math.min(10, report.top.length); i++) if (!chosen.has(i)) chosen.set(i, "row");
  return { fixes, rows: [...chosen].sort((a, b) => a[0] - b[0]).slice(0, 12).map(([i, kind]) => ({ row: report.top[i], kind })) };
}

/** fresh: the kinds of repair whose red strokes are to be drawn now, stroke by stroke. */
function drawSheet(i, fresh = []) {
  $("sheet").dataset.draw = fresh.join(" ");
  shown = i;
  [...$("tabs").children].forEach((b, k) => b.setAttribute("aria-selected", k === i));
  const report = book.reports[i];
  const { fixes, rows } = pick(report);
  const columns = report.columns.map((c) => c.column);
  const dotted = new Map(report.repairs.filter((r) => r.id === "numbers").map((r) => [r.column, r.example]));
  const head = el("tr", {}, ...columns.map((c) => {
    const th = el("th", { scope: "col", textContent: c });
    if (dotted.has(c)) {
      th.append(el("small", { textContent: `${dotted.get(c)} là ${show(digits(dotted.get(c)) / 1000)} nghìn` }));
      th.className = options.numbers ? "" : "off";
      th.dataset.fix = "numbers";
    }
    return th;
  }));
  const anyTwice = rows.some((r) => r.kind === "twice");
  if (anyTwice) head.append(el("th", { scope: "col", ariaLabel: "Ghi chú" }));
  let strokes = 0;
  const body = rows.map(({ row, kind }) => {
    const twice = kind === "twice" && options.repeated;
    const tr = el("tr", { className: twice ? "twice" : "" });
    if (kind === "twice") tr.dataset.fix = "repeated";
    if (twice || columns.some((c) => fixes.get(c)?.has(row[c]))) tr.style.setProperty("--i", strokes++);
    for (const c of columns) {
      const value = row[c], keep = fixes.get(c)?.get(value), td = el("td");
      if (value === null || value === undefined) td.textContent = "";
      else if (keep && !twice) {
        td.className = options.spelling ? "" : "off";
        td.dataset.fix = "spelling";
        td.append(el("span", { className: "was" }, ...typed(value)), el("span", { className: "fix", textContent: keep }));
      } else td.append(...(typeof value === "string" ? typed(value) : [show(value)]));
      tr.append(td);
    }
    if (anyTwice) tr.append(el("td", { className: "note", textContent: twice ? "dòng lặp" : "" }));
    return tr;
  });
  $("sheet").replaceChildren(el("table", {}, el("thead", {}, head), el("tbody", {}, ...body)));
}

/* ---------- repairs and what each one does to the answer ---------- */

const digits = (text) => Number(text.replace(/[^0-9-]/g, "")); // "45.000đ" -> 45000

const quoted = (text) => {
  const q = el("q");
  q.append(...typed(text));
  return q;
};

function drawRepairs() {
  const all = book.reports.flatMap((r) => r.repairs.map((x) => ({ ...x, view: r.view, rows: r.rows })));
  const items = [];
  const row = (id, title, ...text) => {
    const box = el("input", { type: "checkbox", id: `fix-${id}`, checked: options[id], onchange: (e) => toggle(id, e.target.checked) });
    box.setAttribute("role", "switch");
    const label = el("label", { htmlFor: `fix-${id}`, textContent: title });
    items.push(el("li", {}, box, label, el("span", { className: "effect", id: `effect-${id}` }), el("p", {}, ...text)));
  };
  const twice = all.filter((x) => x.id === "repeated");
  if (twice.length) {
    const n = twice.reduce((s, x) => s + x.count, 0);
    row("repeated", `Bỏ ${count(n)} dòng lặp`, `Giống hệt một dòng khác ở mọi cột, trong ${twice.map((x) => x.view).join(", ")}. Để nguyên thì tiền và số lượng bị cộng hai lần.`);
  }
  const spelled = all.filter((x) => x.id === "spelling");
  if (spelled.length) {
    const n = spelled.reduce((s, x) => s + x.count, 0), x = spelled[0], g = x.groups[0];
    const hidden = g.seen.find((s) => s.normalize("NFC") === g.keep && s !== g.keep);
    const seen = g.seen.filter((s) => s !== hidden).slice(0, 2);
    row("spelling", `Gộp cách viết ở ${count(n)} ô`,
      `Cột ${spelled.map((s) => s.column).join(", ")}. Ví dụ `, ...seen.flatMap((s, i) => [i ? ", " : "", quoted(s)]),
      hidden ? `${seen.length ? " và " : ""}một bản nhìn giống hệt nhưng khác mã dấu, đều là ` : " là ", quoted(g.keep), ".");
  }
  const dotted = all.filter((x) => x.id === "numbers");
  if (dotted.length) {
    const x = dotted[0], n = digits(x.example);
    row("numbers", "Đọc dấu chấm là hàng nghìn", `Cột ${dotted.map((d) => d.column).join(", ")}. Nhiều phần mềm đọc `, quoted(x.example), ` thành ${show(n / 1000)}, nhỏ hơn 1.000 lần.`);
  }
  $("repairs").replaceChildren(...(items.length ? items : [el("li", {}, el("p", { textContent: "Không thấy chỗ nào cần sửa trong các tệp này." }))]));
}

async function toggle(id, on) {
  options = { ...options, [id]: on };
  drawSheet(shown, on ? [id] : []);
  const here = book;
  await inTurn(async () => {
    if (here !== book) return;
    await buildViews(options);
    if (answer?.kind !== "answer") return;
    try {
      answer.rows = await select(book.run, answer.sql, 1000, book.tables.map((t) => t.name));
      if (answer.built) answer.notes = await notes(book.run, book.menu, answer.built);
      answer.broken = null;
    } catch (error) {
      answer.broken = reason(error);
    }
    drawAnswer();
  });
}

/** What the first figure of the answer would be with one repair left out. */
async function effects() {
  const mine = answer, here = book, lead = Object.keys(mine.formats).find((c) => ["tien", "phan_tram", "so"].includes(mine.formats[c]));
  const full = mine.tidy?.[0]?.[lead];
  for (const id of Object.keys(ALL)) if ($(`effect-${id}`)) $(`effect-${id}`).textContent = "";
  if (!lead || !full) return;
  for (const id of Object.keys(ALL)) {
    if (!$(`effect-${id}`)) continue;
    await buildViews({ ...ALL, [id]: false }, here);
    let text = "thì không tính được";
    try {
      const got = (await select(here.run, mine.sql, 1, here.tables.map((t) => t.name)))[0]?.[lead];
      const ratio = got / full, off = ratio - 1;
      text = Math.abs(off) < 0.0005 ? "đáp số không đổi" : ratio > 0 && ratio < 0.02 ? `đáp số nhỏ đi ${count(Math.round(1 / ratio))} lần` : `đáp số lệch ${off > 0 ? "+" : "−"}${show(Math.abs(off), "phan_tram")}`;
    } catch {}
    if (answer !== mine) break;
    $(`effect-${id}`).textContent = `không sửa: ${text}`;
  }
  if (here === book) await buildViews(options);
}

/* ---------- exercises ---------- */

function drawChips() {
  if (!book.sample) return;
  $("chips").replaceChildren(el("h3", { textContent: "Đề mẫu" }), ...WORKED.map((w) => el("button", { type: "button", textContent: w.ask, onclick: () => solve(w.ask) })));
}

const chosen = (question) => [...$("chips").querySelectorAll("button")].forEach((b) => b.setAttribute("aria-pressed", b.textContent === question));

/** A worked exercise: its query was written beforehand and is run on the sheet as it stands. */
function solve(question) {
  const w = WORKED.find((x) => x.ask === question);
  chosen(question);
  if (w.gaps) drawMaker($("maker"), book.menu, (choice = w.gaps), pose);
  else
    $("maker").replaceChildren(
      el("p", { className: "by", textContent: "Đề này viết sẵn, không ra được bằng cách điền ô." }),
      el("button", { type: "button", className: "plain", textContent: "Ra đề bằng cách điền ô", onclick: () => (pose(choice), $("maker").querySelector("select").focus()) }),
    );
  $("maker").ariaLabel = question;
  return work(question, w.missing ? { missing: w.missing } : { sql: w.sql, sentence: w.sentence, formats: Object.fromEntries((w.formats ?? []).map((f) => [f.column, f.as])) });
}

/** The visitor's own exercise, put together from the gaps. */
function pose(next) {
  choice = next;
  chosen(null);
  drawMaker($("maker"), book.menu, choice, pose);
  $("maker").ariaLabel = title(choice, book.menu.length > 1);
  return work("Đề của bạn", { ...compose(book.menu, choice), built: choice });
}

async function work(question, task) {
  const mine = ++turn;
  $("question").textContent = question;
  answer = null;
  await inTurn(async () => {
    if (mine !== turn) return;
    await buildViews(options);
    const tables = book.tables.map((t) => t.name);
    let got;
    try {
      if (task.missing) got = { kind: "declined", missing: task.missing };
      else {
        const rows = await select(book.run, task.sql, 1000, tables);
        const nothing = !rows.length || Object.values(rows[0]).every((v) => v === null);
        got = { ...task, rows, kind: nothing ? "empty" : "answer", notes: task.built ? await notes(book.run, book.menu, task.built) : [] };
      }
    } catch (error) {
      if (mine === turn) $("result").replaceChildren(el("p", { className: "trouble", textContent: `Không tính được đề này. ${reason(error)}` }));
      return;
    }
    if (mine !== turn) return;
    answer = got;
    drawAnswer();
    if (got.kind !== "answer") {
      for (const id of Object.keys(ALL)) if ($(`effect-${id}`)) $(`effect-${id}`).textContent = "";
      return;
    }
    const on = options;
    await buildViews(ALL);
    if (mine !== turn) return;
    got.tidy = await select(book.run, got.sql, 1, tables);
    if (mine !== turn) return;
    await buildViews(on);
    if (answer !== got) return;
    if (Object.values(on).every(Boolean)) $("result").classList.add("ticked");
    else drawAnswer();
    await effects();
  });
}

function drawAnswer() {
  const out = [el("h3", { textContent: "Đáp số" })];
  let ticked = false;
  if (answer.kind === "declined") {
    out.push(el("p", { className: "sentence", textContent: `Sổ này không trả lời được. Còn thiếu ${answer.missing}.` }));
  } else if (answer.kind === "empty") {
    out.push(el("p", { className: "sentence", textContent: "Không có dòng nào khớp với đề." }));
  } else if (answer.broken) {
    out.push(el("p", { className: "sentence", textContent: "Không tính được khi bỏ chỗ sửa này." }));
  } else {
    const p = el("p", { className: "sentence" });
    let word = 0, wrong = false;
    const piece = (tag, text, className) => {
      const e = el(tag, { className, textContent: text });
      e.style.setProperty("--k", word++);
      return e;
    };
    for (const part of fill(answer.sentence, answer.rows[0] ?? {}, answer.formats)) {
      const tidy = answer.tidy?.[0] && part.column ? show(answer.tidy[0][part.column], answer.formats[part.column]) : part.text;
      const off = tidy !== part.text;
      if (part.column) p.append(piece("b", part.text, off ? "wrong fresh" : "fresh"));
      else
        for (const t of part.text.split(/(\s+)/).filter(Boolean)) {
          const last = p.lastChild;
          if (/^[:.,;!?]/.test(t) && last?.nodeType === 1) {
            // a mark of punctuation must not start a line on its own
            const together = el("span", { className: "keep" });
            last.replaceWith(together);
            together.append(last, piece("span", t, "w fresh"));
          } else p.append(t.trim() ? piece("span", t, "w fresh") : t);
        }
      if (off) p.append(" ", el("span", { className: "fix", textContent: tidy, title: "đáp số khi sổ đã soát đủ" }));
      wrong ||= off;
    }
    out.push(p);
    ticked = !!answer.tidy && !wrong;
    if (answer.rows.length > 1) out.push(drawRows());
    if (answer.rows.length > 30) out.push(el("p", { className: "by", textContent: `Bảng trên là 30 dòng đầu trong ${count(answer.rows.length)} dòng.` }));
    out.push(
      el("h3", { textContent: "Bài giải" }),
      el("pre", { textContent: answer.sql }),
      el("p", { className: "by", textContent: answer.built ? "Trang ghép truy vấn này từ các ô bạn chọn." : "Truy vấn này soạn sẵn cho đề mẫu." }),
      ...answer.notes.map((n) => el("p", { className: "by note", textContent: n })),
    );
  }
  $("result").replaceChildren(...out);
  $("result").classList.toggle("ticked", ticked);
}

function drawRows() {
  const columns = Object.keys(answer.rows[0]);
  const measure = columns.find((c) => ["tien", "phan_tram", "so"].includes(answer.formats[c]) && typeof answer.rows[0][c] === "number");
  const most = measure ? Math.max(...answer.rows.map((r) => Math.abs(r[measure] ?? 0))) : 0;
  const body = answer.rows.slice(0, 30).map((r) => {
    const cells = columns.filter((c) => c !== measure).map((c) => el("td", { textContent: show(r[c], answer.formats[c]) }));
    if (measure) cells.push(el("td", { className: "bar" }, el("i", { style: `width:${most ? (100 * Math.abs(r[measure] ?? 0)) / most : 0}%` })), el("td", { textContent: show(r[measure], answer.formats[measure]) }));
    return el("tr", {}, ...cells);
  });
  return el("table", { className: "bars" }, el("tbody", {}, ...body));
}

/* ---------- controls ---------- */

/** A red mark in the sheet is also its switch: a click takes that kind of repair away, another brings it back. */
$("sheet").onclick = (e) => {
  const box = $(`fix-${e.target.closest("[data-fix]")?.dataset.fix}`);
  if (box) box.click();
};

async function openFiles(list) {
  const files = [...list].filter((f) => /\.(csv|xlsx)$/i.test(f.name));
  if (!files.length) return ($("source").textContent = "Chỉ mở được tệp .csv hoặc .xlsx.");
  if (files.some((f) => f.size > 50e6)) return ($("source").textContent = "Mỗi tệp tối đa 50 MB.");
  $("source").textContent = files.map((f) => f.name).join(", ");
  await openBook(await Promise.all(files.map(async (f) => ({ file: f.name, bytes: await f.arrayBuffer() }))), false);
}

async function openSample() {
  $("source").textContent = "CSV hoặc Excel, thả vào trang cũng được";
  const files = await Promise.all(SAMPLE.map(async (file) => ({ file, bytes: await (await fetch(`data/quan-ca-phe/${file}`)).arrayBuffer() })));
  await openBook(files, true);
}

$("file").onchange = (e) => openFiles(e.target.files).finally(() => (e.target.value = ""));
$("sample").onclick = openSample;
addEventListener("dragover", (e) => (e.preventDefault(), document.body.classList.add("drop")));
addEventListener("dragleave", (e) => e.relatedTarget ?? document.body.classList.remove("drop"));
addEventListener("drop", (e) => (e.preventDefault(), document.body.classList.remove("drop"), openFiles(e.dataTransfer.files)));

// The service worker keeps the page for use without a network.
navigator.serviceWorker?.register("sw.js").catch((error) => console.warn(error));

openSample().catch((error) => $("sheet").replaceChildren(el("p", { className: "trouble", textContent: `Trình duyệt này không mở được sổ. ${reason(error)}` })));
