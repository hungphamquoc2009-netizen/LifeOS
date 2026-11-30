import { addDaysToKey, formatDateKey } from "./dateUtils.js";
import { BEDTIME_STEPS } from "./seedData.js";

export const ABORT_REASONS = [
  "Lướt điện thoại",
  "Mất tập trung",
  "Việc đột xuất",
  "Mệt / Quá sức",
];

export function getYesterdayCarryovers(state, todayKey) {
  const sourceDate = addDaysToKey(todayKey, -1);
  const commitments = state.dailyLogs?.[sourceDate]?.commitments || [];
  const asCarryover = (kind, item) => ({
    kind,
    id: item.id,
    title: item.title,
    sourceDate,
    carriedDays: item.carriedDays || 0,
  });
  return [
    ...commitments
      .filter((item) => item.status === "pending")
      .map((item) => asCarryover("commitment", item)),
    ...(state.schedulePlans || [])
      .filter(
        (plan) =>
          plan.repeat === "none" && !plan.completed && plan.date === sourceDate,
      )
      .map((plan) => asCarryover("plan", plan)),
  ];
}

export function computeDailyDiscipline(state, dateKey, todayKey = "") {
  const log = state.dailyLogs?.[dateKey];
  const commitments = log?.commitments || [];
  const commitmentsDone = commitments.filter(
    (item) => item.status === "done",
  ).length;
  const commitmentsTotal = commitments.length;
  const commitmentsLocked = log?.commitmentsLocked === true;
  const focusMinutes = log?.focusMinutes || 0;
  const { focusTarget, sleepCurfewHour, dailyBudget } = log?.disciplineTargets ?? {
    focusTarget: state.settings?.dailyFocusTargetMinutes ?? 90,
    sleepCurfewHour: state.settings?.sleepCurfewHour ?? 23,
    dailyBudget: Math.max(
      1,
      Math.round(
        (state.settings?.weeklyBudget ?? 500000) /
          (state.settings?.budgetPeriodDays ?? 7),
      ),
    ),
  };
  const allBedtimeStepsDone = Object.keys(BEDTIME_STEPS).every(
    (step) => log?.bedtimeChecklist?.[step] === true,
  );
  const sleepStart = log?.sleepStartAt ? new Date(log.sleepStartAt) : null;
  const sleepHour = sleepStart?.getHours();
  const curfewMet =
    allBedtimeStepsDone ||
    (typeof log?.sleepCurfewMet === "boolean"
      ? log.sleepCurfewMet
      : sleepHour >= 18 &&
        sleepHour < sleepCurfewHour &&
        formatDateKey(sleepStart) === dateKey);
  const abortCount = log?.abortedFocusSessions?.length || 0;
  const dailyExpense = (state.transactions || []).reduce(
    (sum, tx) =>
      tx.dateKey === dateKey && tx.type === "expense" ? sum + tx.amount : sum,
    0,
  );

  const breakdown = {
    commitments:
      commitmentsLocked && commitmentsTotal
        ? Math.round((40 * commitmentsDone) / commitmentsTotal)
        : 0,
    focus: Math.min(25, Math.round((focusMinutes / focusTarget) * 25)),
    curfew: curfewMet ? 20 : 0,
    clean: Math.max(
      0,
      15 - 5 * abortCount - (dailyExpense > dailyBudget ? 5 : 0),
    ),
  };
  const score = Object.values(breakdown).reduce(
    (sum, points) => sum + points,
    0,
  );
  const passed = score >= 70;
  const inProgress = Boolean(todayKey) && dateKey === todayKey;
  return {
    score,
    passed,
    status: passed ? "passed" : inProgress ? "in_progress" : "missed",
    breakdown,
    stats: {
      commitmentsDone,
      commitmentsTotal,
      commitmentsLocked,
      focusMinutes,
      focusTarget,
      curfewMet,
      abortCount,
      dailyExpense,
      dailyBudget,
    },
  };
}

export function computeDisciplineOverview(state, dateKeys) {
  let totalScore = 0;
  let evaluatedDays = 0;
  let passedDays = 0;
  let totalAborts = 0;
  const reasons = new Map();
  for (const dateKey of new Set(dateKeys)) {
    const { score, passed, stats } = computeDailyDiscipline(state, dateKey);
    if (!score && !stats.commitmentsTotal && !stats.abortCount) continue;
    evaluatedDays++;
    totalScore += score;
    if (passed) passedDays++;
    totalAborts += stats.abortCount;
    for (const { reason } of state.dailyLogs?.[dateKey]?.abortedFocusSessions ||
      []) {
      reasons.set(reason, (reasons.get(reason) || 0) + 1);
    }
  }
  return {
    avgScore: evaluatedDays ? Math.round(totalScore / evaluatedDays) : 0,
    evaluatedDays,
    passedDays,
    totalAborts,
    topAbortReasons: [...reasons]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
  };
}
