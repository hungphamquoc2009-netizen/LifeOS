import { getLastNDaysKeys } from "./dateUtils.js";

export function normalizeWorkoutKey(name, unit) {
  return `${String(name || "").trim().toLowerCase()}::${String(unit || "").trim().toLowerCase()}`;
}

export function getWorkoutRecords(dailyLogs = {}) {
  const records = new Map();
  const sortedDays = Object.keys(dailyLogs).sort();

  for (const dateKey of sortedDays) {
    const workouts = dailyLogs[dateKey]?.workouts || [];
    for (const item of workouts) {
      const key = normalizeWorkoutKey(item.name, item.unit);
      if (!key || key === "::") continue;
      const prev = records.get(key);
      if (!prev || item.value > prev.maxValue) {
        records.set(key, {
          key,
          name: item.name,
          unit: item.unit,
          maxValue: item.value,
          dateKey,
          count: (prev?.count || 0) + 1,
        });
      } else {
        prev.count += 1;
      }
    }
  }

  return [...records.values()].sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey) || b.maxValue - a.maxValue,
  );
}

export function getWorkoutHeatmap(dailyLogs = {}, todayKey, weeks = 12) {
  const safeWeeks = Math.max(1, Number(weeks) || 12);
  const totalDays = safeWeeks * 7;
  const keys = getLastNDaysKeys(totalDays, todayKey);
  const days = keys.map((dateKey) => ({
    dateKey,
    count: dailyLogs[dateKey]?.workouts?.length ?? 0,
  }));
  const columns = [];
  for (let i = 0; i < days.length; i += 7) {
    columns.push(days.slice(i, i + 7));
  }
  const activeDays = days.filter((d) => d.count > 0).length;
  const totalWorkouts = days.reduce((sum, d) => sum + d.count, 0);
  return { days, columns, activeDays, totalWorkouts };
}
