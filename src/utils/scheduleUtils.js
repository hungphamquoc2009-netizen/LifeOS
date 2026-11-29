import {
  addDaysToKey,
  diffDaysBetweenKeys,
  formatDateKey,
  parseDateKey,
} from "./dateUtils.js";

export function isDateKey(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    formatDateKey(parseDateKey(value)) === value
  );
}

export function occursOnDate(plan, dateKey) {
  if (!isDateKey(dateKey) || !isDateKey(plan.date) || dateKey < plan.date)
    return false;
  if (plan.repeat === "daily") return true;
  if (plan.repeat === "weekly")
    return parseDateKey(plan.date).getDay() === parseDateKey(dateKey).getDay();
  if (plan.repeat === "monthly") return plan.date.slice(8) === dateKey.slice(8);
  return plan.date === dateKey;
}

export function isRecurringFrequency(repeat) {
  return ["daily", "weekly", "monthly"].includes(repeat);
}

export function isPlanCompletedOn(plan, dateKey) {
  if (isRecurringFrequency(plan.repeat))
    return Boolean(plan.completedDates?.includes(dateKey));
  return Boolean(plan.completed);
}

export function getPlansForDate(plans, dateKey) {
  return plans
    .filter((plan) => occursOnDate(plan, dateKey))
    .sort((a, b) => {
      // Match the agenda: timed entries first, then all-day entries by title.
      if (a.startTime && b.startTime)
        return a.startTime.localeCompare(b.startTime);
      if (a.startTime) return -1;
      if (b.startTime) return 1;
      return a.title.localeCompare(b.title);
    });
}

export function isBirthdayDate({ month, day }) {
  const monthLengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return (
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12 &&
    Number.isInteger(day) &&
    day >= 1 &&
    day <= monthLengths[month - 1]
  );
}

export function daysUntilBirthday(birthday, todayKey) {
  if (!isBirthdayDate(birthday) || !isDateKey(todayKey)) return null;
  const { month, day } = birthday;
  // A February 29 birthday recurs on the next actual leap day.
  for (let year = Number(todayKey.slice(0, 4)); year <= 9999; year++) {
    const date = new Date(year, month - 1, day, 12);
    const key = formatDateKey(date);
    if (date.getDate() === day && key >= todayKey)
      return diffDaysBetweenKeys(todayKey, key);
  }
  return null;
}

export function getChoreStatus(chore, todayKey) {
  const nextDueDate = chore.lastDoneDate
    ? addDaysToKey(chore.lastDoneDate, chore.intervalDays)
    : todayKey;
  const daysRemaining = diffDaysBetweenKeys(todayKey, nextDueDate);
  return { nextDueDate, daysRemaining, isDue: daysRemaining <= 0 };
}
