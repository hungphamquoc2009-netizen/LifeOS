import {
  DAILY_CHECK_IN_REWARD,
  DAILY_REVIEW_REWARD,
  DAILY_WATER_REWARD,
  DIFFICULTY_REWARDS,
  getHabitReward,
  getTaskReward,
} from "../utils/gameMath.js";

// V1 tasks were immutable. Habits could change difficulty and stat after completion.
// Recover a habit award only when the recorded totals identify it unambiguously.
export function migrateAwards(day, log, habits, tasks, stats) {
  for (const id of log.completedTaskIds) {
    if (log.taskAwards[id]) continue;
    const task = tasks.find((item) => item.id === id);
    if (!task) continue;
    const { xp, coins } = getTaskReward(task.difficulty);
    log.taskAwards[id] = { day, title: task.title, stat: task.stat, xp, coins };
  }
  const missing = log.completedHabitIds.filter((id) => !log.habitAwards[id]);
  if (!missing.length) return;
  const accounted = [
    ...log.focusSessions,
    ...Object.values(log.taskAwards),
    ...Object.values(log.habitAwards),
  ];
  if (log.review) accounted.push(DAILY_REVIEW_REWARD);
  if (log.checkedInAt) accounted.push(DAILY_CHECK_IN_REWARD);
  if (log.waterRewarded) accounted.push(DAILY_WATER_REWARD);
  const xp =
    log.xpEarned - accounted.reduce((total, entry) => total + entry.xp, 0);
  const coins =
    log.coinsEarned -
    accounted.reduce((total, entry) => total + entry.coins, 0);
  const possibleStats = ["INT", "DIS", "STR"].filter(
    (stat) => stats[stat] >= xp,
  );
  const exact =
    missing.length === 1 &&
    possibleStats.length === 1 &&
    log.completedTaskIds.every((id) => log.taskAwards[id]) &&
    log.focusMinutes ===
      log.focusSessions.reduce((sum, session) => sum + session.minutes, 0) &&
    Object.values(DIFFICULTY_REWARDS).some(
      (r) => r.xp === xp && r.coins === coins,
    );
  for (const id of missing) {
    const habit = habits.find((item) => item.id === id);
    if (!habit) continue;
    if (exact) {
      log.habitAwards[id] = {
        day,
        title: habit.title,
        stat: possibleStats[0],
        xp,
        coins,
      };
    } else {
      const current = getHabitReward(habit.difficulty);
      log.habitAwards[id] = {
        day,
        title: habit.title,
        stat: habit.stat,
        xp: current.xp,
        coins: current.coins,
        unverifiedLegacy: true,
      };
    }
  }
}
