import { WORKED } from "./data/coffee-shop/exercises.js";
import { compose, first, notes, profile, tie, title } from "./lib/build.js";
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
const counted = (n, what) => `${count(n)} ${what}${n === 1 ? "" : "s"}`;

const TITLES = { repeated: "Repeated rows kept", spelling: "Spellings not merged", numbers: "Dots read as decimals" };
const LIMIT = 300;
const SAMPLE = ["orders.csv", "menu.csv", "stores.csv"];
const ALL = { repeated: true, spelling: true, numbers: true };
let book, options, answer, choice, turn = 0;
let view = { tab: 0, problem: null, search: "", rows: [], total: 0 };

/** Jobs that rebuild the views run one after another, so a switch never changes a view that is being read. */
let last = Promise.resolve();
const inTurn = (job) => (last = last.catch(() => {}).then(job));

/* ---------- opening files ---------- */

async function openBook(files, sample) {
  const mine = ++turn;
  $("sheet").replaceChildren(el("p", { className: "wait", textContent: "Opening the book and checking every column…" }));
  for (const id of ["repairs", "result", "tabs", "chips", "maker", "question", "effects", "query", "shown"]) $(id).replaceChildren();
  $("schema").textContent = "";
  $("without").hidden = $("working").hidden = true;
  $("search").value = "";
  view = { tab: 0, problem: null, search: "", rows: [], total: 0 };
  book?.close();
  book = null;
  last = Promise.resolve(); // a query that was cut off by close() never answers: nothing may wait for it
  const db = await open();
  try {
    const reports = [];
    for (const { file, bytes } of files) {
      const table = await load(db, file, bytes);
      const report = { ...(await inspect(db.run, table)), view: tableName(file) };
      if (!report.rows) throw new Error(`${file} has no rows of data.`);
      report.repairs = await repairs(db.run, report);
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
  $("book-title").textContent = sample ? "Sample coffee shop" : "Your book";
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
    ? "This Excel file is damaged or is not a real .xlsx file. Open it in Excel and save it again, or export it as CSV."
    : `This file could not be read. ${reason(error)}`;

const reason = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 220);

/* ---------- the sheet ---------- */

function drawTabs() {
  const tab = (label, i) => el("button", { type: "button", textContent: label, onclick: () => showTable(i, null) });
  $("tabs").replaceChildren(...book.reports.map((r, i) => tab(r.view, i)), tab("Columns", -1));
  showTable(0, null);
}

/** A value as typed, with what the eye cannot see made visible. */
function typed(value) {
  if (/\s$/.test(value)) return [value.trimEnd(), el("span", { className: "space", textContent: "␣", title: "extra space" })];
  return [value];
}

const literal = (v) => `'${String(v).replaceAll("'", "''")}'`;

/** The rows of the file that are wanted: all of them, those one problem touches, or those holding the words searched for. */
async function fetchRows() {
  const report = book.reports[view.tab], here = book, asked = { ...view };
  const columns = report.columns.map((c) => c.column), cols = columns.map(name).join(", ");
  const of = (id) => report.repairs.filter((r) => r.id === id);
  const where = [];
  let order = "__r";
  if (asked.problem === "repeated") where.push("__n > 1"), (order = "__f, __k");
  if (asked.problem === "spelling")
    where.push(`(${of("spelling").map((r) => `${name(r.column)} IN (${r.groups.flatMap((g) => g.seen).map(literal).join(", ")})`).join(" OR ") || "false"})`);
  if (asked.problem === "numbers") where.push(`(${of("numbers").map((r) => `regexp_matches(${name(r.column)}::VARCHAR, '[.,]')`).join(" OR ") || "false"})`);
  if (asked.search) where.push(`contains(lower(concat_ws(' ', ${columns.map((c) => `${name(c)}::VARCHAR`).join(", ")})), lower(${literal(asked.search)}))`);
  const rows = await inTurn(() =>
    here !== book ? [] : here.run(`WITH f AS (SELECT rowid AS __r, *, row_number() OVER (PARTITION BY ${cols} ORDER BY rowid) AS __k,
      count(*) OVER (PARTITION BY ${cols}) AS __n, min(rowid) OVER (PARTITION BY ${cols}) AS __f FROM ${name(report.table)})
      SELECT *, count(*) OVER () AS __total FROM f ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY ${order} LIMIT ${LIMIT}`),
  );
  return { rows, total: rows.length ? Number(rows[0].__total) : 0 };
}

async function showTable(tab, problem) {
  // a problem lives in one table: go there when it is not the one on show
  if (problem && !book.reports[tab]?.repairs.some((r) => r.id === problem)) tab = book.reports.findIndex((r) => r.repairs.some((x) => x.id === problem));
  view = { ...view, tab, problem, rows: view.rows };
  [...$("tabs").children].forEach((b, k) => b.setAttribute("aria-pressed", k === (tab < 0 ? book.reports.length : tab)));
  for (const b of document.querySelectorAll("[data-show]")) b.setAttribute("aria-pressed", b.dataset.show === problem);
  $("columns").hidden = tab >= 0;
  $("sheet").hidden = tab < 0;
  $("search").disabled = tab < 0;
  if (tab < 0) return ($("shown").textContent = `${count(book.tables.length)} ${book.tables.length === 1 ? "table" : "tables"}`);
  const mine = view, here = book;
  const got = await fetchRows();
  if (mine !== view || here !== book) return;
  Object.assign(view, got);
  $("sheet").scrollTop = 0;
  drawSheet();
}

function drawSheet() {
  if (view.tab < 0) return;
  const report = book.reports[view.tab], { rows, total, problem, search } = view;
  const only = problem ? { repeated: "rows that appear more than once", spelling: "rows with another spelling", numbers: "rows with numbers written with dots or commas" }[problem] : "rows";
  $("shown").textContent = `${total > rows.length ? `First ${count(rows.length)} of ${count(total)}` : count(total)} ${total === 1 ? "row" : only}${total === 1 && problem ? " with this problem" : ""}${search ? ` holding “${search}”` : ""}, as written in the file`;
  if (!rows.length) {
    const clear = el("button", { type: "button", textContent: "Show all rows", onclick: () => (($("search").value = view.search = ""), showTable(view.tab, null)) });
    $("sheet").replaceChildren(el("div", { className: "nothing" }, el("p", { textContent: search ? `No rows hold “${search}”.` : "No rows to show." }), clear));
    return;
  }
  const columns = report.columns.map((c) => c.column);
  const fixes = new Map(report.repairs.filter((r) => r.id === "spelling").map((r) => [r.column, new Map(r.groups.flatMap((g) => g.seen.map((s) => [s, g.keep])))]));
  const dotted = new Map(report.repairs.filter((r) => r.id === "numbers").map((r) => [r.column, r.example]));
  const head = el("tr", {}, el("th", { scope: "col", className: "rowno", textContent: "Row" }), ...columns.map((c) => {
    const th = el("th", { scope: "col", textContent: c });
    if (dotted.has(c)) {
      th.append(el("small", { textContent: `${dotted.get(c)} = ${show(digits(dotted.get(c)))}` }));
      th.className = options.numbers ? "" : "off";
      th.dataset.fix = "numbers";
    }
    return th;
  }));
  const anyTwice = rows.some((r) => Number(r.__k) > 1);
  if (anyTwice) head.append(el("th", { scope: "col", ariaLabel: "Notes" }));
  const body = rows.map((row) => {
    const copy = Number(row.__k) > 1, twice = copy && options.repeated;
    const tr = el("tr", { className: twice ? "twice" : "" }, el("td", { className: "rowno", textContent: String(Number(row.__r) + 2) }));
    if (copy) tr.dataset.fix = "repeated";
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
    if (anyTwice) tr.append(el("td", { className: "note", textContent: twice ? "repeat" : "" }));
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
    const rows = el("button", { type: "button", textContent: "Show these rows", onclick: () => showTable(view.tab, view.problem === id ? null : id) });
    rows.dataset.show = id;
    rows.setAttribute("aria-pressed", false);
    items.push(el("li", {}, box, label, el("p", {}, ...text), rows));
    $("effects").append(el("dt", { textContent: TITLES[id] }), el("dd", { id: `effect-${id}` }));
  };
  const twice = all.filter((x) => x.id === "repeated");
  if (twice.length) {
    const n = twice.reduce((s, x) => s + x.count, 0);
    row("repeated", `Remove ${counted(n, "repeated row")}`, `${n === 1 ? "It matches" : "Each one matches"} another row in every column, in ${twice.map((x) => x.view).join(", ")}. Left in, its amounts are added twice.`);
  }
  const spelled = all.filter((x) => x.id === "spelling");
  if (spelled.length) {
    const n = spelled.reduce((s, x) => s + x.count, 0), x = spelled[0], g = x.groups[0];
    const hidden = g.seen.find((s) => s.normalize("NFC") === g.keep && s !== g.keep);
    const seen = g.seen.filter((s) => s !== hidden).slice(0, 2), ways = seen.length + (hidden ? 1 : 0);
    row("spelling", `Merge the spellings in ${counted(n, "cell")}`,
      `${spelled.length === 1 ? "Column" : "Columns"} ${spelled.map((s) => s.column).join(", ")}. For example, `, ...seen.flatMap((s, i) => [!i ? "" : !hidden && i === seen.length - 1 ? " and " : ", ", quoted(s)]),
      hidden ? `${seen.length ? " and " : ""}a copy that looks the same but is stored differently` : "",
      ways === 1 ? " means " : ways === 2 ? " both mean " : " all mean ", quoted(g.keep), ".");
  }
  const dotted = all.filter((x) => x.id === "numbers");
  if (dotted.length) {
    const x = dotted[0], n = digits(x.example);
    const columns = `${dotted.length === 1 ? "Column" : "Columns"} ${dotted.map((d) => d.column).join(", ")}.`;
    if (x.example.includes("."))
      row("numbers", "Read a dot as a thousands mark", `${columns} In Vietnam a dot marks thousands, so `, quoted(x.example), ` means ${show(n)}. Many programs read it as ${show(n / 1000)}, 1,000 times too small.`);
    else row("numbers", "Read money written as text", `${columns} A value such as `, quoted(x.example), ` is read as the number ${show(n)}.`);
  }
  $("repairs").replaceChildren(...(items.length ? items : [el("li", {}, el("p", { textContent: "Nothing to fix in these files." }))]));
}

async function toggle(id, on) {
  options = { ...options, [id]: on };
  drawSheet();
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

function clearEffects() {
  for (const id of Object.keys(ALL)) if ($(`effect-${id}`)) $(`effect-${id}`).textContent = "";
}

/** What the first figure of the answer would be with one repair left out. */
async function effects() {
  const mine = answer, here = book, lead = Object.keys(mine.formats).find((c) => ["tien", "phan_tram", "so"].includes(mine.formats[c]));
  const full = mine.tidy?.[0]?.[lead];
  clearEffects();
  if (!lead || !full) return;
  for (const id of Object.keys(ALL)) {
    if (!$(`effect-${id}`)) continue;
    await buildViews({ ...ALL, [id]: false }, here);
    let text = "no answer can be worked out";
    try {
      const got = (await select(here.run, mine.sql, 1, here.tables.map((t) => t.name)))[0]?.[lead];
      const ratio = got / full, off = ratio - 1;
      text = Math.abs(off) < 0.0005 ? "same answer" : ratio > 0 && ratio < 0.02 ? `${count(Math.round(1 / ratio))} times too small` : `off by ${off > 0 ? "+" : "−"}${show(Math.abs(off), "phan_tram")}`;
    } catch {}
    if (answer !== mine) break;
    $(`effect-${id}`).textContent = `without it: ${text}`;
  }
  if (here === book) await buildViews(options);
}

/* ---------- exercises ---------- */

function drawChips() {
  if (!book.sample) return;
  $("chips").replaceChildren(el("h2", { textContent: "Sample questions" }), ...WORKED.map((w) => el("button", { type: "button", textContent: w.ask, onclick: () => solve(w.ask) })));
}

const chosen = (question) => [...$("chips").querySelectorAll("button")].forEach((b) => b.setAttribute("aria-pressed", b.textContent === question));

/** A worked exercise: its query was written beforehand and is run on the sheet as it stands. */
function solve(question) {
  const w = WORKED.find((x) => x.ask === question);
  chosen(question);
  if (w.gaps) drawMaker($("maker"), book.menu, (choice = w.gaps), pose);
  else
    $("maker").replaceChildren(
      el("p", { className: "by", textContent: "This question was written in advance. The form cannot express it." }),
      el("button", { type: "button", className: "plain", textContent: "Set a question with the form", onclick: () => (pose(choice), $("maker").querySelector("select").focus()) }),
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
  return work("Your question", { ...compose(book.menu, choice), built: choice });
}

async function work(question, task) {
  const mine = ++turn;
  $("question").textContent = question;
  answer = null;
  clearEffects(); // the figures of the question before must not stand beside the next answer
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
      if (mine === turn) $("result").replaceChildren(el("p", { className: "trouble", textContent: `This question could not be worked out. ${reason(error)}` }));
      return;
    }
    if (mine !== turn) return;
    answer = got;
    drawAnswer();
    if (got.kind !== "answer") return;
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
  const out = [el("h3", { className: "state", textContent: "Answer" })];
  let ticked = false;
  const answered = answer.kind === "answer";
  $("without").hidden = !answered || !$("effects").children.length;
  $("working").hidden = !answered;
  if (!answered) $("query").replaceChildren(); // never a query beside an answer it did not give
  if (answer.kind === "declined") {
    out.push(el("p", { className: "sentence", textContent: `This book cannot answer that. It does not have ${answer.missing}.` }));
  } else if (answer.kind === "empty") {
    out.push(el("p", { className: "sentence", textContent: "No rows match this question." }), el("p", { className: "by", textContent: "Remove a condition or choose a wider period." }));
  } else if (answer.broken) {
    out.push(el("p", { className: "sentence", textContent: "There is no answer without this fix." }));
  } else {
    const p = el("p", { className: "sentence" });
    let wrong = false;
    for (const part of fill(answer.sentence, answer.rows[0] ?? {}, answer.formats)) {
      const tidy = answer.tidy?.[0] && part.column ? show(answer.tidy[0][part.column], answer.formats[part.column]) : part.text;
      const off = tidy !== part.text;
      p.append(part.column ? el("b", { textContent: part.text, className: off ? "wrong" : "" }) : part.text);
      if (off) p.append(" ", el("span", { className: "fix", textContent: tidy, title: "the answer with every fix on" }));
      wrong ||= off;
    }
    out.push(p);
    const level = answer.built && answer.rows.length > 1 && tie(answer.rows, answer.built);
    if (level) out.push(el("p", { className: "by", textContent: level }));
    ticked = !!answer.tidy && !wrong;
    if (answer.rows.length > 1) out.push(drawRows());
    if (answer.rows.length > 30) out.push(el("p", { className: "by", textContent: `The table shows the first 30 of ${count(answer.rows.length)} rows.` }));
    out.push(...answer.notes.map((n) => el("p", { className: "by note", textContent: n })));
    $("query").replaceChildren(
      el("pre", { textContent: answer.sql }),
      el("p", { className: "by", textContent: answer.built ? "The page built this query from your choices." : "This query was written in advance for the sample question." }),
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

let typing;
$("search").oninput = (e) => {
  clearTimeout(typing);
  typing = setTimeout(() => book && ((view.search = e.target.value.trim()), showTable(view.tab, view.problem)), 150);
};
$("about-open").onclick = () => $("about").showModal();
$("about-close").onclick = () => $("about").close();
$("about").onclick = (e) => e.target === $("about") && $("about").close();

/** A red mark in the sheet is also its switch: a click takes that kind of repair away, another brings it back. */
$("sheet").onclick = (e) => {
  const box = $(`fix-${e.target.closest("[data-fix]")?.dataset.fix}`);
  if (box) box.click();
};

async function openFiles(list) {
  const files = [...list].filter((f) => /\.(csv|xlsx)$/i.test(f.name));
  if (!files.length) return ($("source").textContent = "Only .csv and .xlsx files can be opened.");
  if (files.some((f) => f.size > 50e6)) return ($("source").textContent = "Each file can be up to 50 MB.");
  $("source").textContent = files.map((f) => f.name).join(", ");
  await openBook(await Promise.all(files.map(async (f) => ({ file: f.name, bytes: await f.arrayBuffer() }))), false);
}

async function openSample() {
  $("source").textContent = "CSV or Excel. You can also drop it on the page.";
  const files = await Promise.all(SAMPLE.map(async (file) => ({ file, bytes: await (await fetch(`data/coffee-shop/${file}`)).arrayBuffer() })));
  await openBook(files, true);
}

$("file").onchange = (e) => openFiles(e.target.files).finally(() => (e.target.value = ""));
$("sample").onclick = openSample;
addEventListener("dragover", (e) => (e.preventDefault(), document.body.classList.add("drop")));
addEventListener("dragleave", (e) => e.relatedTarget ?? document.body.classList.remove("drop"));
addEventListener("drop", (e) => (e.preventDefault(), document.body.classList.remove("drop"), openFiles(e.dataTransfer.files)));

// The service worker keeps the page for use without a network.
navigator.serviceWorker?.register("sw.js").catch((error) => console.warn(error));

openSample().catch((error) => $("sheet").replaceChildren(el("p", { className: "trouble", textContent: `This browser could not open the book. ${reason(error)}` })));
