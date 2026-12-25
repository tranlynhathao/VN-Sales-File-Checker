// The exercise with gaps to fill in: each gap is a real <select> standing in the line of writing.

import { first } from "./build.js";

const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return e;
};

const measure = document.createElement("canvas").getContext("2d");
/** A gap as wide as what stands in it, for browsers without `field-sizing`. */
export function fit(select) {
  if (CSS.supports("field-sizing", "content")) return;
  const style = getComputedStyle(select);
  measure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  select.style.width = `${Math.ceil(measure.measureText(select.selectedOptions[0]?.textContent ?? "").width) + 30}px`;
}

// The script letters lean past their advance width, where a select cuts them off: a space that cannot be
// trimmed gives the last mark room.
const ROOM = "\u00a0";

/** key: kept across redraws so that the keyboard stays in the same gap. */
function gap(key, label, options, value, changed) {
  const select = el("select", { onchange: () => changed(select.value) }, ...options.map(([v, text]) => el("option", { value: v, textContent: `${text}${ROOM}` })));
  select.setAttribute("aria-label", label);
  select.dataset.key = key;
  select.value = value;
  return select;
}

const shown = (c) => (c.from ? `${c.name} (bảng ${c.from})` : c.name);
const periodValue = (p) => (!p ? "" : p.month ? `m-${p.year}-${p.month}` : p.quarter ? `q-${p.year}-${p.quarter}` : `y-${p.year}`);

/** A comma or a full stop stays on the line of the gap before it, and so does the button that drops a condition. */
function together(pieces) {
  const out = [];
  for (const piece of pieces) {
    const before = out.at(-1), mark = typeof piece === "string" && piece.match(/^[,.:]/)?.[0];
    if (mark && before instanceof Element) {
      out[out.length - 1] = el("span", { className: "keep" }, before, mark);
      out.push(piece.slice(1));
    } else if (piece instanceof Element && piece.matches(".drop-one")) {
      out.pop(); // the space between the value and its button
      out.push(el("span", { className: "keep" }, out.pop(), " ", piece));
    } else out.push(piece);
  }
  return out;
}

/** Draws the sentence for `choice` into `box`. `changed` receives the next choice. */
export function draw(box, menu, choice, changed) {
  const table = menu.find((t) => t.name === choice.table);
  const set = (more) => changed({ ...choice, ...more });
  const own = table.columns.filter((c) => c.kind === "number");
  const numbers = table.all.filter((c) => c.kind === "number");
  const ratios = table.all.filter((c) => c.kind === "ratio");
  const texts = table.all.filter((c) => c.values?.length);
  const dates = Object.keys(table.periods);
  const counting = choice.agg === "rows" || choice.agg === "distinct";
  const out = [];
  const word = (...w) => out.push(...w);

  if (menu.length > 1) word("Trong bảng ", gap("table", "bảng", menu.map((t) => [t.name, t.name]), choice.table, (v) => changed(first(menu, v))), ": ");
  const verbs = [
    ...(own.length ? [["sum", "tổng"], ["avg", "trung bình"], ["max", "số lớn nhất"], ["min", "số nhỏ nhất"]] : []),
    ["rows", "số dòng"],
    ["distinct", "số giá trị khác nhau"],
  ];
  word(
    menu.length > 1 ? (counting ? "đếm " : "tính ") : counting ? "Đếm " : "Tính ",
    gap("agg", "phép tính", verbs, choice.agg, (v) =>
      set({ agg: v, factors: v === "rows" || v === "distinct" ? choice.factors : choice.factors.length ? choice.factors : [own[0].name] }),
    ),
  );
  if (choice.agg === "distinct") word(" của ", gap("what", "cột cần đếm", table.all.map((c) => [c.name, shown(c)]), choice.what, (v) => set({ what: v })));
  if (!counting) {
    // The first factor belongs to the chosen table; a column borrowed from another one may only multiply it.
    word(" của ", gap("f0", "cột số", own.map((c) => [c.name, shown(c)]), choice.factors[0], (v) => set({ factors: [v, ...choice.factors.slice(1)] })));
    for (let i = 1; i <= Math.min(choice.factors.length, 2); i++) {
      if (numbers.length < 2) break;
      word(
        " ",
        gap(`f${i}`, "nhân thêm với cột", [["", "× …"], ...numbers.map((c) => [c.name, `× ${shown(c)}`])], choice.factors[i] ?? "", (v) =>
          set({ factors: v ? [...choice.factors.slice(0, i), v, ...choice.factors.slice(i + 1)] : choice.factors.slice(0, i) }),
        ),
      );
    }
    if (ratios.length)
      word(" ", gap("discount", "giảm giá", [["", "không trừ giảm giá"], ...ratios.map((c) => [c.name, `trừ giảm giá ở ${shown(c)}`])], choice.discount ?? "", (v) => set({ discount: v || null })));
  }

  const many = dates.length > 1;
  const groups = [
    ["none", "không chia nhóm"],
    ...texts.map((c) => [`c:${c.name}`, `theo ${shown(c)}`]),
    ...dates.flatMap((d) => [[`month:${d}`, many ? `theo tháng của ${d}` : "theo tháng"], [`quarter:${d}`, many ? `theo quý của ${d}` : "theo quý"]]),
  ];
  const now = choice.group.by === "none" ? "none" : `${choice.group.by === "column" ? "c" : choice.group.by}:${choice.group.column}`;
  word(
    ", ",
    gap("group", "chia theo", groups, now, (v) => {
      const at = v.indexOf(":"), by = v.slice(0, at);
      set({ group: v === "none" ? { by: "none" } : { by: by === "c" ? "column" : by, column: v.slice(at + 1) } });
    }),
  );

  const filtered = texts.filter((c) => c.values.length);
  choice.filters.forEach((f, i) => {
    const column = filtered.find((c) => c.name === f.column);
    const swap = (next) => set({ filters: choice.filters.map((x, k) => (k === i ? next : x)) });
    const drop = el("button", { type: "button", className: "drop-one", textContent: "bỏ", onclick: () => set({ filters: choice.filters.filter((_, k) => k !== i) }) });
    drop.setAttribute("aria-label", `bỏ điều kiện ${i + 1}`);
    drop.dataset.key = `drop${i}`;
    word(
      i ? " và " : ", chỉ lấy ",
      gap(`w${i}`, `điều kiện ${i + 1}: cột`, filtered.map((c) => [c.name, shown(c)]), f.column, (v) => swap({ column: v, value: filtered.find((c) => c.name === v).values[0] })),
      " là ",
      gap(`v${i}`, `điều kiện ${i + 1}: giá trị`, column.values.map((v) => [v, v]), f.value, (v) => swap({ column: f.column, value: v })),
      " ",
      drop,
    );
  });

  if (dates.length) {
    const column = choice.period?.column ?? (choice.group.by === "month" || choice.group.by === "quarter" ? choice.group.column : dates[0]);
    const months = table.periods[column];
    const years = [...new Set(months.map((m) => m.y))];
    const quarters = [...new Set(months.map((m) => `${m.y}-${Math.ceil(m.m / 3)}`))];
    const options = [
      ["", "cả sổ"],
      ...months.map(({ y, m }) => [`m-${y}-${m}`, `tháng ${m}/${y}`]),
      ...quarters.map((q) => [`q-${q}`, `quý ${q.split("-")[1]}/${q.split("-")[0]}`]),
      ...years.map((y) => [`y-${y}`, `năm ${y}`]),
    ];
    word(
      ", trong ",
      gap("period", "khoảng thời gian", options, periodValue(choice.period), (v) => {
        const [kind, year, part] = v.split("-");
        set({ period: v ? { column, year: +year, ...(kind === "m" && { month: +part }), ...(kind === "q" && { quarter: +part }) } : null });
      }),
    );
    if (many) word(" theo ngày ở ", gap("date", "cột ngày", dates.map((d) => [d, d]), column, (v) => set({ period: null, ...(choice.period && { period: { ...choice.period, column: v } }) })));
  } else word(", trong cả sổ");
  word(".");

  const more = filtered.length && choice.filters.length < 3 && el("button", {
    type: "button", className: "plain", textContent: "+ thêm điều kiện",
    onclick: () => {
      const column = filtered.find((c) => !choice.filters.some((f) => f.column === c.name)) ?? filtered[0];
      set({ filters: [...choice.filters, { column: column.name, value: column.values[0] }] });
    },
  });
  if (more) more.dataset.key = "more";

  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  box.replaceChildren(el("p", { className: "fill" }, ...together(out)), ...(more ? [more] : []));
  box.querySelectorAll("select").forEach(fit);
  if (focused) (box.querySelector(`[data-key="${focused}"]`) ?? box.querySelector(`[data-key="more"]`) ?? box.querySelector("select")).focus();
}
