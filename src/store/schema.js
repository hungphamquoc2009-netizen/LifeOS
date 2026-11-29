import { migrateAwards } from "./migrateAwards.js";
import { createInitialState, createEmptyDailyLog } from "../utils/seedData.js";
import { formatDateKey, parseDateKey } from "../utils/dateUtils.js";

function requireValue(ok, field) {
  if (!ok) throw new Error(`Dữ liệu không hợp lệ ở mục ${field}.`);
}
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const number = (v) => Number.isSafeInteger(v) && v >= 0;
const string = (v) => typeof v === "string";
const id = (v) =>
  string(v) && v.trim() && !(v in Object.prototype) && v !== "prototype";
const day = (v) =>
  string(v) &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  formatDateKey(parseDateKey(v)) === v;
const dateTime = (v) => string(v) && Number.isFinite(Date.parse(v));
const nullable = (predicate) => (v) => v === null || predicate(v);
const stat = (v) => ["STR", "DIS", "INT"].includes(v);
const bool = (v) => typeof v === "boolean";
const color = (v) => string(v) && /^#[a-f\d]{6}$/i.test(v);

function fields(value, rules, label) {
  requireValue(record(value), label);
  for (const [key, test] of Object.entries(rules))
    requireValue(test(value[key]), label + "." + key);
}
function rows(array, rules, name, defaults = {}) {
  requireValue(Array.isArray(array), name);
  const seen = new Set();
  return array.map((row, i) => {
    requireValue(record(row), name);
    const item = { ...defaults, ...row };
    fields(item, { id, ...rules }, name + "[" + i + "]");
    requireValue(!seen.has(item.id), name + ".id");
    seen.add(item.id);
    return item;
  });
}
function normalizeLog(value, key) {
  requireValue(day(key) && record(value), "dailyLogs." + key);
  const log = { ...createEmptyDailyLog(), ...value };
  const ids = (arr) =>
    Array.isArray(arr) && arr.every(id) && new Set(arr).size === arr.length;
  fields(
    log,
    {
      completedHabitIds: ids,
      completedTaskIds: ids,
      xpEarned: number,
      coinsEarned: number,
      focusMinutes: number,
      focusByTag: record,
    },
    key,
  );
  for (const [tag, minutes] of Object.entries(log.focusByTag))
    requireValue(id(tag) && number(minutes), key + ".focusByTag");
  log.focusSessions = rows(
    log.focusSessions,
    {
      tagId: id,
      minutes: number,
      isComplete: bool,
      xp: number,
      coins: number,
      completedAt: dateTime,
    },
    key + ".focusSessions",
  );
  if (log.review !== null)
    fields(
      log.review,
      {
        mood: (v) => number(v) && v >= 1 && v <= 10,
        highlight: string,
        improvement: string,
      },
      key + ".review",
    );
  for (const keyName of ["habitAwards", "taskAwards"]) {
    requireValue(record(log[keyName]), keyName);
    for (const [itemId, receipt] of Object.entries(log[keyName])) {
      requireValue(id(itemId), keyName);
      fields(
        receipt,
        {
          title: string,
          stat,
          day: (d) => d === key,
          xp: number,
          coins: number,
        },
        keyName,
      );
    }
  }
  if (log.streakBefore !== undefined)
    fields(
      log.streakBefore,
      {
        currentStreak: number,
        longestStreak: number,
        lastQualifiedDate: nullable(day),
      },
      "streakBefore",
    );
  if (log.protected !== undefined)
    requireValue(bool(log.protected), "protected");
  for (const session of log.focusSessions) {
    if (session.tagName !== undefined)
      requireValue(string(session.tagName), "tagName");
    if (session.color !== undefined)
      requireValue(color(session.color), "color");
  }
  return log;
}
export function normalizeBackup(input, today) {
  requireValue(
    record(input) && [undefined, 1, 2].includes(input.version),
    "phiên bản",
  );
  for (const key of ["profile", "stats", "dailyLogs"])
    requireValue(record(input[key]), key);
  requireValue(number(input.profile.totalXp), "profile.totalXp");
  fields(input.stats, { INT: number, STR: number, DIS: number }, "stats");
  const seed = createInitialState(today);
  if (input.settings !== undefined)
    requireValue(record(input.settings), "settings");
  const profile = { ...seed.profile, ...input.profile };
  const settings = { ...seed.settings, ...input.settings };
  fields(
    profile,
    {
      name: string,
      totalXp: number,
      coins: number,
      currentStreak: number,
      longestStreak: number,
      streakFreezes: number,
      lastEvaluatedDate: nullable(day),
      lastQualifiedDate: nullable(day),
    },
    "profile",
  );
  fields(
    settings,
    {
      resetHour: (h) => number(h) && h <= 6,
      soundEnabled: bool,
      minimumViableMode: bool,
    },
    "settings",
  );
  const difficulty = (v) => ["easy", "medium", "hard"].includes(v);
  const habits = rows(
    input.habits,
    { title: string, stat, difficulty, isMinimumViable: bool, icon: string },
    "habits",
    { difficulty: "medium", icon: "Sparkles", isMinimumViable: false },
  );
  const tags = rows(input.tags, { name: string, stat, color }, "tags", {
    color: "#3B82F6",
  });
  requireValue(tags.length > 0, "tags");
  const tasks = rows(
    input.tasks === undefined ? [] : input.tasks,
    {
      title: string,
      stat,
      completed: bool,
      completedAt: nullable(dateTime),
      completedDateKey: nullable(day),
      difficulty: (v) => difficulty(v) || v === "default",
    },
    "tasks",
    {
      completedAt: null,
      completedDateKey: null,
      completed: false,
      difficulty: "default",
    },
  );
  const rewards = rows(
    input.rewards === undefined ? [] : input.rewards,
    { title: string, cost: (v) => number(v) && v > 0 },
    "rewards",
  );
  const redemptions = rows(
    input.redemptions === undefined ? [] : input.redemptions,
    { title: string, cost: number, redeemedAt: dateTime, dateKey: day },
    "redemptions",
  );
  const dailyLogs = Object.fromEntries(
    Object.entries(input.dailyLogs).map(([key, log]) => [
      key,
      normalizeLog(log, key),
    ]),
  );
  for (const [day, log] of Object.entries(dailyLogs)) {
    migrateAwards(day, log, habits, tasks, input.stats);
  }
  return {
    version: 2,
    profile,
    settings,
    stats: { ...input.stats },
    habits,
    tags,
    tasks,
    rewards,
    redemptions,
    dailyLogs,
  };
}
export function parseBackup(text, today) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Tệp không phải JSON hợp lệ.");
  }
  return normalizeBackup(data, today);
}
