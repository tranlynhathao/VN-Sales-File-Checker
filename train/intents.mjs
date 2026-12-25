// Kinds of questions. Each gives several wordings, a query, and `want`: the same answer computed from the
// clean records in JavaScript. A sample is kept only if the query and `want` agree.

const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const q = (v) => `'${String(v).replaceAll("'", "''")}'`;
class Skip extends Error {}
const need = (x) => {
  if (!x) throw new Skip();
};

/** Totals by key, largest first. Two equal totals next to each other make the question unfair. */
function ranked(list, key, value, by = -1) {
  const t = new Map();
  for (const x of list) t.set(key(x), (t.get(key(x)) ?? 0) + value(x));
  const out = [...t].sort((a, b) => by * (a[1] - b[1]));
  need(out.length > 1 && out.every((x, i) => !i || Math.abs(x[1] - out[i - 1][1]) > 1e-6 * Math.abs(x[1])));
  return out;
}
const orders = (list) => new Set(list.map((l) => l.key)).size;

export function helpers(b) {
  const { c, w, has, one, maybe, rnd } = b;
  const K = w.key[1], [, I, U] = w.item, M = b.moneyNoun;
  const rev = (l) => (l.qty * l.price * (100 - l.off)) / 100;
  const REV = `${c.qty} * ${c.price}${has.off ? ` * (1 - coalesce(${c.off}, 0))` : ""}`;
  const named = (noun, value) => (value.toLowerCase().startsWith(noun.split(" ")[0].toLowerCase()) ? value : `${noun} ${value}`);

  const spans = b.start.getUTCFullYear() !== new Date(+b.end - 1).getUTCFullYear();
  const monthsIn = Array.from({ length: b.months }, (_, i) => new Date(Date.UTC(b.start.getUTCFullYear(), b.start.getUTCMonth() + i, 1)));
  const inMonth = (d) => (l) => l.at.getUTCFullYear() === d.getUTCFullYear() && l.at.getUTCMonth() === d.getUTCMonth();
  function month(d) {
    const m = d.getUTCMonth() + 1, y = d.getUTCFullYear(), twice = b.months > 12;
    const year = twice || maybe(0.45);
    return { text: year ? one([`tháng ${m} năm ${y}`, `tháng ${m}/${y}`]) : `tháng ${m}`, sql: [...(year ? [`year(${c.at}) = ${y}`] : []), `month(${c.at}) = ${m}`], js: inMonth(d), plan: `tháng ${m}${year ? ` năm ${y}` : ""} theo ${c.at}` };
  }
  function time() {
    const kind = rnd();
    if (kind < 0.65 || b.months < 6) return month(one(monthsIn));
    if (kind < 0.85 || !spans) {
      const whole = monthsIn.filter((d) => d.getUTCMonth() % 3 === 0 && +new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1)) <= +b.end);
      need(whole.length);
      const d = one(whole), k = d.getUTCMonth() / 3 + 1, y = d.getUTCFullYear(), year = spans || maybe(0.4);
      return { text: `quý ${k}${year ? ` năm ${y}` : ""}`, sql: [...(year ? [`year(${c.at}) = ${y}`] : []), `quarter(${c.at}) = ${k}`], js: (l) => l.at.getUTCFullYear() === y && Math.floor(l.at.getUTCMonth() / 3) === k - 1, plan: `quý ${k}${year ? ` năm ${y}` : ""} theo ${c.at}` };
    }
    const y = one([b.start, new Date(+b.end - 1)]).getUTCFullYear();
    return { text: `năm ${y}`, sql: [`year(${c.at}) = ${y}`], js: (l) => l.at.getUTCFullYear() === y, plan: `năm ${y} theo ${c.at}` };
  }
  function thing(kind = one(["cat", "cat", "item", ...(has.list ? ["group", "group"] : [])])) {
    if (kind === "cat") {
      const i = Math.floor(rnd() * b.cats.length), x = b.cats[i], v = one(x.values);
      return { kind, i, noun: x.noun, value: v, text: named(x.noun, v), sql: [`${x.col} = ${q(v)}`], js: (l) => l.cats[i] === v, plan: `${x.col} là ${v}` };
    }
    if (kind === "item") {
      const v = one([...new Set(b.lines.map((l) => l.item.name))]);
      return { kind, noun: I, value: v, text: named(I, v), sql: [`${c.item} = ${q(v)}`], js: (l) => l.item.name === v, plan: `${c.item} là ${v}` };
    }
    need(has.list);
    const v = one([...new Set(b.goods.map((g) => g.group))]);
    return { kind, noun: w.group[1], value: v, text: named(w.group[1], v), sql: [`${c.group} = ${q(v)}`], js: (l) => l.item.group === v, plan: `${c.group} là ${v}`, join: true };
  }
  const nothing = { text: "", sql: [], js: () => true, plan: "" };
  const from = (join) => (join ? `${c.sales} JOIN ${c.list} USING (${c.item})` : c.sales);
  const where = (...parts) => {
    const all = parts.flat().filter(Boolean);
    return all.length ? ` WHERE ${all.join(" AND ")}` : "";
  };
  const plans = (join, ...parts) => {
    const all = parts.filter(Boolean);
    return [join ? `Nối ${c.sales} với ${c.list} qua ${c.item}` : "", all.length ? `${join ? "lọc" : "Lọc"} ${all.join(", ")}` : ""].filter(Boolean).join(", ");
  };
  const then = (head, tail) => `${head ? `${head}, ${tail}` : cap(tail)}.`;
  const soldPlan = b.soldSql ? (b.except ? `bỏ ${c.status} ${b.except}` : `${c.status} là ${b.done}`) : "";
  /** The dimension to rank or group by. */
  function dimension() {
    const kinds = [...b.cats.map((x, i) => ({ noun: x.noun, col: x.col, js: (l) => l.cats[i] })), { noun: I, col: c.item, js: (l) => l.item.name }];
    if (has.list) kinds.push({ noun: w.group[1], col: c.group, js: (l) => l.item.group, join: true });
    return one(kinds);
  }
  return { ...b, K, I, U, M, rev, REV, month, monthsIn, time, thing, nothing, from, where, plans, then, soldPlan, dimension, spans };
}

const F = (column, as) => ({ column, as });

export const INTENTS = {
  total: [4, (h) => {
    const t = h.maybe(0.6) ? h.time() : h.nothing, x = h.maybe(0.55) || t === h.nothing ? h.thing() : h.nothing, a = h.one(["doanh_thu", "tong_tien", "tong"]);
    const where = [x.text && `của ${x.text}`, t.text].filter(Boolean).join(" ");
    return {
      ask: [`${cap(h.M)} ${where} là bao nhiêu?`, `${cap([t.text, x.text].filter(Boolean).join(", "))} thu được bao nhiêu ${h.M}?`, `Tính ${h.M} ${where} giúp tôi`, `Tổng ${h.M} ${where}?`],
      plan: h.then(h.plans(x.join, x.plan, t.plan, h.soldPlan), `cộng ${h.REV}`),
      sql: `SELECT sum(${h.REV}) AS ${a} FROM ${h.from(x.join)}${h.where(h.soldSql, x.sql, t.sql)}`,
      say: [`${cap(h.M)} ${where} là {${a}}.`], formats: [F(a, "tien")],
      want: [[sum(h.lines.filter((l) => h.sold(l) && x.js(l) && t.js(l)), h.rev)]],
    };
  }],
  whole: [1, (h) => ({
    ask: [`Tổng ${h.M} của cả sổ là bao nhiêu?`, `Từ đầu đến cuối sổ được bao nhiêu ${h.M}?`, `Tất cả ${h.M} cộng lại là bao nhiêu?`],
    plan: h.then(h.plans(false, h.soldPlan), `cộng ${h.REV}`), sql: `SELECT sum(${h.REV}) AS tong FROM ${h.c.sales}${h.where(h.soldSql)}`,
    say: [`Tổng ${h.M} của cả sổ là {tong}.`], formats: [F("tong", "tien")], want: [[sum(h.lines.filter(h.sold), h.rev)]],
  })],
  orders: [3, (h) => {
    const t = h.maybe(0.6) ? h.time() : h.nothing, x = h.maybe(0.6) || t === h.nothing ? h.thing() : h.nothing, done = h.has.status && h.maybe(0.5);
    const what = `${h.K}${done ? ` ${h.done.toLowerCase()}` : ""}`, where = [x.text && `${x.kind === "cat" ? "của" : "có"} ${x.text}`, t.text].filter(Boolean).join(" ");
    return {
      ask: [`Có bao nhiêu ${what} ${where}?`, `${cap([t.text, x.text].filter(Boolean).join(", "))} có mấy ${what}?`, `Đếm số ${what} ${where}`],
      plan: h.then(h.plans(x.join, x.plan, t.plan, done && `${h.c.status} là ${h.done}`), `đếm ${h.c.key} khác nhau vì một ${h.K} có thể gồm nhiều dòng`),
      sql: `SELECT count(DISTINCT ${h.c.key}) AS so_luot FROM ${h.from(x.join)}${h.where(done && `${h.c.status} = '${h.done}'`, x.sql, t.sql)}`,
      say: [`Có {so_luot} ${what} ${where}.`], formats: [F("so_luot", "so")],
      want: [[orders(h.lines.filter((l) => (!done || l.status === h.done) && x.js(l) && t.js(l)))]],
    };
  }],
  quantity: [2, (h) => {
    const x = h.thing(h.one(["item", ...(h.has.list ? ["group"] : [])])), t = h.maybe(0.5) ? h.time() : h.nothing;
    return {
      ask: [`Bán được bao nhiêu ${h.U} ${x.text} ${t.text}?`, `${cap(x.text)} ${t.text} bán được bao nhiêu ${h.U}?`, `Số ${h.U} ${x.text} đã bán ${t.text}?`],
      plan: h.then(h.plans(x.join, x.plan, t.plan, h.soldPlan), `cộng ${h.c.qty}`), sql: `SELECT sum(${h.c.qty}) AS so_ban FROM ${h.from(x.join)}${h.where(h.soldSql, x.sql, t.sql)}`,
      say: [`${cap(x.text)} ${t.text} bán được {so_ban} ${h.U}.`], formats: [F("so_ban", "so")], want: [[sum(h.lines.filter((l) => h.sold(l) && x.js(l) && t.js(l)), (l) => l.qty)]],
    };
  }],
  best: [5, (h) => {
    const d = h.dimension(), t = h.maybe(0.5) ? h.time() : h.nothing, low = h.maybe(0.25), kind = h.one(["rev", "rev", "qty", "orders"]);
    const by = { rev: [`sum(${h.REV})`, h.rev, h.M, "tien"], qty: [`sum(${h.c.qty})`, (l) => l.qty, `số ${h.U}`, "so"], orders: [`count(DISTINCT ${h.c.key})`, null, `số ${h.K}`, "so"] }[kind];
    const list = h.lines.filter((l) => h.sold(l) && t.js(l));
    const each = kind === "orders" ? [...new Map(list.map((l) => [`${l.key}|${d.js(l)}`, l])).values()] : list;
    const r = ranked(each, d.js, by[1] ?? (() => 1), low ? 1 : -1), most = low ? "thấp nhất" : "cao nhất", more = low ? "ít nhất" : "nhiều nhất", show = h.maybe(0.6);
    return {
      ask: [`${cap(d.noun)} nào có ${by[2]} ${most} ${t.text}?`, `${cap(t.text ? `${t.text}, ${d.noun}` : d.noun)} nào ${kind === "rev" ? `mang về ${h.M}` : `có ${by[2]}`} ${more}?`, `${cap(d.noun)} có ${by[2]} ${more} ${t.text} là gì?`],
      plan: h.then(h.plans(d.join, t.plan, h.soldPlan), `tính ${by[2]} theo ${d.col} rồi lấy dòng ${low ? "nhỏ" : "lớn"} nhất`),
      sql: `SELECT ${d.col}, ${by[0]} AS gia_tri FROM ${h.from(d.join)}${h.where(h.soldSql, t.sql)} GROUP BY ${d.col} ORDER BY gia_tri${low ? "" : " DESC"} LIMIT 1`,
      say: [`${cap(d.noun)} có ${by[2]} ${most} ${t.text} là {${d.col}}${show ? ", với {gia_tri}" : ""}.`], formats: [F(d.col, "chu"), F("gia_tri", by[3])], want: [r[0]],
    };
  }],
  basket: [2, (h) => {
    const x = h.maybe(0.4) ? h.thing("cat") : h.nothing, t = h.maybe(0.4) ? h.time() : h.nothing, list = h.lines.filter((l) => h.sold(l) && x.js(l) && t.js(l)), where = [x.text && `của ${x.text}`, t.text].filter(Boolean).join(" ");
    return {
      ask: [`Trung bình mỗi ${h.K} ${where} được bao nhiêu tiền?`, `Giá trị trung bình một ${h.K} ${where} là bao nhiêu?`, `Bình quân một ${h.K} ${where} có ${h.M} bao nhiêu?`],
      plan: h.then(h.plans(false, x.plan, t.plan, h.soldPlan), `lấy tổng ${h.M} chia cho số ${h.c.key} khác nhau`),
      sql: `SELECT sum(${h.REV}) / count(DISTINCT ${h.c.key}) AS trung_binh FROM ${h.c.sales}${h.where(h.soldSql, x.sql, t.sql)}`,
      say: [`Trung bình mỗi ${h.K} ${where} được {trung_binh}.`], formats: [F("trung_binh", "tien")], want: [[sum(list, h.rev) / orders(list)]],
    };
  }],
  share: [3, (h) => {
    const x = h.thing(), t = h.maybe(0.35) ? h.time() : h.nothing, list = h.lines.filter((l) => h.sold(l) && t.js(l));
    return {
      ask: [`${cap(x.text)} chiếm bao nhiêu phần trăm ${h.M} ${t.text}?`, `Tỉ trọng ${h.M} của ${x.text} ${t.text} là bao nhiêu?`, `Bao nhiêu % ${h.M} ${t.text} đến từ ${x.text}?`],
      plan: h.then(h.plans(x.join, t.plan, h.soldPlan), `lấy ${h.M} của dòng có ${x.plan} chia cho tổng ${h.M}`),
      sql: `SELECT sum(${h.REV}) FILTER (${x.sql.join(" AND ")}) / sum(${h.REV}) AS ti_le FROM ${h.from(x.join)}${h.where(h.soldSql, t.sql)}`,
      say: [`${cap(x.text)} chiếm {ti_le} ${h.M} ${t.text}.`], formats: [F("ti_le", "phan_tram")], want: [[sum(list.filter(x.js), h.rev) / sum(list, h.rev)]],
    };
  }],
  rate: [2, (h) => {
    need(h.has.status);
    const [v, noun] = h.one(h.bad), x = h.maybe(0.4) ? h.thing("cat") : h.nothing, list = h.lines.filter(x.js), where = x.text && `của ${x.text}`;
    return {
      ask: [`Tỉ lệ ${h.K} ${noun} ${where} là bao nhiêu phần trăm?`, `Bao nhiêu phần trăm ${h.K} ${where} ${noun}?`, `Có mấy % số ${h.K} ${where} ${noun}?`],
      plan: h.then(h.plans(false, x.plan), `lấy số ${h.c.key} khác nhau có ${h.c.status} là ${v} chia cho tổng số ${h.c.key} khác nhau, tính mọi ${h.c.status}`),
      sql: `SELECT count(DISTINCT ${h.c.key}) FILTER (${h.c.status} = ${q(v)}) / count(DISTINCT ${h.c.key}) AS ti_le FROM ${h.c.sales}${h.where(x.sql)}`,
      say: [`{ti_le} số ${h.K} ${where} ${noun}.`], formats: [F("ti_le", "phan_tram")], want: [[orders(list.filter((l) => l.status === v)) / orders(list)]],
    };
  }],
  badMoney: [1, (h) => {
    need(h.has.status);
    const [v, noun] = h.one(h.bad), t = h.maybe(0.3) ? h.time() : h.nothing;
    return {
      ask: [`Tổng giá trị các ${h.K} ${noun} ${t.text} là bao nhiêu?`, `Các ${h.K} ${noun} ${t.text} trị giá bao nhiêu tiền?`],
      plan: h.then(h.plans(false, `${h.c.status} là ${v}`, t.plan), `cộng ${h.REV}`), sql: `SELECT sum(${h.REV}) AS gia_tri FROM ${h.c.sales}${h.where(`${h.c.status} = ${q(v)}`, t.sql)}`,
      say: [`Các ${h.K} ${noun} ${t.text} trị giá {gia_tri}.`], formats: [F("gia_tri", "tien")], want: [[sum(h.lines.filter((l) => l.status === v && t.js(l)), h.rev)]],
    };
  }],
  profit: [3, (h) => {
    need(h.has.cost);
    const x = h.maybe(0.7) ? h.thing() : h.nothing, t = h.maybe(0.35) ? h.time() : h.nothing, where = [x.text && `của ${x.text}`, t.text].filter(Boolean).join(" ");
    return {
      ask: [`Lãi gộp ${where || "của cả sổ"} là bao nhiêu?`, `${cap([x.text, t.text].filter(Boolean).join(" ") || "cả sổ")} lãi gộp bao nhiêu?`, `Tính lãi gộp ${where || "của cả sổ"}`],
      plan: h.then(h.plans(true, x.plan, t.plan, h.soldPlan), `cộng ${h.M} trừ ${h.c.qty} nhân ${h.c.cost}`),
      sql: `SELECT sum(${h.REV} - ${h.c.qty} * ${h.c.cost}) AS lai_gop FROM ${h.from(true)}${h.where(h.soldSql, x.sql, t.sql)}`,
      say: [`Lãi gộp ${where || "của cả sổ"} là {lai_gop}.`], formats: [F("lai_gop", "tien")], want: [[sum(h.lines.filter((l) => h.sold(l) && x.js(l) && t.js(l)), (l) => h.rev(l) - l.qty * l.item.cost)]],
    };
  }],
  margin: [1, (h) => {
    need(h.has.cost);
    const list = h.lines.filter(h.sold), money = new Map(ranked(list, (l) => l.item.group, h.rev)), low = h.maybe(0.3);
    const r = ranked(list, (l) => l.item.group, (l) => (h.rev(l) - l.qty * l.item.cost) / money.get(l.item.group), low ? 1 : -1), g = h.w.group[1], most = low ? "thấp nhất" : "cao nhất";
    return {
      ask: [`${cap(g)} nào có tỉ lệ lãi gộp trên ${h.M} ${most}?`, `Biên lãi gộp của ${g} nào ${most}?`],
      plan: h.then(h.plans(true, h.soldPlan), `với mỗi ${h.c.group} lấy lãi gộp chia ${h.M} rồi lấy dòng ${low ? "nhỏ" : "lớn"} nhất`),
      sql: `SELECT ${h.c.group}, sum(${h.REV} - ${h.c.qty} * ${h.c.cost}) / sum(${h.REV}) AS bien_lai FROM ${h.from(true)}${h.where(h.soldSql)} GROUP BY ${h.c.group} ORDER BY bien_lai${low ? "" : " DESC"} LIMIT 1`,
      say: [`${cap(g)} có tỉ lệ lãi gộp ${most} là {${h.c.group}}, ở mức {bien_lai}.`], formats: [F(h.c.group, "chu"), F("bien_lai", "phan_tram")], want: [r[0]],
    };
  }],
  growth: [3, (h) => {
    const i = 1 + Math.floor(h.rnd() * (h.monthsIn.length - 1)), a = h.month(h.monthsIn[i - 1]), b = h.month(h.monthsIn[i]), x = h.maybe(0.3) ? h.thing("cat") : h.nothing, list = h.lines.filter((l) => h.sold(l) && x.js(l)), of = x.text && `của ${x.text}`;
    const before = sum(list.filter(a.js), h.rev), after = sum(list.filter(b.js), h.rev);
    need(before && after);
    return {
      ask: [`${cap(h.M)} ${of} ${b.text} so với ${a.text} tăng hay giảm bao nhiêu phần trăm?`, `So với ${a.text}, ${h.M} ${of} ${b.text} thay đổi bao nhiêu %?`],
      plan: h.then(h.plans(false, x.plan, h.soldPlan), `lấy ${h.M} ${b.text} chia ${h.M} ${a.text} rồi trừ 1`),
      sql: `SELECT sum(${h.REV}) FILTER (${b.sql.join(" AND ")}) / sum(${h.REV}) FILTER (${a.sql.join(" AND ")}) - 1 AS thay_doi FROM ${h.c.sales}${h.where(h.soldSql, x.sql)}`,
      say: [`So với ${a.text}, ${h.M} ${of} ${b.text} thay đổi {thay_doi}.`], formats: [F("thay_doi", "phan_tram")], want: [[after / before - 1]],
    };
  }],
  gap: [1, (h) => {
    const x = h.thing(), y = h.thing(x.kind);
    need(x.value !== y.value && x.i === y.i);
    const list = h.lines.filter(h.sold);
    return {
      ask: [`${cap(x.text)} hơn hay kém ${y.text} bao nhiêu ${h.M}?`, `Chênh lệch ${h.M} giữa ${x.text} và ${y.text} là bao nhiêu?`],
      plan: h.then(h.plans(x.join, h.soldPlan), `lấy ${h.M} của ${x.value} trừ ${h.M} của ${y.value}`),
      sql: `SELECT sum(${h.REV}) FILTER (${x.sql[0]}) - sum(${h.REV}) FILTER (${y.sql[0]}) AS chenh_lech FROM ${h.from(x.join)}${h.where(h.soldSql)}`,
      say: [`${cap(h.M)} của ${x.text} trừ ${h.M} của ${y.text} là {chenh_lech}.`], formats: [F("chenh_lech", "tien")], want: [[sum(list.filter(x.js), h.rev) - sum(list.filter(y.js), h.rev)]],
    };
  }],
  daily: [1, (h) => {
    const weekend = h.maybe(0.5), t = weekend ? h.nothing : h.time(), list = h.lines.filter((l) => h.sold(l) && t.js(l) && (!weekend || [0, 6].includes(l.at.getUTCDay())));
    const day = h.has.time ? `${h.c.at}::DATE` : h.c.at, when = weekend ? "cuối tuần (thứ bảy, chủ nhật)" : t.text;
    return {
      ask: weekend ? [`Vào ${when}, bình quân một ngày thu mấy đồng ${h.M}?`, `Mỗi ngày ${when} có bán hàng thu trung bình bao nhiêu?`] : [`${cap(h.M)} trung bình mỗi ngày có bán hàng trong ${when} là bao nhiêu?`, `Trong ${when}, tính trên những ngày có bán hàng, mỗi ngày thu bao nhiêu?`],
      plan: h.then(h.plans(false, weekend ? "thứ bảy và chủ nhật" : t.plan, h.soldPlan), `lấy tổng ${h.M} chia cho số ngày khác nhau có trong sổ`),
      sql: `SELECT sum(${h.REV}) / count(DISTINCT ${day}) AS moi_ngay FROM ${h.c.sales}${h.where(h.soldSql, t.sql, weekend && `dayofweek(${h.c.at}) IN (0, 6)`)}`,
      say: [`Mỗi ngày ${when} thu trung bình {moi_ngay}.`], formats: [F("moi_ngay", "tien")], want: [[sum(list, h.rev) / new Set(list.map((l) => l.at.toISOString().slice(0, 10))).size]],
    };
  }],
  hours: [1, (h) => {
    need(h.has.time);
    const g = h.one([9, 12, 17, 18, 19, 20]), list = h.lines.filter(h.sold);
    return {
      ask: [`Bao nhiêu phần trăm ${h.K} diễn ra từ ${g} giờ trở đi?`, `Tỉ lệ ${h.K} sau ${g} giờ là bao nhiêu? Tính cả đúng ${g} giờ.`],
      plan: h.then(h.plans(false, h.soldPlan), `lấy số ${h.c.key} khác nhau có giờ từ ${g} chia cho tổng số ${h.c.key} khác nhau`),
      sql: `SELECT count(DISTINCT ${h.c.key}) FILTER (hour(${h.c.at}) >= ${g}) / count(DISTINCT ${h.c.key}) AS ti_le FROM ${h.c.sales}${h.where(h.soldSql)}`,
      say: [`{ti_le} số ${h.K} diễn ra từ ${g} giờ trở đi.`], formats: [F("ti_le", "phan_tram")], want: [[orders(list.filter((l) => l.at.getUTCHours() >= g)) / orders(list)]],
    };
  }],
  regulars: [2, (h) => {
    need(h.has.customer);
    const n = h.one([2, 2, 3, 4]), p = h.w.customer[1], list = h.lines.filter(h.sold), t = new Map();
    for (const l of list) t.set(l.customer, (t.get(l.customer) ?? new Set()).add(l.key));
    return {
      ask: [`Có bao nhiêu ${p} có từ ${n} ${h.K} trở lên?`, `Đếm số ${p} quay lại ít nhất ${n} ${h.K}`],
      plan: h.then(h.plans(false, h.soldPlan), `đếm ${h.c.key} khác nhau của từng ${h.c.customer}, giữ người có từ ${n} rồi đếm số người`),
      sql: `SELECT count(*) AS so_nguoi FROM (SELECT ${h.c.customer} FROM ${h.c.sales}${h.where(h.soldSql)} GROUP BY ${h.c.customer} HAVING count(DISTINCT ${h.c.key}) >= ${n})`,
      say: [`Có {so_nguoi} ${p} có từ ${n} ${h.K} trở lên.`], formats: [F("so_nguoi", "so")], want: [[[...t.values()].filter((s) => s.size >= n).length]],
    };
  }],
  people: [1, (h) => {
    need(h.has.customer);
    const x = h.thing(), p = h.w.customer[1];
    return {
      ask: [`Có bao nhiêu ${p} khác nhau của ${x.text}?`, `${cap(x.text)} phục vụ bao nhiêu ${p} khác nhau?`],
      plan: h.then(h.plans(x.join, x.plan), `đếm ${h.c.customer} khác nhau`), sql: `SELECT count(DISTINCT ${h.c.customer}) AS so_nguoi FROM ${h.from(x.join)}${h.where(x.sql)}`,
      say: [`${cap(x.text)} có {so_nguoi} ${p} khác nhau.`], formats: [F("so_nguoi", "so")], want: [[new Set(h.lines.filter(x.js).map((l) => l.customer)).size]],
    };
  }],
  both: [1, (h) => {
    need(h.has.list);
    const x = h.thing("group"), y = h.thing("group"), list = h.lines.filter(h.sold), t = new Map();
    need(x.value !== y.value);
    for (const l of list) t.set(l.key, (t.get(l.key) ?? new Set()).add(l.item.group));
    return {
      ask: [`Bao nhiêu ${h.K} có cả ${x.text} lẫn ${y.text}?`, `Có mấy ${h.K} mua cùng lúc ${x.text} và ${y.text}?`],
      plan: h.then(h.plans(true, h.soldPlan, `${h.c.group} thuộc hai nhóm đó`), `giữ ${h.c.key} có đủ 2 ${h.c.group} rồi đếm`),
      sql: `SELECT count(*) AS so_luot FROM (SELECT ${h.c.key} FROM ${h.from(true)}${h.where(h.soldSql, `${h.c.group} IN (${q(x.value)}, ${q(y.value)})`)} GROUP BY ${h.c.key} HAVING count(DISTINCT ${h.c.group}) = 2)`,
      say: [`Có {so_luot} ${h.K} gồm cả ${x.text} lẫn ${y.text}.`], formats: [F("so_luot", "so")], want: [[[...t.values()].filter((s) => s.has(x.value) && s.has(y.value)).length]],
    };
  }],
  monthly: [2, (h) => {
    const x = h.maybe(0.4) ? h.thing("cat") : h.nothing, list = h.lines.filter((l) => h.sold(l) && x.js(l)), of = x.text && `của ${x.text}`;
    const rows = h.monthsIn.map((d) => [d, sum(list.filter(h.month(d).js), h.rev)]).filter((r) => r[1]);
    return {
      ask: [`${cap(h.M)} ${of} từng tháng thế nào?`, `Cho xem ${h.M} ${of} theo tháng`, `${cap(h.M)} ${of} thay đổi ra sao qua các tháng?`],
      plan: h.then(h.plans(false, x.plan, h.soldPlan), `cộng ${h.M} theo từng tháng của ${h.c.at}, xếp theo thời gian`),
      sql: `SELECT date_trunc('month', ${h.c.at})::DATE AS thang, sum(${h.REV}) AS doanh_thu FROM ${h.c.sales}${h.where(h.soldSql, x.sql)} GROUP BY thang ORDER BY thang`,
      say: [`Tháng đầu tiên trong sổ, bắt đầu ngày {thang}, đạt {doanh_thu}; các tháng sau ở bảng dưới.`], formats: [F("thang", "ngay"), F("doanh_thu", "tien")], want: rows,
    };
  }],
  ranking: [2, (h) => {
    const d = h.dimension(), t = h.maybe(0.35) ? h.time() : h.nothing, r = ranked(h.lines.filter((l) => h.sold(l) && t.js(l)), d.js, h.rev), n = h.maybe(0.4) && r.length > 3 ? 3 : 0;
    return {
      ask: n ? [`${n} ${d.noun} có ${h.M} cao nhất ${t.text}?`, `Liệt kê ${n} ${d.noun} mang về nhiều ${h.M} nhất ${t.text}`] : [`Xếp hạng ${d.noun} theo ${h.M} ${t.text}`, `${cap(h.M)} từng ${d.noun} ${t.text} xếp thế nào?`],
      plan: h.then(h.plans(d.join, t.plan, h.soldPlan), `cộng ${h.M} theo ${d.col}, xếp từ cao xuống thấp${n ? `, lấy ${n} dòng` : ""}`),
      sql: `SELECT ${d.col}, sum(${h.REV}) AS doanh_thu FROM ${h.from(d.join)}${h.where(h.soldSql, t.sql)} GROUP BY ${d.col} ORDER BY doanh_thu DESC${n ? ` LIMIT ${n}` : ""}`,
      say: [`Đứng đầu là {${d.col}} với {doanh_thu}.`], formats: [F(d.col, "chu"), F("doanh_thu", "tien")], want: n ? r.slice(0, n) : r,
    };
  }],
  largest: [1, (h) => {
    const list = h.lines.filter(h.sold), t = h.maybe(0.4) ? h.time() : h.nothing, r = ranked(list.filter(t.js).map((l) => l), (l) => l.key, h.rev).slice(0, 1);
    return {
      ask: [`${cap(h.K)} lớn nhất ${t.text} trị giá bao nhiêu?`, `Giá trị cao nhất của một ${h.K} ${t.text} là bao nhiêu tiền?`],
      plan: h.then(h.plans(false, t.plan, h.soldPlan), `cộng ${h.M} của từng ${h.c.key} rồi lấy số lớn nhất`),
      sql: `SELECT max(tong) AS lon_nhat FROM (SELECT sum(${h.REV}) AS tong FROM ${h.c.sales}${h.where(h.soldSql, t.sql)} GROUP BY ${h.c.key})`,
      say: [`${cap(h.K)} lớn nhất ${t.text} trị giá {lon_nhat}.`], formats: [F("lon_nhat", "tien")], want: [[r[0][1]]],
    };
  }],
  discount: [1, (h) => {
    need(h.has.off);
    const x = h.maybe(0.5) ? h.thing("cat") : h.nothing, of = x.text && `ở ${x.text}`;
    return {
      ask: [`Đã giảm giá cho khách tổng cộng bao nhiêu tiền ${of}?`, `Tổng tiền giảm giá ${of} là bao nhiêu?`],
      plan: h.then(h.plans(false, x.plan, h.soldPlan), `cộng ${h.c.qty} nhân ${h.c.price} nhân ${h.c.off}`), sql: `SELECT sum(${h.c.qty} * ${h.c.price} * coalesce(${h.c.off}, 0)) AS tien_giam FROM ${h.c.sales}${h.where(h.soldSql, x.sql)}`,
      say: [`Tổng tiền đã giảm giá ${of} là {tien_giam}.`], formats: [F("tien_giam", "tien")], want: [[sum(h.lines.filter((l) => h.sold(l) && x.js(l)), (l) => (l.qty * l.price * l.off) / 100)]],
    };
  }],
  unsold: [1, (h) => {
    need(h.has.list);
    return {
      ask: [`Có bao nhiêu ${h.I} trong danh mục chưa từng có ai mua?`, `Mấy ${h.I} chưa xuất hiện trong ${h.K} nào?`],
      plan: `Đếm các ${h.c.item} của ${h.c.list} không có dòng nào trong ${h.c.sales}.`, sql: `SELECT count(*) AS chua_ban FROM ${h.c.list} WHERE ${h.c.item} NOT IN (SELECT ${h.c.item} FROM ${h.c.sales})`,
      say: [`Có {chua_ban} ${h.I} chưa từng có ai mua.`], formats: [F("chua_ban", "so")], want: [[h.goods.filter((g) => !h.lines.some((l) => l.item === g)).length]],
    };
  }],
  listed: [1, (h) => {
    need(h.has.cost);
    const low = h.maybe(0.5), r = ranked(h.goods, (g) => g.name, (g) => g.cost / g.price, low ? 1 : -1), most = low ? "thấp nhất" : "cao nhất";
    return {
      ask: [`${cap(h.I)} nào có tỉ lệ ${h.c.cost.replaceAll("_", " ")} trên ${h.c.listPrice.replaceAll("_", " ")} ${most}?`], plan: `Trong ${h.c.list}, chia ${h.c.cost} cho ${h.c.listPrice} rồi lấy dòng ${low ? "nhỏ" : "lớn"} nhất.`,
      sql: `SELECT ${h.c.item}, ${h.c.cost} / ${h.c.listPrice} AS ti_le FROM ${h.c.list} ORDER BY ti_le${low ? "" : " DESC"} LIMIT 1`,
      say: [`${cap(h.I)} có tỉ lệ đó ${most} là {${h.c.item}}, ở mức {ti_le}.`], formats: [F(h.c.item, "chu"), F("ti_le", "phan_tram")], want: [r[0]],
    };
  }],
  price: [1, (h) => {
    const x = h.thing("item"), low = h.maybe(0.5), list = h.lines.filter(x.js).map((l) => l.price);
    return {
      ask: [`${cap(x.text)} từng bán với giá ${low ? "thấp" : "cao"} nhất là bao nhiêu?`, `Đơn giá ${low ? "thấp" : "cao"} nhất của ${x.text}?`],
      plan: h.then(h.plans(false, x.plan), `lấy ${h.c.price} ${low ? "nhỏ" : "lớn"} nhất`), sql: `SELECT ${low ? "min" : "max"}(${h.c.price}) AS muc_gia FROM ${h.c.sales}${h.where(x.sql)}`,
      say: [`${cap(x.text)} từng bán với giá ${low ? "thấp" : "cao"} nhất là {muc_gia}.`], formats: [F("muc_gia", "tien")], want: [[low ? Math.min(...list) : Math.max(...list)]],
    };
  }],
  // The files cannot answer these.
  // The same wordings as above, asked of a workbook without the column. Only the columns tell the two apart.
  noColumn: [5, (h) => {
    const { w, has, M, K, I } = h, gone = [];
    const t = h.maybe(0.3) ? h.time().text : "";
    if (!has.list) {
      const g = w.group[1], v = h.one(w.goods)[1];
      gone.push([[`${cap(g)} nào có ${M} cao nhất ${t}?`, `${cap(M)} của ${g} ${v} ${t} là bao nhiêu?`, `Xếp hạng ${g} theo ${M} ${t}`], `${g} của từng ${I}`]);
    }
    if (!has.second) {
      const [, noun, values] = w.cats[1], v = h.one(values);
      gone.push([[`${cap(noun)} nào mang về ${M} nhiều nhất ${t}?`, `${cap(noun)} ${v} chiếm bao nhiêu phần trăm ${M} ${t}?`, `Có bao nhiêu ${K} của ${noun} ${v} ${t}?`], `${noun} của từng ${K}`]);
    }
    if (!has.time) gone.push([[`Bao nhiêu phần trăm ${K} diễn ra từ ${h.one([17, 18, 19])} giờ trở đi?`, `Khung giờ nào có nhiều ${K} nhất ${t}?`], `giờ của từng ${K}`]);
    if (!has.off) gone.push([[`Đã giảm giá cho khách tổng cộng bao nhiêu tiền ${t}?`, `Bao nhiêu ${K} ${t} có giảm giá?`], `mức giảm giá`]);
    if (!has.status) {
      const [, noun] = h.one(w.status[2]);
      gone.push([[`Tỉ lệ ${K} ${noun} ${t} là bao nhiêu phần trăm?`, `Có bao nhiêu ${K} ${noun} ${t}?`], `tình trạng của từng ${K}`]);
    }
    need(gone.length);
    const [ask, missing] = h.one(gone);
    return { ask, plan: `Cần ${missing}, nhưng không cột nào trong các bảng ghi điều này.`, missing };
  }],
  lacks: [2, (h) => {
    const [ask, missing] = h.one(h.w.lacks);
    return { ask: [ask], plan: `Cần ${missing}, nhưng không cột nào trong các bảng ghi điều này.`, missing };
  }],
  otherYear: [1, (h) => {
    const early = h.maybe(0.6), y = early ? h.start.getUTCFullYear() - 1 : new Date(+h.end - 1).getUTCFullYear() + 1, m = 1 + Math.floor(h.rnd() * 12);
    return {
      ask: [`${cap(h.M)} tháng ${m} năm ${y} là bao nhiêu?`, `Năm ${y} có bao nhiêu ${h.K}?`, `So với năm ${y} thì ${h.M} thay đổi thế nào?`],
      plan: `Cần dữ liệu năm ${y}, nhưng ${h.c.at} không có ngày nào trong năm đó.`, missing: `dữ liệu năm ${y}`,
    };
  }],
  noCost: [1, (h) => {
    need(!h.has.cost);
    const x = h.maybe(0.6) ? h.thing() : h.nothing;
    return { ask: [`Lãi gộp ${x.text ? `của ${x.text}` : "của cả sổ"} là bao nhiêu?`], plan: `Lãi gộp cần giá vốn, nhưng không bảng nào có cột giá vốn.`, missing: `giá vốn của từng ${h.I}` };
  }],
  noCustomer: [1, (h) => {
    need(!h.has.customer);
    const p = h.w.customer[1];
    return { ask: [`Có bao nhiêu ${p} quay lại từ 2 lần trở lên?`, `${cap(p)} nào chi nhiều tiền nhất?`], plan: `Cần biết ${h.K} thuộc về ${p} nào, nhưng không có cột đó.`, missing: `mã ${p} của từng ${h.K}` };
  }],
};
export { Skip };
