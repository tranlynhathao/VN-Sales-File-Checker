// The question as a short form: one line per part, every choice a real <select>.

import { first, periodText } from "./build.js";

const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return e;
};

/** key: kept across redraws so that the keyboard stays in the same gap. */
function gap(key, label, options, value, changed) {
  const select = el("select", { onchange: () => changed(select.value) }, ...options.map(([v, text]) => el("option", { value: v, textContent: text })));
  select.setAttribute("aria-label", label);
  select.dataset.key = key;
  select.value = value;
  return select;
}

const shown = (c) => (c.from ? `${c.name} (from ${c.from})` : c.name);
const periodValue = (p) => (!p ? "" : p.month ? `m-${p.year}-${p.month}` : p.quarter ? `q-${p.year}-${p.quarter}` : `y-${p.year}`);

const field = (label, ...controls) => el("div", { className: "field" }, el("span", { textContent: label }), el("span", { className: "controls" }, ...controls));

/** Draws the form for `choice` into `box`. `changed` receives the next choice. */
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

  if (menu.length > 1) out.push(field("Table", gap("table", "table", menu.map((t) => [t.name, t.name]), choice.table, (v) => changed(first(menu, v)))));
  const verbs = [
    ...(own.length ? [["sum", "total"], ["avg", "average"], ["max", "largest"], ["min", "smallest"]] : []),
    ["rows", "number of rows"],
    ["distinct", "number of different values"],
  ];
  const agg = gap("agg", "calculation", verbs, choice.agg, (v) =>
    set({ agg: v, factors: v === "rows" || v === "distinct" ? choice.factors : choice.factors.length ? choice.factors : [own[0].name] }),
  );
  // The first factor belongs to the chosen table; a column borrowed from another one may only multiply it.
  const main =
    choice.agg === "distinct"
      ? gap("what", "column to count", table.all.map((c) => [c.name, shown(c)]), choice.what, (v) => set({ what: v }))
      : !counting && gap("f0", "number column", own.map((c) => [c.name, shown(c)]), choice.factors[0], (v) => set({ factors: [v, ...choice.factors.slice(1)] }));
  out.push(field("Work out", agg, main));

  if (!counting && numbers.length > 1) {
    const times = [];
    for (let i = 1; i <= Math.min(choice.factors.length, 2); i++)
      times.push(
        gap(`f${i}`, "multiply by column", [["", "× nothing"], ...numbers.map((c) => [c.name, `× ${shown(c)}`])], choice.factors[i] ?? "", (v) =>
          set({ factors: v ? [...choice.factors.slice(0, i), v, ...choice.factors.slice(i + 1)] : choice.factors.slice(0, i) }),
        ),
      );
    out.push(field("Times", ...times));
  }
  if (!counting && ratios.length)
    out.push(field("Discount", gap("discount", "discount", [["", "none taken off"], ...ratios.map((c) => [c.name, `${shown(c)} taken off`])], choice.discount ?? "", (v) => set({ discount: v || null }))));

  const many = dates.length > 1;
  const groups = [
    ["none", "one figure"],
    ...texts.map((c) => [`c:${c.name}`, `by ${shown(c)}`]),
    ...dates.flatMap((d) => [[`month:${d}`, many ? `by month of ${d}` : "by month"], [`quarter:${d}`, many ? `by quarter of ${d}` : "by quarter"]]),
  ];
  const now = choice.group.by === "none" ? "none" : `${choice.group.by === "column" ? "c" : choice.group.by}:${choice.group.column}`;
  out.push(
    field("Split", gap("group", "split by", groups, now, (v) => {
      const at = v.indexOf(":"), by = v.slice(0, at);
      set({ group: v === "none" ? { by: "none" } : { by: by === "c" ? "column" : by, column: v.slice(at + 1) } });
    })),
  );

  const filtered = texts.filter((c) => c.values.length);
  choice.filters.forEach((f, i) => {
    const column = filtered.find((c) => c.name === f.column);
    const swap = (next) => set({ filters: choice.filters.map((x, k) => (k === i ? next : x)) });
    const drop = el("button", { type: "button", className: "drop-one", textContent: "remove", onclick: () => set({ filters: choice.filters.filter((_, k) => k !== i) }) });
    drop.setAttribute("aria-label", `remove condition ${i + 1}`);
    drop.dataset.key = `drop${i}`;
    out.push(
      field(
        i ? "and" : "Only where",
        gap(`w${i}`, `condition ${i + 1}: column`, filtered.map((c) => [c.name, shown(c)]), f.column, (v) => swap({ column: v, value: filtered.find((c) => c.name === v).values[0] })),
        el("span", { className: "is", textContent: "is" }),
        gap(`v${i}`, `condition ${i + 1}: value`, column.values.map((v) => [v, v]), f.value, (v) => swap({ column: f.column, value: v })),
        drop,
      ),
    );
  });

  const more = filtered.length && choice.filters.length < 3 && el("button", {
    type: "button", className: "plain", textContent: "+ add a condition",
    onclick: () => {
      const column = filtered.find((c) => !choice.filters.some((f) => f.column === c.name)) ?? filtered[0];
      set({ filters: [...choice.filters, { column: column.name, value: column.values[0] }] });
    },
  });
  if (more) more.dataset.key = "more";
  if (more) out.push(more);

  if (dates.length) {
    const column = choice.period?.column ?? (choice.group.by === "month" || choice.group.by === "quarter" ? choice.group.column : dates[0]);
    const months = table.periods[column];
    const years = [...new Set(months.map((m) => m.y))];
    const quarters = [...new Set(months.map((m) => `${m.y}-${Math.ceil(m.m / 3)}`))];
    const options = [
      ["", "all dates"],
      ...months.map(({ y, m }) => [`m-${y}-${m}`, periodText({ year: y, month: m })]),
      ...quarters.map((q) => [`q-${q}`, periodText({ year: q.split("-")[0], quarter: q.split("-")[1] })]),
      ...years.map((y) => [`y-${y}`, `${y}`]),
    ];
    const when = gap("period", "time period", options, periodValue(choice.period), (v) => {
      const [kind, year, part] = v.split("-");
      set({ period: v ? { column, year: +year, ...(kind === "m" && { month: +part }), ...(kind === "q" && { quarter: +part }) } : null });
    });
    const by = many && gap("date", "date column", dates.map((d) => [d, `by ${d}`]), column, (v) => set({ period: null, ...(choice.period && { period: { ...choice.period, column: v } }) }));
    out.push(field("Period", when, by));
  }

  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  box.replaceChildren(...out);
  if (focused) (box.querySelector(`[data-key="${focused}"]`) ?? box.querySelector(`[data-key="more"]`) ?? box.querySelector("select")).focus();
}
