// Numbers the way they are written in Vietnam.

const whole = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const some = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const share = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
const two = (n) => String(n).padStart(2, "0");

export function show(value, as) {
  if (value === null || value === undefined) return "không có";
  if (value instanceof Date) {
    const day = `${two(value.getUTCDate())}/${two(value.getUTCMonth() + 1)}/${value.getUTCFullYear()}`;
    const time = value.getUTCHours() || value.getUTCMinutes() ? ` ${two(value.getUTCHours())}:${two(value.getUTCMinutes())}` : "";
    return day + time;
  }
  if (typeof value === "boolean") return value ? "có" : "không";
  const n = typeof value === "bigint" ? Number(value) : value;
  if (typeof n !== "number") return String(value);
  if (as === "tien") return `${whole.format(n)} đ`;
  if (as === "phan_tram") return share.format(n);
  return Number.isInteger(n) ? whole.format(n) : some.format(n);
}

/** A sentence with gaps in pieces, its gaps filled from the first row: [{ text }, { text, column }]. */
export function fill(sentence, row, formats) {
  return sentence
    .split(/(\{[^{}]+\})/)
    .filter(Boolean)
    .map((part) => {
      const column = part.match(/^\{([^{}]+)\}$/)?.[1];
      return column ? { text: show(row[column], formats[column]), column } : { text: part };
    });
}
