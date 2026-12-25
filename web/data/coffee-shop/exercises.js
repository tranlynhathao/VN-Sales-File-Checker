// Prepared answers for the sample shop. They pass through the same checks as a model's reply.
const PAID = "quantity * unit_price * (1 - coalesce(discount, 0))";
const DONE = "status = 'Completed'";
/** The same exercise as choices in the gaps, for the exercises that the gaps can express. */
const REVENUE = { table: "orders", agg: "sum", factors: ["quantity", "unit_price"], discount: "discount", what: "order_id" };
const done = { column: "status", value: "Completed" };

export const WORKED = [
  {
    ask: "What was the revenue of the Central Market store in Mar 2026?",
    sql: `SELECT sum(${PAID}) AS revenue\nFROM orders\nWHERE ${DONE}\n  AND store = 'Central Market'\n  AND year(time) = 2026\n  AND month(time) = 3`,
    gaps: { ...REVENUE, group: { by: "none" }, filters: [done, { column: "store", value: "Central Market" }], period: { column: "time", year: 2026, month: 3 } },
    sentence: "In Mar 2026, Central Market took in {revenue}.",
    formats: [{ column: "revenue", as: "tien" }],
  },
  {
    ask: "How do the stores rank by revenue?",
    sql: `SELECT store, sum(${PAID}) AS revenue\nFROM orders\nWHERE ${DONE}\nGROUP BY store\nORDER BY revenue DESC`,
    gaps: { ...REVENUE, group: { by: "column", column: "store" }, filters: [done], period: null },
    sentence: "{store} comes first, with {revenue}.",
    formats: [{ column: "store", as: "chu" }, { column: "revenue", as: "tien" }],
  },
  {
    ask: "What share of revenue is paid in cash?",
    sql: `SELECT sum(${PAID}) FILTER (payment = 'Cash')\n     / sum(${PAID}) AS share\nFROM orders\nWHERE ${DONE}`,
    sentence: "Cash makes up {share} of revenue.",
    formats: [{ column: "share", as: "phan_tram" }],
  },
  {
    ask: "What is the gross profit on salt coffee?",
    sql: `SELECT sum(${PAID} - quantity * cost) AS gross_profit\nFROM orders JOIN menu USING (item)\nWHERE ${DONE} AND item = 'Salt coffee'`,
    sentence: "Salt coffee made {gross_profit} in gross profit.",
    formats: [{ column: "gross_profit", as: "tien" }],
  },
  { ask: "Which employee takes the most orders?", missing: "the name or ID of the employee on each order" },
];
