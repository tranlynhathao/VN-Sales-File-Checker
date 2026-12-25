// The core of a question: what is left without accents, punctuation, forms of address and particles, with the
// short forms opened. Two questions with one core are one question, so a graded one must not come back that way.

const DROP = new Set("thua bac con xin hoi cho chau chi anh em oi a da vay the nhi nhe giup minh toi ban ong ba chu co chao biet xem duoc voi cai nhan vien muon ah u ha ca nha lam on noi di day do roi ma".split(" ").filter((w) => w !== "ba"));
const SHORT = { bn: "bao nhieu", bnhieu: "bao nhieu", t1: "thang 1", dt: "doanh thu", dthu: "doanh thu", sl: "so luong", ko: "khong", k: "khong", dc: "duoc" };

const words = (s) => s.toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/\bt(\d+)\b/g, "thang $1").replace(/[^a-z0-9%]+/g, " ").split(" ").filter(Boolean)
  .flatMap((w) => (Object.hasOwn(SHORT, w) ? SHORT[w].split(" ") : [w]));
const strip = (s) => words(s).filter((w) => !DROP.has(w)).join(" ");

/** Forms that are only visible with the accents on: "mấy", "nhiêu" alone, a short quarter. */
const opened = (s) => s.normalize("NFC")
  .replace(/(?<!\p{L})q(\d)[/ ](\d{4})/giu, "quý $1 năm $2").replace(/(?<!\p{L})q(\d)(?!\d)/giu, "quý $1")
  .replace(/(?<!\p{L})(?<!bao )nhiêu(?!\p{L})/giu, "bao nhiêu").replace(/(?<!\p{L})mấy(?!\p{L})/giu, "bao nhiêu");

/** Both readings of a question; two questions are the same when any of theirs meet. */
export const cores = (text) => [...new Set([strip(text), strip(opened(text))])].filter(Boolean);
