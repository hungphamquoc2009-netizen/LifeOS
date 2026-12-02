import { migrateAwards } from "./migrateAwards.js";
import { IELTS_SKILL_IDS } from "../utils/ieltsStats.js";
import {
  createInitialState,
  createEmptyDailyLog,
} from "../utils/seedData.js";
import { createFixedTimetable12A10 } from "../utils/timetable12A10.js";
import {
  isBirthdayDate,
  isDateKey as day,
  isRecurringFrequency,
} from "../utils/scheduleUtils.js";

function requireValue(ok, field) {
  if (!ok) throw new Error(`Dữ liệu không hợp lệ ở mục ${field}.`);
}
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const number = (v) => Number.isSafeInteger(v) && v >= 0;
const string = (v) => typeof v === "string";
export const nonBlankText = (v) => string(v) && Boolean(v.trim());
export const isPositiveInteger = (v) => number(v) && v > 0;
export const isBudgetPeriodDays = (v) => isPositiveInteger(v) && v <= 3650;
export const isDailyFocusTarget = (v) => number(v) && v >= 15 && v <= 600;
export const isIeltsWeeklyGoal = (v) => Number.isInteger(v) && v >= 1 && v <= 7;
export const isIeltsTargetBand = (v) =>
  typeof v === "number" && Number.isFinite(v) &&
  v >= 4 && v <= 9 && Math.round(v * 2) === v * 2;
export const isSleepCurfewHour = (v) => number(v) && v >= 20 && v <= 23;
export const isReminderLeadMinutes = (v) => number(v) && v <= 120;
export const isWaterGoal = isPositiveInteger;
export const isTheme = (v) => ["dark", "light", "system"].includes(v);
export const isHexHash = (v) => string(v) && /^[a-f0-9]{16,128}$/i.test(v);
const isScoreNumber = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isPositiveScore = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
const id = (v) =>
  string(v) && v.trim() && !(v in Object.prototype) && v !== "prototype";
const dateTime = (v) => string(v) && Number.isFinite(Date.parse(v));
const isoTimestamp = (v) =>
  dateTime(v) &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(v);
const nullable = (predicate) => (v) => v === null || predicate(v);
const stat = (v) => ["STR", "DIS", "INT"].includes(v);
const bool = (v) => typeof v === "boolean";
const timestamp = (v) =>
  isoTimestamp(v) &&
  day(v.slice(0, 10)) &&
  /T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d/.test(v);
const color = (v) => string(v) && /^#[a-f\d]{6}$/i.test(v);
const countdownFields = {
  title: nonBlankText,
  targetDate: day,
  createdAt: (value) => value === undefined || day(value),
  pinned: bool,
};
export const isCountdown = (item) =>
  record(item) &&
  Object.entries(countdownFields).every(([key, test]) => test(item[key]));

function fields(value, rules, label) {
  requireValue(record(value), label);
  for (const [key, test] of Object.entries(rules))
    requireValue(test(value[key]), label + "." + key);
}
function normalizeBankTxIds(value, label) {
  requireValue(Array.isArray(value) && value.every(string), label);
  return [...new Set(value.map((id) => id.trim()).filter(Boolean))];
}
function rows(array, rules, name, defaults = {}) {
  requireValue(Array.isArray(array), name);
  const seen = new Set();
  return array.map((row, i) => {
    requireValue(record(row), name);
    // Preserve the serialized field order so a read-only sync doesn't rewrite the snapshot.
    const item = { ...row };
    for (const [key, value] of Object.entries(defaults)) {
      if (!Object.hasOwn(item, key)) item[key] = structuredClone(value);
    }
    fields(item, { id, ...rules }, name + "[" + i + "]");
    requireValue(!seen.has(item.id), name + ".id");
    seen.add(item.id);
    return item;
  });
}

const clockTime = (v) => string(v) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const optionalClockTime = (v) => v === "" || clockTime(v);
const scheduleCategory = (v) =>
  ["study", "work", "personal", "health", "other"].includes(v);
export const schedulePlanDefaults = {
  startTime: "",
  endTime: "",
  category: "personal",
  location: "",
  note: "",
  completed: false,
  repeat: "none",
  completedDates: [],
  carriedDays: 0,
};
const schedulePlanFields = {
  title: nonBlankText,
  date: day,
  startTime: optionalClockTime,
  endTime: optionalClockTime,
  category: scheduleCategory,
  location: string,
  note: string,
  completed: bool,
  carriedDays: number,
  repeat: (repeat) => repeat === "none" || isRecurringFrequency(repeat),
  completedDates: (v) =>
    Array.isArray(v) && v.every(day) && new Set(v).size === v.length,
};
export function isSchedulePlan(plan) {
  if (!record(plan)) return false;
  const candidate = { repeat: "none", completedDates: [], carriedDays: 0, ...plan };
  if (
    !Object.entries(schedulePlanFields).every(([key, test]) =>
      test(candidate[key]),
    )
  ) {
    return false;
  }
  if (plan.endTime && !plan.startTime) return false;
  if (plan.startTime && plan.endTime && plan.startTime >= plan.endTime) {
    return false;
  }
  return true;
}
const oneOf =
  (...values) =>
  (value) =>
    values.includes(value);
const webUrl = (value) =>
  value === "" ||
  (string(value) && /^https?:\/\/[^\s]+$/i.test(value) && URL.canParse(value));

function isSubtaskList(items) {
  if (!Array.isArray(items)) return false;
  const seen = new Set();
  for (const item of items) {
    if (
      !record(item) ||
      !id(item.id) ||
      seen.has(item.id) ||
      !nonBlankText(item.text) ||
      !bool(item.done)
    ) return false;
    seen.add(item.id);
  }
  return true;
}

// Actions and backup imports use the same field definitions.
export const entrySchemas = {
  deadlines: {
    defaults: {
      priority: "medium",
      subject: "",
      note: "",
      completed: false,
      completedAt: null,
      subtasks: [],
    },
    fields: {
      title: nonBlankText,
      dueDate: day,
      priority: oneOf("low", "medium", "high"),
      subject: string,
      note: string,
      completed: bool,
      completedAt: nullable(timestamp),
      subtasks: isSubtaskList,
    },
  },
  workouts: {
    fields: {
      name: nonBlankText,
      value: isPositiveInteger,
      unit: (v) => nonBlankText(v) && v.trim().length <= 20,
      loggedAt: timestamp,
    },
  },
  transactions: {
    defaults: { account: "cash" },
    fields: {
      type: oneOf("expense", "income"),
      amount: isPositiveInteger,
      category: oneOf(
        "transport",
        "study",
        "entertainment",
        "shopping",
        "bills",
        "other",
      ),
      title: nonBlankText,
      account: oneOf("cash", "bank"),
      dateKey: day,
      createdAt: timestamp,
    },
  },
  debts: {
    defaults: { note: "", settled: false, settledAt: null },
    fields: {
      direction: oneOf("lent", "borrowed"),
      person: nonBlankText,
      amount: isPositiveInteger,
      note: string,
      dateKey: day,
      settled: bool,
      settledAt: nullable(timestamp),
    },
  },
  savingsGoals: {
    defaults: { savedAmount: 0, note: "" },
    fields: {
      title: nonBlankText,
      targetAmount: isPositiveInteger,
      savedAmount: number,
      note: string,
    },
  },
  recurringChores: {
    defaults: { lastDoneDate: null, note: "" },
    fields: {
      title: nonBlankText,
      intervalDays: isPositiveInteger,
      lastDoneDate: nullable(day),
      note: string,
    },
  },
  birthdays: {
    defaults: { note: "" },
    fields: {
      name: nonBlankText,
      month: (v) => isPositiveInteger(v) && v <= 12,
      day: (v) => isPositiveInteger(v) && v <= 31,
      note: string,
    },
    validate: isBirthdayDate,
  },
  vaultNotes: {
    defaults: { content: "", url: "", tag: "other", pinned: false },
    fields: {
      title: nonBlankText,
      content: string,
      url: webUrl,
      tag: oneOf("study", "idea", "watch", "doc", "other"),
      pinned: bool,
      updatedAt: timestamp,
    },
  },
  examLogs: {
    defaults: { mistakeNote: "" },
    fields: {
      subject: nonBlankText,
      title: nonBlankText,
      score: isScoreNumber,
      maxScore: isPositiveScore,
      dateKey: day,
      mistakeNote: string,
    },
    validate: (item) => item.score <= item.maxScore,
  },
};

export function normalizePrepLists(value, label = "prepLists") {
  const lists = rows(value, { title: nonBlankText }, label);
  return lists.map((list, i) => {
    const items = rows(
      list.items,
      { text: nonBlankText, done: bool },
      `${label}[${i}].items`,
      { done: false },
    );
    return { ...list, items };
  });
}

function normalizeEntries(name, value, label = name) {
  const schema = entrySchemas[name];
  const entries = rows(value, schema.fields, label, schema.defaults);
  if (schema.validate) requireValue(entries.every(schema.validate), label);
  return entries;
}

function normalizeLog(value, key) {
  requireValue(day(key) && record(value), "dailyLogs." + key);
  const emptyLog = createEmptyDailyLog();
  const log = { ...emptyLog, ...value };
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
      checkedInAt: nullable(isoTimestamp),
      sleepMinutes: number,
      sleepStartAt: nullable(timestamp),
      sleepEndAt: nullable(timestamp),
      sleepCurfewMet: nullable(bool),
      waterCups: number,
      waterRewarded: bool,
      commitmentsLocked: bool,
    },
    key,
  );
  if (log.disciplineTargets !== null)
    fields(
      log.disciplineTargets,
      {
        focusTarget: isDailyFocusTarget,
        sleepCurfewHour: isSleepCurfewHour,
        dailyBudget: isPositiveInteger,
      },
      key + ".disciplineTargets",
    );
  log.workouts = normalizeEntries("workouts", log.workouts, key + ".workouts");
  if (log.ielts !== null) {
    requireValue(record(log.ielts), key + ".ielts");
    log.ielts = { ...log.ielts };
    if (!Object.hasOwn(log.ielts, "source")) log.ielts.source = "manual";
    fields(log.ielts, {
      skills: (items) => ids(items) && items.every((item) => IELTS_SKILL_IDS.includes(item)),
      note: string,
      source: oneOf("manual", "auto"),
      loggedAt: timestamp,
    }, key + ".ielts");
  }
  requireValue(Array.isArray(log.commitments) && log.commitments.length <= 3, key + ".commitments");
  log.commitments = rows(log.commitments, {
    title: nonBlankText,
    status: oneOf("pending", "done", "failed"),
    failReason: string,
    carriedDays: number,
  }, key + ".commitments");
  log.abortedFocusSessions = rows(log.abortedFocusSessions, {
    tagId: id,
    tagName: string,
    minutesElapsed: number,
    plannedMinutes: number,
    mode: oneOf("countdown", "stopwatch"),
    reason: nonBlankText,
    abortedAt: timestamp,
  }, key + ".abortedFocusSessions");
  log.droppedTasks = rows(log.droppedTasks, {
    title: nonBlankText,
    sourceDate: day,
    reason: nonBlankText,
    droppedAt: timestamp,
  }, key + ".droppedTasks");
  for (const name of ["supplements", "bedtimeChecklist"]) {
    const defaults = emptyLog[name];
    requireValue(record(log[name]), key + "." + name);
    log[name] = { ...defaults, ...log[name] };
    fields(
      log[name],
      Object.fromEntries(Object.keys(defaults).map((item) => [item, bool])),
      key + "." + name,
    );
  }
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
  if (log.reflection !== null)
    fields(
      log.reflection,
      {
        energy: (v) => number(v) && v >= 1 && v <= 5,
        highlight: string,
        savedAt: timestamp,
      },
      key + ".reflection",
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
    if (session.deadlineId !== undefined && session.deadlineId !== null)
      requireValue(id(session.deadlineId), "deadlineId");
  }
  return log;
}
export function normalizeBackup(input, today, calendarDate = today) {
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
  const walletBalances = input.walletBalances === undefined
    ? seed.walletBalances
    : input.walletBalances;
  fields(walletBalances, { cash: number, bank: number }, "walletBalances");
  const syncedBankTxIds = normalizeBankTxIds(
    input.syncedBankTxIds === undefined ? seed.syncedBankTxIds : input.syncedBankTxIds,
    "syncedBankTxIds",
  );
  const deletedBankTxIds = normalizeBankTxIds(
    input.deletedBankTxIds === undefined ? seed.deletedBankTxIds : input.deletedBankTxIds,
    "deletedBankTxIds",
  );
  const lastBankSyncAt = input.lastBankSyncAt ?? seed.lastBankSyncAt;
  requireValue(nullable(isoTimestamp)(lastBankSyncAt), "lastBankSyncAt");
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
      sleepingSince: nullable(timestamp),
    },
    "profile",
  );
  fields(
    settings,
    {
      resetHour: (h) => number(h) && h <= 6,
      soundEnabled: bool,
      strictMode: bool,
      dailyFocusTargetMinutes: isDailyFocusTarget,
      ieltsWeeklyGoal: isIeltsWeeklyGoal,
      ieltsTargetBand: isIeltsTargetBand,
      ieltsExamDate: nullable(day),
      sleepCurfewHour: isSleepCurfewHour,
      notificationsEnabled: bool,
      reminderLeadMinutes: isReminderLeadMinutes,
      minimumViableMode: bool,
      waterGoal: isWaterGoal,
      weeklyBudget: isPositiveInteger,
      budgetPeriodDays: isBudgetPeriodDays,
      budgetConfigured: bool,
      lastExportedAt: nullable(timestamp),
      vaultPinHash: nullable(isHexHash),
      theme: isTheme,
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
    walletBalances: { cash: walletBalances.cash, bank: walletBalances.bank },
    syncedBankTxIds,
    deletedBankTxIds,
    lastBankSyncAt,
    ...Object.fromEntries(
      Object.keys(entrySchemas)
        .filter((name) => name !== "workouts")
        .map((name) => [
          name,
          normalizeEntries(
            name,
            input[name] === undefined ? seed[name] : input[name],
          ),
        ]),
    ),
    countdowns: rows(
      input.countdowns === undefined ? seed.countdowns : input.countdowns,
      countdownFields,
      "countdowns",
      { createdAt: calendarDate },
    ),
    quickNotes: rows(
      input.quickNotes === undefined ? seed.quickNotes : input.quickNotes,
      { text: nonBlankText },
      "quickNotes",
    ),
    schedulePlans: (() => {
      const plans = rows(
        input.schedulePlans === undefined
          ? seed.schedulePlans
          : input.schedulePlans,
        schedulePlanFields,
        "schedulePlans",
        schedulePlanDefaults,
      );
      requireValue(plans.every(isSchedulePlan), "schedulePlans");
      return plans;
    })(),
    timetable: createFixedTimetable12A10(),
    prepLists: normalizePrepLists(
      input.prepLists === undefined ? seed.prepLists : input.prepLists,
    ),
    dailyLogs,
  };
}
export function parseBackup(text, today, calendarDate = today) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Tệp không phải JSON hợp lệ.");
  }
  return normalizeBackup(data, today, calendarDate);
}
