// Prepared answers for the sample shop. They pass through the same checks as a model's reply.
const PAID = "so_luong * don_gia * (1 - coalesce(giam_gia, 0))";
const DONE = "trang_thai = 'Hoàn thành'";
/** The same exercise as choices in the gaps, for the exercises that the gaps can express. */
const REVENUE = { table: "don_hang", agg: "sum", factors: ["so_luong", "don_gia"], discount: "giam_gia", what: "ma_don" };
const done = { column: "trang_thai", value: "Hoàn thành" };

export const NOTES = [
  "Doanh thu = số lượng × đơn giá sau giảm giá, chỉ tính đơn có trạng thái Hoàn thành.",
  "Mỗi dòng của don_hang là một món trong một đơn.",
  "Lãi gộp = doanh thu trừ giá vốn của các món đã bán.",
];

export const WORKED = [
  {
    ask: "Doanh thu của cửa hàng Bến Thành trong tháng 3 là bao nhiêu?",
    sql: `SELECT sum(${PAID}) AS doanh_thu\nFROM don_hang\nWHERE ${DONE}\n  AND cua_hang = 'Bến Thành'\n  AND month(thoi_gian) = 3`,
    gaps: { ...REVENUE, group: { by: "none" }, filters: [done, { column: "cua_hang", value: "Bến Thành" }], period: { column: "thoi_gian", year: 2026, month: 3 } },
    sentence: "Tháng 3, cửa hàng Bến Thành thu về {doanh_thu}.",
    formats: [{ column: "doanh_thu", as: "tien" }],
  },
  {
    ask: "Doanh thu từng cửa hàng xếp thế nào?",
    sql: `SELECT cua_hang, sum(${PAID}) AS doanh_thu\nFROM don_hang\nWHERE ${DONE}\nGROUP BY cua_hang\nORDER BY doanh_thu DESC`,
    gaps: { ...REVENUE, group: { by: "column", column: "cua_hang" }, filters: [done], period: null },
    sentence: "Đứng đầu là {cua_hang} với {doanh_thu}.",
    formats: [{ column: "cua_hang", as: "chu" }, { column: "doanh_thu", as: "tien" }],
  },
  {
    ask: "Tiền mặt chiếm bao nhiêu phần trăm doanh thu?",
    sql: `SELECT sum(${PAID}) FILTER (thanh_toan = 'Tiền mặt')\n     / sum(${PAID}) AS ti_le\nFROM don_hang\nWHERE ${DONE}`,
    sentence: "Tiền mặt chiếm {ti_le} doanh thu.",
    formats: [{ column: "ti_le", as: "phan_tram" }],
  },
  {
    ask: "Lãi gộp của món Cà phê muối là bao nhiêu?",
    sql: `SELECT sum(${PAID} - so_luong * gia_von) AS lai_gop\nFROM don_hang JOIN thuc_don USING (mon)\nWHERE ${DONE} AND mon = 'Cà phê muối'`,
    sentence: "Món Cà phê muối mang về {lai_gop} lãi gộp.",
    formats: [{ column: "lai_gop", as: "tien" }],
  },
  { ask: "Nhân viên nào bán được nhiều đơn nhất?", missing: "tên hoặc mã nhân viên của từng đơn" },
];
