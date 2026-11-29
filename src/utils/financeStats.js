import { addDaysToKey, formatDateKey, getLastNDaysKeys } from "./dateUtils.js";

export const FINANCE_CATEGORY_LABELS = {
  transport: "Đi lại",
  study: "Học tập",
  entertainment: "Giải trí",
  shopping: "Mua sắm",
  bills: "Hóa đơn",
  other: "Khác",
};

export function computeCategoryBreakdown(
  transactions = [],
  daysCount = 7,
  anchorDateKey = formatDateKey(new Date()),
) {
  const days = new Set(getLastNDaysKeys(daysCount, anchorDateKey));
  return summarizeExpenses(transactions.filter((entry) => days.has(entry.dateKey)));
}

function summarizeExpenses(transactions) {
  const totals = new Map();
  let totalExpense = 0;

  for (const entry of transactions) {
    if (entry.type !== "expense") continue;
    const category = FINANCE_CATEGORY_LABELS[entry.category]
      ? entry.category
      : "other";
    totals.set(category, (totals.get(category) ?? 0) + entry.amount);
    totalExpense += entry.amount;
  }

  const categories = [...totals.entries()]
    .map(([category, amount]) => ({
      category,
      label: FINANCE_CATEGORY_LABELS[category],
      amount,
      percent: totalExpense > 0 ? Math.round((100 * amount) / totalExpense) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return { totalExpense, categories };
}

export function computeMonthlyFinanceSummary(
  transactions = [],
  monthKey = formatDateKey(new Date()).slice(0, 7),
) {
  const prevMonthKey = addDaysToKey(`${monthKey}-01`, -1).slice(0, 7);
  const current = transactions.filter((tx) => tx.dateKey.startsWith(monthKey));
  const { totalExpense: expense, categories } = summarizeExpenses(current);
  let income = 0;
  for (const tx of current) {
    if (tx.type === "income") income += tx.amount;
  }
  let prevExpense = 0;
  for (const tx of transactions) {
    if (tx.type === "expense" && tx.dateKey.startsWith(prevMonthKey))
      prevExpense += tx.amount;
  }
  const expenseDeltaPercent = prevExpense === 0
    ? null
    : Math.round(((expense - prevExpense) / prevExpense) * 100);
  return { monthKey, prevMonthKey, expense, income, prevExpense, expenseDeltaPercent, categories };
}

function csvField(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildTransactionsCsv(transactions = [], monthKey = "all") {
  const selected = transactions
    .filter((tx) => monthKey === "all" || tx.dateKey.startsWith(monthKey))
    .sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey) || Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  const lines = ["Ngày,Loại,Danh mục,Nội dung,Số tiền (VNĐ)"];
  for (const tx of selected) {
    lines.push([
      tx.dateKey,
      tx.type === "income" ? "Thu" : "Chi",
      FINANCE_CATEGORY_LABELS[tx.category] ?? FINANCE_CATEGORY_LABELS.other,
      tx.title,
      tx.amount,
    ].map(csvField).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

export function downloadTransactionsCsv(transactions = [], monthKey = "all") {
  const blob = new Blob([buildTransactionsCsv(transactions, monthKey)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `lifeos-chi-tieu-${monthKey}.csv`;
    anchor.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
