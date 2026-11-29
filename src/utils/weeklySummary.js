import {
  formatDateKey,
  getLastNDaysKeys,
  getLogicalDateKey,
} from "./dateUtils.js";
import { computeMonthlyFinanceSummary } from "./financeStats.js";

function summarizeLogs(state, days, highlights) {
  const tagMinutes = new Map();
  const tagNames = new Map(
    (state.tags ?? []).map(({ id, name }) => [id, name]),
  );
  let focusMinutes = 0;
  let sleepMinutes = 0;
  let sleepDays = 0;
  let workoutCount = 0;
  let checkInDays = 0;
  let energySum = 0;
  let energyCount = 0;

  for (const day of days) {
    const log = state.dailyLogs[day];
    if (!log) continue;
    focusMinutes += log.focusMinutes ?? 0;
    for (const [id, minutes] of Object.entries(log.focusByTag ?? {}))
      tagMinutes.set(id, (tagMinutes.get(id) ?? 0) + minutes);
    for (const { tagId, tagName } of log.focusSessions ?? []) {
      if (tagName && !tagNames.has(tagId)) tagNames.set(tagId, tagName);
    }
    if (log.sleepMinutes > 0 || log.sleepEndAt) {
      sleepMinutes += log.sleepMinutes ?? 0;
      sleepDays++;
    }
    workoutCount += log.workouts?.length ?? 0;
    if (log.checkedInAt) checkInDays++;
    if (log.reflection) {
      if (Number.isFinite(log.reflection.energy)) {
        energySum += log.reflection.energy;
        energyCount++;
      }
      if (highlights && log.reflection.highlight?.trim()) {
        highlights.push({
          dateKey: day,
          energy: log.reflection.energy,
          text: log.reflection.highlight.trim(),
        });
      }
    }
  }

  let topFocusTag = null;
  let topMinutes = 0;
  for (const [id, minutes] of tagMinutes) {
    if (minutes > topMinutes) {
      topFocusTag = tagNames.get(id) ?? id;
      topMinutes = minutes;
    }
  }
  return {
    focusMinutes,
    topFocusTag,
    avgSleepMinutes: sleepDays ? Math.round(sleepMinutes / sleepDays) : 0,
    workoutCount,
    checkInDays,
    avgEnergy: energyCount
      ? Math.round((energySum / energyCount) * 10) / 10
      : 0,
  };
}

function countCompletedDeadlines(deadlines = [], includesDate) {
  return deadlines.filter(
    (entry) => entry.completed && entry.completedAt &&
      includesDate(formatDateKey(new Date(entry.completedAt))),
  ).length;
}

export function computeWeeklySummary(state, todayKey, now = new Date()) {
  const highlights = [];
  const activity = summarizeLogs(state, getLastNDaysKeys(7, todayKey), highlights);
  highlights.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  const anchorDate = now instanceof Date ? now : new Date(now);
  const resetHour = state?.settings?.resetHour ?? 4;
  const calendarTodayKey =
    !Number.isNaN(anchorDate.getTime()) &&
    getLogicalDateKey(anchorDate, resetHour) === todayKey
      ? formatDateKey(anchorDate)
      : todayKey;
  const calendarDays = new Set(getLastNDaysKeys(7, calendarTodayKey));
  let weeklyExpense = 0;
  let weeklyIncome = 0;
  for (const entry of state.transactions ?? []) {
    if (!calendarDays.has(entry.dateKey)) continue;
    if (entry.type === "expense") weeklyExpense += entry.amount;
    if (entry.type === "income") weeklyIncome += entry.amount;
  }
  const budget = state.settings?.weeklyBudget ?? 500000;
  const budgetPeriodDays = state.settings?.budgetPeriodDays ?? 7;
  return {
    ...activity,
    weeklyExpense,
    weeklyIncome,
    weeklyBudget: Math.round((budget / budgetPeriodDays) * 7),
    completedDeadlines: countCompletedDeadlines(state.deadlines, (day) => calendarDays.has(day)),
    highlights,
  };
}

export function computeMonthlySummary(state, monthKey) {
  const finance = computeMonthlyFinanceSummary(state.transactions, monthKey);
  const inMonth = (day) => day.startsWith(finance.monthKey);
  const days = Object.keys(state.dailyLogs ?? {}).filter(inMonth).sort();
  return {
    monthKey: finance.monthKey,
    prevMonthKey: finance.prevMonthKey,
    ...summarizeLogs(state, days),
    completedDeadlines: countCompletedDeadlines(state.deadlines, inMonth),
    monthlyExpense: finance.expense,
    monthlyIncome: finance.income,
    prevMonthlyExpense: finance.prevExpense,
    expenseDeltaPercent: finance.expenseDeltaPercent,
  };
}
