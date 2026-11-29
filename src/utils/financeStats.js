import { formatDateKey, getLastNDaysKeys } from "./dateUtils.js";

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
  const totals = new Map();
  let totalExpense = 0;

  for (const entry of transactions) {
    if (entry.type !== "expense" || !days.has(entry.dateKey)) continue;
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
