import { addDaysToKey, diffDaysBetweenKeys } from "../utils/dateUtils.js";
import { createEmptyDailyLog } from "../utils/seedData.js";
import { STREAK_MIN_FOCUS_MINUTES } from "../utils/gameMath.js";

export function logFor(state, day) {
  return (state.dailyLogs[day] ??= createEmptyDailyLog());
}
export function qualifies(log) {
  return Boolean(
    log &&
    (log.completedHabitIds.length ||
      log.focusMinutes >= STREAK_MIN_FOCUS_MINUTES),
  );
}
export function advanceDay(state, day, notices) {
  const p = state.profile;
  logFor(state, day);
  if (p.lastEvaluatedDate === day) return;
  const gap = p.lastQualifiedDate
    ? diffDaysBetweenKeys(p.lastQualifiedDate, day)
    : 0;
  if (p.currentStreak && gap >= 2) {
    if (gap === 2 && p.streakFreezes > 0) {
      p.streakFreezes--;
      p.lastQualifiedDate = addDaysToKey(day, -1);
      logFor(state, p.lastQualifiedDate).protected = true;
      notices.push({
        message: "Đã dùng 1 Khiên để giữ chuỗi " + p.currentStreak + " ngày.",
        type: "info",
      });
    } else {
      notices.push({
        message: "Chuỗi " + p.currentStreak + " ngày đã kết thúc.",
        type: "warning",
      });
      p.currentStreak = 0;
    }
  }
  p.lastEvaluatedDate = day;
}
export function updateQualification(state, day, wasQualified) {
  const log = logFor(state, day);
  const active = qualifies(log);
  if (active === wasQualified) return;
  const p = state.profile;
  const yesterday = addDaysToKey(day, -1);
  if (active && p.lastQualifiedDate !== day) {
    log.streakBefore = {
      currentStreak: p.currentStreak,
      longestStreak: p.longestStreak,
      lastQualifiedDate: p.lastQualifiedDate,
    };
    p.currentStreak =
      p.lastQualifiedDate === yesterday ? p.currentStreak + 1 : 1;
    p.longestStreak = Math.max(p.longestStreak, p.currentStreak);
    p.lastQualifiedDate = day;
  } else if (!active && p.lastQualifiedDate === day) {
    if (log.streakBefore) {
      const before = log.streakBefore;
      p.currentStreak = before.currentStreak;
      p.longestStreak = before.longestStreak;
      p.lastQualifiedDate = before.lastQualifiedDate;
      delete log.streakBefore;
      return;
    }
    p.currentStreak =
      qualifies(state.dailyLogs[yesterday]) ||
      state.dailyLogs[yesterday]?.protected ||
      p.currentStreak > 1
        ? Math.max(0, p.currentStreak - 1)
        : 0;
    p.lastQualifiedDate = p.currentStreak ? yesterday : null;
  }
}
export function award(state, day, stat, xp, coins) {
  const log = logFor(state, day);
  state.profile.totalXp = Math.max(0, state.profile.totalXp + xp);
  state.profile.coins = Math.max(0, state.profile.coins + coins);
  state.stats[stat] = Math.max(0, state.stats[stat] + xp);
  log.xpEarned = Math.max(0, log.xpEarned + xp);
  log.coinsEarned = Math.max(0, log.coinsEarned + coins);
}
export function habitStreak(state, day, id) {
  let streak = 0;
  let cursor = state.dailyLogs[day]?.completedHabitIds.includes(id)
    ? day
    : addDaysToKey(day, -1);
  while (state.dailyLogs[cursor]?.completedHabitIds.includes(id)) {
    streak++;
    cursor = addDaysToKey(cursor, -1);
  }
  return streak;
}
