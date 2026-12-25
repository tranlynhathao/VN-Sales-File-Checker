// Numbers and dates the British way: 140,063,350 ₫, 14.5%, 14 Mar 2026.

const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const some = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const share = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });
const two = (n) => String(n).padStart(2, "0");
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function show(value, as) {
  if (value === null || value === undefined) return "none";
  if (value instanceof Date) {
    const day = `${value.getUTCDate()} ${MONTHS[value.getUTCMonth()]} ${value.getUTCFullYear()}`;
    const time = value.getUTCHours() || value.getUTCMinutes() ? ` ${two(value.getUTCHours())}:${two(value.getUTCMinutes())}` : "";
    return day + time;
  }
  if (typeof value === "boolean") return value ? "yes" : "no";
  const n = typeof value === "bigint" ? Number(value) : value;
  if (typeof n !== "number") return String(value);
  if (as === "tien") return `${whole.format(n)} ₫`;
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
