import { test, vi } from "vitest";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import sepaySyncHandler from "../api/sepay-sync.js";
import { useLifeOSStore } from "../src/hooks/useLifeOSStore.js";
import { fresh, transact, STORAGE_KEY } from "../src/store/storage.js";
import { transition } from "../src/store/actions.js";
import { parseBackup } from "../src/store/schema.js";
import { elapsedAt, remainingAt } from "../src/store/focus.js";
import { createFixedTimetable12A10 } from "../src/utils/timetable12A10.js";
import { ABORT_REASONS, computeDailyDiscipline, computeDisciplineOverview, getYesterdayCarryovers } from "../src/utils/discipline.js";
import {
  buildDailySnapshots,
  buildHistoryCsv,
  buildHistoryTimeline,
  computeHistorySummary,
} from "../src/utils/historyTimeline.js";
import {
  buildTransactionsCsv,
  computeCategoryBreakdown,
  computeMonthlyFinanceSummary,
  downloadTransactionsCsv,
} from "../src/utils/financeStats.js";
import {
  normalizeSePayPayload,
  parseBankNotificationText,
  parseTransactionUrlParams,
} from "../src/utils/bankMessageParser.js";
import {
  hashVaultPin,
  isVaultUnlocked,
  verifyVaultPin,
} from "../src/utils/pinHash.js";
import { getWorkoutHeatmap, getWorkoutRecords } from "../src/utils/workoutStats.js";
import { computeIeltsStats, getIeltsMonthGrid, inferIeltsSkillFromText } from "../src/utils/ieltsStats.js";
import {
  buildScheduleIcs,
  downloadScheduleIcs,
  getExportablePlans,
  getExportableSchedulePlans,
} from "../src/utils/icsExport.js";
import {
  occursOnDate,
  isPlanCompletedOn,
  getPlansForDate,
  daysUntilBirthday,
  getChoreStatus,
} from "../src/utils/scheduleUtils.js";
import { formatDateKey, getLogicalDateKey } from "../src/utils/dateUtils.js";
import { computeMonthlySummary, computeWeeklySummary } from "../src/utils/weeklySummary.js";
import { isWakeLockSupported, requestScreenWakeLock } from "../src/utils/wakeLock.js";
import { getWeatherMiniSummary, isLessonImminentOrActive } from "../src/utils/homePriority.js";
import {
  buildDailyDigestBody,
  buildTodayReminderPreview,
  collectDueReminders,
  getFocusCompletionBody,
} from "../src/utils/notifications.js";

const at = (day, hour = 12, min = 0) => +new Date(2026, 10, day, hour, min);

test("Home prioritizes lessons from the lead boundary up to the end of class", () => {
  const lessons = [{ startTime: "09:00", endTime: "09:45" }];
  const nearLesson = (hour, minute, lead) =>
    isLessonImminentOrActive(lessons, new Date(at(28, hour, minute)), lead);
  assert.equal(nearLesson(8, 15), false);
  assert.equal(nearLesson(8, 15, 45), true);
  assert.equal(nearLesson(8, 30), true);
  assert.equal(nearLesson(8, 40), true);
  assert.equal(nearLesson(9, 0, 0), true);
  assert.equal(nearLesson(9, 20), true);
  assert.equal(nearLesson(9, 45), false);
  assert.equal(nearLesson(10, 0), false);
});

test("Home ignores empty lessons and invalid time ranges", () => {
  const now = new Date(at(28, 9));
  const invalid = [
    null,
    { startTime: "08:60", endTime: "10:00" },
    { startTime: "09:00", endTime: "24:30" },
    { startTime: "09:10", endTime: "09:05" },
    { startTime: "09:10" },
  ];
  assert.equal(isLessonImminentOrActive([], now), false);
  assert.equal(isLessonImminentOrActive(invalid, now), false);
  assert.equal(isLessonImminentOrActive([...invalid, { startTime: "09:00", endTime: "10:00" }], now), true);
});

test("Home weather summary shows the rounded temperature and the first rain window", () => {
  assert.equal(getWeatherMiniSummary({ current: { temperature_2m: 23.8 } }), "24°C · Khô ráo");
  assert.equal(getWeatherMiniSummary({ current: { temperature_2m: 0 } }), "0°C · Khô ráo");
  assert.equal(getWeatherMiniSummary({ current: { temperature_2m: 22 } }, [
    { start: "16:00", end: "18:00", probability: 60 },
    { start: "20:00", end: "21:00", probability: 90 },
  ]), "22°C · Mưa lúc 16:00–18:00");
  assert.equal(getWeatherMiniSummary(null), null);
  for (const temperature_2m of [undefined, null, NaN, Infinity, "22"]) {
    assert.equal(getWeatherMiniSummary({ current: { temperature_2m } }), null);
  }
});

function scenario(now = at(28), seed) {
  let tail = Promise.resolve();
  let raw = seed ? JSON.stringify(seed) : null;
  let writes = 0;
  let sequence = 0;
  const storage = {
    getItem: (k) => (k === STORAGE_KEY ? raw : null),
    setItem: (_, value) => {
      raw = value;
      writes++;
    },
  };
  const lock = (fn) => {
    const work = tail.then(() => fn(storage));
    tail = work.catch(() => {});
    return work;
  };
  const run = (type, ...args) =>
    transact({
      lock,
      clock: () => now,
      reduce: transition,
      command: { type, args, id: "event-" + ++sequence },
    });
  return {
    run,
    storage,
    setTime: (value) => {
      now = value;
    },
    read: () => JSON.parse(raw),
    writes: () => writes,
  };
}
test("IELTS manual marks support backfilling, validation, updating and deletion", async () => {
  const s = scenario();
  const today = "2026-11-28";
  const past = "2026-11-24";
  const result = await s.run("saveIeltsLog");
  assert.equal(result.notices[0].message, "Đã đánh dấu ngày học IELTS.");
  const manual = { skills: [], note: "", source: "manual", loggedAt: new Date(at(28)).toISOString() };
  assert.deepEqual(s.read().dailyLogs[today].ielts, manual);
  const updated = await s.run("saveIeltsLog", today, { skills: ["writing", "writing"], note: "  Task 1  " });
  assert.equal(updated.notices[0].message, "Đã cập nhật nhật ký học IELTS.");
  const saved = { ...manual, skills: ["writing"], note: "Task 1" };
  for (const draft of [{ skills: ["reading", "unknown"] }, { skills: "reading" }, { note: 12 }]) {
    assert.equal((await s.run("saveIeltsLog", today, draft)).ok, false);
    assert.deepEqual(s.read().dailyLogs[today].ielts, saved);
  }
  await s.run("saveIeltsLog", past, { note: "a".repeat(250) });
  assert.equal(s.read().dailyLogs[past].ielts.note.length, 240);
  const future = await s.run("saveIeltsLog", "2026-11-29");
  assert.equal(future.ok, false);
  assert.equal(future.notices[0].message, "Không thể đánh dấu ngày học IELTS trong tương lai.");
  assert.equal(s.read().dailyLogs["2026-11-29"], undefined);
  await s.run("deleteIeltsLog", past);
  assert.equal(s.read().dailyLogs[past].ielts, null);
  assert.deepEqual(s.read().dailyLogs[today].ielts, saved);
});

test("IELTS streaks and skill counts respect week, rolling window and neglect boundaries", () => {
  const days = {
    "2026-10-24": ["listening"], "2026-10-25": [], "2026-10-26": [], "2026-10-27": [],
    "2026-10-30": ["reading"], "2026-11-21": [], "2026-11-22": [],
    "2026-11-24": ["writing"], "2026-11-26": ["reading"], "2026-11-27": ["reading"],
  };
  const logs = Object.fromEntries(Object.entries(days).map(([day, skills]) => [day, { ielts: { skills } }]));
  const { neglectedSkills, ...stats } = computeIeltsStats(logs, "2026-11-28", 9);
  assert.deepEqual(stats, {
    studiedToday: false, currentStreak: 2, longestStreak: 4, totalDays: 10,
    thisWeekCount: 3, weeklyGoal: 7, last7DaysCount: 4, last30DaysCount: 6,
    skillCounts30d: { listening: 0, reading: 3, writing: 1, speaking: 0, vocab: 0 },
  });
  assert.deepEqual(neglectedSkills.slice(0, 2).map((skill) => skill.id).sort(), ["speaking", "vocab"]);
  assert.deepEqual(neglectedSkills.map((skill) => skill.daysSince), [null, null, 35, 4]);
  assert.deepEqual(neglectedSkills.slice(2), [
    { id: "listening", label: "Listening", daysSince: 35 },
    { id: "writing", label: "Writing", daysSince: 4 },
  ]);
  const monday = computeIeltsStats(logs, "2026-11-30", 0);
  assert.equal(monday.thisWeekCount, 0);
  assert.equal(monday.currentStreak, 0);
  assert.equal(monday.weeklyGoal, 1);
  const first = computeIeltsStats({ "2026-11-28": { ielts: { skills: [] } } }, "2026-11-28");
  assert.equal(first.studiedToday, true);
  assert.equal(first.currentStreak, 1);
  assert.equal(first.weeklyGoal, 5);
  assert.deepEqual(first.neglectedSkills, []);
  const grid = getIeltsMonthGrid(logs, "2026-11");
  assert.equal(grid.year, 2026);
  assert.equal(grid.studiedCount, 5);
  assert.equal(grid.cells.length, 42);
  assert.deepEqual(grid.cells.slice(0, 6), Array(6).fill(null));
  assert.deepEqual(grid.cells[6], { dateKey: "2026-11-01", dayNumber: 1, ielts: null });
  assert.deepEqual(grid.cells[32], { dateKey: "2026-11-27", dayNumber: 27, ielts: logs["2026-11-27"].ielts });
  assert.deepEqual(grid.cells.slice(36), Array(6).fill(null));
});

test("IELTS skill inference recognizes Vietnamese and English study titles", () => {
  for (const [skill, examples] of Object.entries({
    listening: ["Listening", "NGHE"], reading: ["reading", "doc", "ĐỌC"],
    writing: ["writing", "Task 1", "TASK 2", "viet", "Viết"],
    speaking: ["speaking", "noi", "NÓI"], vocab: ["vocab", "tu vung", "Từ vựng"],
  })) {
    for (const example of examples) assert.equal(inferIeltsSkillFromText("IELTS · " + example), skill);
  }
  assert.equal(inferIeltsSkillFromText("IELTS Cambridge"), null);
  assert.equal(inferIeltsSkillFromText("IELTS Document Hanoi"), null);
  assert.equal(inferIeltsSkillFromText("IELTS Đọc hiểu"), "reading");
  assert.equal(inferIeltsSkillFromText("Cam 18 Reading"), "reading");
  assert.equal(inferIeltsSkillFromText("Writing Task 1"), "writing");
  assert.equal(inferIeltsSkillFromText("Speaking Part 2"), "speaking");
  assert.equal(inferIeltsSkillFromText("Luyện nói Part 2"), "speaking");
  assert.equal(inferIeltsSkillFromText("Ôn từ vựng"), "vocab");
});

test("IELTS focus marking uses recorded duration, tag and logical session end day", async () => {
  const s = scenario();
  const day = "2026-11-28";
  await s.run("setTimerTag", "tag-english");
  await s.run("startTimer", 25);
  s.setTime(at(28, 12, 14));
  await s.run("completeTimerEarly");
  assert.equal(s.read().dailyLogs[day].ielts, null);
  await s.run("startTimer", 25);
  s.setTime(at(28, 12, 29));
  await s.run("completeTimerEarly");
  assert.deepEqual(s.read().dailyLogs[day].ielts, {
    source: "auto", skills: [], note: "", loggedAt: new Date(at(28, 12, 29)).toISOString(),
  });

  const background = scenario(at(27, 23, 50));
  await background.run("addTag", "IELTS Prep", "INT");
  const tag = background.read().tags.find((item) => item.name === "IELTS Prep");
  await background.run("setTimerTag", tag.id);
  await background.run("startTimer", 15);
  background.setTime(at(28, 8));
  await background.run("sync");
  assert.equal(background.read().dailyLogs["2026-11-27"].ielts.source, "auto");
  assert.equal(background.read().dailyLogs[day].ielts, null);
  await background.run("setTimerTag", "tag-math");
  await background.run("startTimer", 15);
  background.setTime(at(28, 9));
  await background.run("sync");
  assert.equal(background.read().dailyLogs[day].ielts, null);
});

test("new IELTS exams mark their day and add skills without replacing a manual mark", async () => {
  const s = scenario();
  const day = "2026-11-25";
  const draft = { subject: "iELTs", title: "Reading", dateKey: day, score: 7, maxScore: 9, mistakeNote: "" };
  const exam = await s.run("saveExamLog", null, draft);
  assert.deepEqual(s.read().dailyLogs[day].ielts, {
    source: "auto", skills: ["reading"], note: "Reading", loggedAt: new Date(at(28)).toISOString(),
  });
  await s.run("saveIeltsLog", day, { skills: ["listening"], note: "Ôn Cambridge" });
  const manual = s.read().dailyLogs[day].ielts;
  s.setTime(at(28, 13));
  await s.run("saveExamLog", exam.id, { ...draft, title: "Task 1" });
  assert.deepEqual(s.read().dailyLogs[day].ielts, manual);
  for (let i = 0; i < 2; i++) await s.run("saveExamLog", null, { ...draft, title: "Task 2" });
  assert.deepEqual(s.read().dailyLogs[day].ielts, { ...manual, skills: ["listening", "writing"] });
});

test("IELTS history, snapshots, settings and legacy backups retain the correct fields", async () => {
  const s = scenario();
  const day = "2026-11-28";
  await s.run("saveIeltsLog", day, { skills: ["reading", "writing"], note: "Cambridge" });
  await s.run("updateSettings", { ieltsWeeklyGoal: 7, ieltsTargetBand: 8.5, ieltsExamDate: "2027-01-16" });
  const state = s.read();
  const entries = buildHistoryTimeline(state);
  const [entry] = entries.filter((item) => item.id === "ielts-" + day);
  assert.ok(entry);
  assert.deepEqual([entry.category, entry.typeLabel, entry.tone, entry.title, entry.detail, entry.metricLabel,
    entry.metricTitle, entry.dateKey, entry.timestamp, entry.navTab, entry.navSubTab], [
    "daily", "Học IELTS", "sky", "IELTS · Reading, Writing", "Cambridge", "2 kỹ năng",
    "Kỹ năng", day, state.dailyLogs[day].ielts.loggedAt, "train", "ielts",
  ]);
  assert.equal(entry.noteText, "Cambridge");
  assert.deepEqual(entry.notes, [{ label: "Ghi chú buổi học", text: "Cambridge" }]);
  assert.deepEqual(entry.metaItems, [
    { label: "Kỹ năng đã ôn", value: "Reading, Writing" },
    { label: "Nguồn ghi nhận", value: "Thủ công" },
    { label: "Ghi nhận lúc", value: entry.timeLabel },
  ]);
  assert.deepEqual(buildDailySnapshots(state, entries).find((item) => item.dateKey === day).ielts, state.dailyLogs[day].ielts);
  const restored = parseBackup(JSON.stringify(state), day);
  assert.deepEqual(restored.dailyLogs[day].ielts, state.dailyLogs[day].ielts);
  assert.deepEqual([restored.settings.ieltsWeeklyGoal, restored.settings.ieltsTargetBand, restored.settings.ieltsExamDate],
    [7, 8.5, "2027-01-16"]);
  for (const invalid of [{ ieltsWeeklyGoal: 8 }, { ieltsTargetBand: 7.25 }, { ieltsExamDate: "2027-02-30" }]) {
    assert.equal((await s.run("updateSettings", invalid)).ok, false);
    assert.throws(() => parseBackup(JSON.stringify({ ...state, settings: { ...state.settings, ...invalid } }), day));
  }
  delete state.dailyLogs[day].ielts.source;
  assert.equal(parseBackup(JSON.stringify(state), day).dailyLogs[day].ielts.source, "manual");
  delete state.dailyLogs[day].ielts;
  delete state.settings.ieltsWeeklyGoal;
  delete state.settings.ieltsTargetBand;
  delete state.settings.ieltsExamDate;
  const legacy = parseBackup(JSON.stringify(state), day);
  assert.equal(legacy.dailyLogs[day].ielts, null);
  assert.deepEqual([legacy.settings.ieltsWeeklyGoal, legacy.settings.ieltsTargetBand, legacy.settings.ieltsExamDate],
    [5, 6.5, null]);
});

test("locking exactly three commitments is atomic and failed commitments require a reason", async () => {
  const s = scenario();
  const day = "2026-11-28";
  for (const items of [["A", "B"], ["A", "B", "C", "D"], ["A", "B", " "]]) {
    assert.equal((await s.run("lockDailyCommitments", items)).ok, false);
    assert.deepEqual(s.read().dailyLogs[day].commitments, []);
  }
  const items = [" A ", "B", { title: "C", carriedDays: 2 }];
  const results = await Promise.all([s.run("lockDailyCommitments", items), s.run("lockDailyCommitments", items)]);
  assert.deepEqual(results.map((r) => r.ok), [true, false]);
  const commitments = s.read().dailyLogs[day].commitments;
  assert.deepEqual(commitments.map((c) => [c.title, c.carriedDays]), [["A", 0], ["B", 0], ["C", 2]]);
  const status = (...args) => s.run("updateCommitmentStatus", commitments[0].id, ...args);
  assert.equal((await status("failed", " ")).ok, false);
  assert.equal((await status("invalid")).ok, false);
  assert.equal(s.read().dailyLogs[day].commitments[0].status, "pending");
  await status("failed", " Bận ");
  assert.equal(s.read().dailyLogs[day].commitments[0].failReason, "Bận");
  for (const next of ["done", "pending"]) {
    await status(next);
    const item = s.read().dailyLogs[day].commitments[0];
    assert.deepEqual([item.status, item.failReason], [next, ""]);
  }
  assert.equal(computeHistorySummary([], s.read()).discipline.evaluatedDays, 1);
});

test("yesterday's unfinished work is carried or dropped once, respecting today's lock", async () => {
  const s = scenario();
  const sourceDate = "2026-11-28", today = "2026-11-29";
  await s.run("lockDailyCommitments", [{ title: "A", carriedDays: 2 }, "B", "C"]);
  for (const title of ["D", "E", "Recurring", "Finished"])
    await s.run("saveSchedulePlan", null, { title, date: sourceDate,
      repeat: title === "Recurring" ? "daily" : "none", completed: title === "Finished" });
  s.setTime(at(29));
  const debt = getYesterdayCarryovers(s.read(), today);
  assert.deepEqual(debt.map((item) => item.title), ["A", "B", "C", "D", "E"]);
  const [a, b, c, d, e] = debt;
  const resolve = (item, action, reason) => s.run("resolveYesterdayItem", { ...item, action, reason });
  for (const item of [b, e]) assert.equal((await resolve(item, "drop", " ")).ok, false);
  assert.deepEqual(getYesterdayCarryovers(s.read(), today), debt);
  assert.equal((await resolve(a, "carry")).ok, true);
  await s.run("lockDailyCommitments", ["New", "A", "More"]);
  assert.equal(s.read().dailyLogs[today].commitments[1].carriedDays, 3);
  await resolve(c, "carry");
  await resolve(d, "carry");
  await resolve(b, "drop", " Bận ");
  const attempts = await Promise.all([resolve(e, "drop", "Hủy"), resolve(e, "drop", "Hủy")]);
  assert.deepEqual(attempts.map((r) => r.ok), [true, false]);
  const state = s.read();
  assert.deepEqual(getYesterdayCarryovers(state, today), []);
  assert.deepEqual(state.dailyLogs[sourceDate].commitments.map((item) => [item.status, item.failReason]),
    [["failed", "Dời sang hôm nay"], ["failed", "Bận"], ["failed", "Dời sang hôm nay"]]);
  assert.deepEqual(state.schedulePlans.filter((p) => p.date === today).map((p) => [p.title, p.carriedDays]),
    [["D", 1], ["C", 1]]);
  assert.deepEqual(state.dailyLogs[today].droppedTasks.map((item) => [item.title, item.reason, item.sourceDate]),
    [["B", "Bận", sourceDate], ["E", "Hủy", sourceDate]]);
  const entries = buildHistoryTimeline(state);
  const dropped = entries.filter((entry) => entry.typeLabel === "Bỏ việc");
  assert.equal(dropped.length, 2);
  assert.ok(dropped.some((item) => item.detail === "Lý do: Bận" && item.category === "plan" && item.navTab === "home"));
  assert.equal(buildDailySnapshots(state, entries)[0].plansDoneCount, 0);
  // Only yesterday's "Finished" plan counts as completed.
  assert.equal(computeHistorySummary(entries, state).countsByCategory.plan, 1);
});

test.each(["countdown", "stopwatch"])("canceling a %s with a reason records an abort in history", async (mode) => {
  const s = scenario();
  const day = "2026-11-28";
  await s.run("setTimerMode", mode);
  await s.run("startTimer");
  s.setTime(at(28, 12, 7) + 59000);
  await s.run("pauseTimer");
  const result = await s.run("cancelTimer", "  Mất tập trung  ");
  assert.equal(result.sound, "tick");
  assert.deepEqual(result.notices, [{ message: "Đã ghi nhận phá phiên tập trung.", type: "warning" }]);
  await s.run("cancelTimer", "idle");
  await s.run("startTimer");
  await s.run("cancelTimer");
  const state = s.read();
  assert.equal(state.timer.status, "idle");
  assert.deepEqual(state.dailyLogs[day].abortedFocusSessions, [{
    id: result.id + "-abort", tagId: "tag-math", tagName: "Toán", minutesElapsed: 7,
    plannedMinutes: 25, mode, reason: "Mất tập trung", abortedAt: result.iso,
  }]);
  assert.equal(state.dailyLogs[day].focusMinutes, 0);
  assert.deepEqual(state.dailyLogs[day].disciplineTargets, {
    focusTarget: 90, sleepCurfewHour: 23, dailyBudget: 71429,
  });
  const [entry] = buildHistoryTimeline(state);
  assert.deepEqual([entry.typeLabel, entry.tone, entry.detail, entry.metricLabel, entry.navTab, entry.navSubTab],
    ["Phá phiên", "rose", "Lý do: Mất tập trung", mode === "stopwatch" ? "7p" : "7/25p", "train", "focus"]);
  assert.equal(buildDailySnapshots(state)[0].abortCount, 1);
});

test("discipline scores local curfew, commitments, focus, spending and aborts by date", () => {
  const state = fresh(at(28)).state;
  const day = "2026-11-28";
  const log = state.dailyLogs[day];
  Object.assign(log, {
    commitmentsLocked: true,
    commitments: [{ status: "done" }, { status: "done" }, { status: "pending" }],
    focusMinutes: 120,
    sleepStartAt: new Date(at(28, 22, 30)).toISOString(),
    abortedFocusSessions: [{ reason: ABORT_REASONS[0] }],
  });
  state.settings.weeklyBudget = 700;
  state.transactions = [
    { type: "expense", dateKey: day, amount: 101 },
    { type: "income", dateKey: day, amount: 1000 },
    { type: "expense", dateKey: "2026-11-27", amount: 1 },
  ];
  assert.deepEqual(computeDailyDiscipline(state, day), {
    score: 77, passed: true, status: "passed",
    breakdown: { commitments: 27, focus: 25, curfew: 20, clean: 5 },
    stats: { commitmentsDone: 2, commitmentsTotal: 3, commitmentsLocked: true,
      focusMinutes: 120, focusTarget: 90, curfewMet: true, abortCount: 1, dailyExpense: 101, dailyBudget: 100 },
  });
  log.sleepStartAt = new Date(at(29, 0, 30)).toISOString();
  assert.equal(computeDailyDiscipline(state, day).breakdown.curfew, 0);
  log.bedtimeChecklist = { phone: true, bag: true, alarm: true };
  assert.equal(computeDailyDiscipline(state, day).breakdown.curfew, 20);
  state.transactions[0].amount = 100;
  assert.equal(computeDailyDiscipline(state, day).breakdown.clean, 10);
  state.dailyLogs["2026-11-27"] = {
    abortedFocusSessions: [0, 1, 0, 1].map((index) => ({ reason: ABORT_REASONS[index] })),
  };
  const overview = { avgScore: 41, evaluatedDays: 2, passedDays: 1, totalAborts: 5,
    topAbortReasons: [{ reason: ABORT_REASONS[0], count: 3 }, { reason: ABORT_REASONS[1], count: 2 }] };
  assert.deepEqual(computeDisciplineOverview(state, [day, "2026-11-27"]), overview);
  assert.deepEqual(computeHistorySummary(buildHistoryTimeline(state), state).discipline, overview);
});

test("updating discipline targets freezes legacy dates and applies the new goals today", async () => {
  const yesterday = "2026-11-27";
  const today = "2026-11-28";
  const seed = fresh(at(27)).state;
  seed.settings.dailyFocusTargetMinutes = 60;
  const legacyLog = seed.dailyLogs[yesterday];
  legacyLog.focusMinutes = 60;
  delete legacyLog.disciplineTargets;
  delete legacyLog.sleepCurfewMet;
  const s = scenario(at(28), seed);
  await s.run("startTimer", 60);
  s.setTime(at(28, 13));
  await s.run("sync");
  const before = s.read();
  assert.equal(before.dailyLogs[yesterday].disciplineTargets, null);
  assert.equal(before.dailyLogs[yesterday].sleepCurfewMet, null);
  assert.equal(before.dailyLogs[today].disciplineTargets.focusTarget, 60);
  assert.equal(computeDailyDiscipline(before, yesterday).breakdown.focus, 25);

  await s.run("updateSettings", { dailyFocusTargetMinutes: 120 });
  const after = s.read();
  assert.deepEqual(after.dailyLogs[yesterday].disciplineTargets, {
    focusTarget: 60, sleepCurfewHour: 23, dailyBudget: 71429,
  });
  assert.equal(computeDailyDiscipline(after, yesterday).breakdown.focus, 25);
  assert.equal(after.dailyLogs[today].disciplineTargets.focusTarget, 120);
  assert.equal(computeDailyDiscipline(after, today).breakdown.focus, 13);

  s.setTime(at(29));
  await s.run("updateSettings", { sleepCurfewHour: 22, weeklyBudget: 1, budgetPeriodDays: 30 });
  assert.deepEqual(s.read().dailyLogs[today].disciplineTargets, {
    focusTarget: 120, sleepCurfewHour: 23, dailyBudget: 71429,
  });
  assert.deepEqual(s.read().dailyLogs["2026-11-29"].disciplineTargets, {
    focusTarget: 120, sleepCurfewHour: 22, dailyBudget: 1,
  });
});

test("a night earns curfew points on the start date and duration on the wake date", async () => {
  const night = "2026-11-27";
  const morning = "2026-11-28";
  const s = scenario(at(27, 13));
  await s.run("startSleep");
  assert.equal(s.read().dailyLogs[night].sleepCurfewMet, null);
  s.setTime(at(27, 14));
  await s.run("endSleep");
  s.setTime(at(27, 22, 30));
  await s.run("startSleep");
  const asleep = s.read();
  assert.equal(asleep.dailyLogs[night].sleepCurfewMet, true);
  assert.equal(computeDailyDiscipline(asleep, night).breakdown.curfew, 20);
  assert.equal(buildDailySnapshots(asleep).find((day) => day.dateKey === night).discipline.stats.curfewMet, true);

  s.setTime(at(28, 6, 30));
  await s.run("endSleep");
  const awake = s.read();
  assert.equal(awake.dailyLogs[morning].sleepMinutes, 480);
  assert.equal(awake.dailyLogs[morning].disciplineTargets.sleepCurfewHour, 23);
  assert.equal(computeDailyDiscipline(awake, night).breakdown.curfew, 20);
  assert.equal(computeDailyDiscipline(awake, morning).breakdown.curfew, 0);

  const late = scenario(at(28, 0, 30));
  await late.run("startSleep");
  const lateState = late.read();
  assert.equal(lateState.dailyLogs[night].sleepCurfewMet, false);
  assert.equal(computeDailyDiscipline(lateState, night).breakdown.curfew, 0);
  assert.equal(buildDailySnapshots(lateState)[0].dateKey, night);
});

test("discipline marks an unfinished current day as in progress and a past day as missed", () => {
  const today = "2026-11-28";
  const yesterday = "2026-11-27";
  const state = fresh(at(28)).state;
  state.dailyLogs[today].focusMinutes = 10;
  assert.equal(computeDailyDiscipline(state, today, today).status, "in_progress");
  assert.equal(computeDailyDiscipline(state, yesterday, today).status, "missed");
  assert.equal(computeDailyDiscipline(state, today).status, "missed");
  assert.equal(buildDailySnapshots(state, [], { todayKey: today })[0].discipline.status, "in_progress");
});

test("hidden Vault records cannot enter the timeline, day details, summary or CSV", async () => {
  const today = "2026-11-28";
  const s = scenario(at(26));
  await s.run("saveVaultNote", null, {
    title: "Private note title", content: "Private note body", url: "https://example.test/private",
  });
  s.setTime(at(27));
  const debt = await s.run("saveDebt", null, {
    direction: "lent", person: "Private borrower", amount: 87654, note: "Private debt note",
  });
  await s.run("toggleDebtSettled", debt.id);
  await s.run("addTransaction", { type: "income", amount: 12345, category: "other", title: "Private income" });
  s.setTime(at(28));
  await s.run("checkInToday");
  await s.run("addTransaction", { type: "expense", amount: 98765, category: "study", title: "Private expense" });
  const state = s.read();
  const fullEntries = buildHistoryTimeline(state);
  const fullSummary = computeHistorySummary(fullEntries, state);
  assert.equal(fullSummary.countsByCategory.finance, 3);
  assert.equal(fullSummary.countsByCategory.notes, 1);
  assert.equal(fullSummary.settledDebtsCount, 1);
  assert.equal(buildDailySnapshots(state, fullEntries)[0].discipline.stats.dailyExpense, 98765);

  const options = { hideVault: true, todayKey: today };
  const entries = buildHistoryTimeline(state, options);
  assert.deepEqual(entries.map((entry) => entry.category), ["daily"]);
  const snapshots = buildDailySnapshots(state, fullEntries, options);
  assert.deepEqual(snapshots, buildDailySnapshots(state, entries, options));
  assert.deepEqual(snapshots.map((day) => day.dateKey), [today]);
  assert.deepEqual([snapshots[0].expenseTotal, snapshots[0].incomeTotal], [0, 0]);
  assert.equal(snapshots[0].discipline.stats.dailyExpense, 0);
  assert.equal(snapshots[0].discipline.breakdown.clean, 15);
  const summary = computeHistorySummary(fullEntries, state, options);
  assert.deepEqual(summary, computeHistorySummary(entries, state, options));
  assert.deepEqual([
    summary.expenseTotal, summary.incomeTotal, summary.netBalance, summary.settledDebtsCount,
    summary.countsByCategory.finance, summary.countsByCategory.notes,
  ], [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(summary.topExpenseCategories, []);
  assert.deepEqual([summary.totalEntries, summary.activeDays], [1, 1]);
  const csv = buildHistoryCsv(fullEntries, options);
  assert.equal(csv, buildHistoryCsv(entries));
  assert.match(csv, /Điểm danh/);
  assert.doesNotMatch(JSON.stringify({ entries, snapshots, summary, csv }), /Private|example\.test/);
});

test("discipline settings and backups reject invalid fields before storing changes", async () => {
  const s = scenario();
  for (const changes of [{ strictMode: 1 }, { dailyFocusTargetMinutes: 14 }, { dailyFocusTargetMinutes: 601 },
    { dailyFocusTargetMinutes: 30.5 }, { sleepCurfewHour: 19 }, { sleepCurfewHour: 24 }]) {
    assert.equal((await s.run("updateSettings", { weeklyBudget: 100, ...changes })).ok, false);
    const backup = s.read();
    assert.equal(backup.settings.weeklyBudget, 500000);
    Object.assign(backup.settings, changes);
    assert.throws(() => parseBackup(JSON.stringify(backup), "2026-11-28"), /settings/);
  }
  assert.equal((await s.run("updateSettings", { strictMode: false, dailyFocusTargetMinutes: 15, sleepCurfewHour: 20 })).ok, true);
  await s.run("lockDailyCommitments", ["A", "B", "C"]);
  const backup = s.read();
  const log = backup.dailyLogs["2026-11-28"];
  const read = () => parseBackup(JSON.stringify(backup), "2026-11-28");
  const validTargets = log.disciplineTargets;
  for (const invalidTargets of [[], {},
    { ...validTargets, focusTarget: 14 },
    { ...validTargets, sleepCurfewHour: 24 },
    { ...validTargets, dailyBudget: 0 },
  ]) {
    log.disciplineTargets = invalidTargets;
    assert.throws(read, /disciplineTargets/);
  }
  log.disciplineTargets = validTargets;
  log.sleepCurfewMet = "true";
  assert.throws(read, /sleepCurfewMet/);
  log.sleepCurfewMet = null;
  log.commitments.push({ ...log.commitments[0], id: "fourth" });
  assert.throws(read, /commitments/);
  log.commitments.pop();
  log.commitments[1].id = log.commitments[0].id;
  assert.throws(read, /commitments/);
  log.commitments = [];
  const stamp = new Date(at(28)).toISOString();
  log.abortedFocusSessions = [{
    id: "abort", tagId: "tag-math", tagName: "Toán", minutesElapsed: 2,
    plannedMinutes: 25, mode: "countdown", reason: " ", abortedAt: stamp,
  }];
  assert.throws(read, /abortedFocusSessions/);
  log.abortedFocusSessions[0].reason = "Bận";
  log.droppedTasks = [{
    id: "drop", title: "Học", sourceDate: "2026-02-30", reason: "Bận", droppedAt: stamp,
  }];
  assert.throws(read, /droppedTasks/);
  log.droppedTasks[0].sourceDate = "2026-11-27";
  assert.deepEqual(read().dailyLogs["2026-11-28"], log);
});

test("rollover before an action uses the new log and leaves the previous Review intact", async () => {
  const s = scenario(at(28, 3, 59));
  await s.run("toggleHabit", "habit-walk", true);
  await s.run("saveDailyReview", {
    mood: 7,
    highlight: "Yesterday",
    improvement: "",
  });
  s.setTime(at(28, 4));
  await s.run("toggleHabit", "habit-walk", false, "2026-11-27");
  await s.run("saveDailyReview", {
    mood: 8,
    highlight: "Today",
    improvement: "",
  });
  const { profile, dailyLogs } = s.read();
  assert.equal(profile.totalXp, 90);
  assert.equal(dailyLogs["2026-11-27"].review.highlight, "Yesterday");
  assert.equal(dailyLogs["2026-11-28"].review.highlight, "Today");
});
test("two tab transactions preserve distinct writes and duplicate completion intents", async () => {
  const s = scenario();
  await Promise.all([
    s.run("toggleHabit", "habit-walk", true),
    s.run("toggleHabit", "habit-workout", true),
    s.run("toggleHabit", "habit-walk", true),
  ]);
  assert.equal(s.read().profile.totalXp, 60);
});
test("check-in awards once per logical day and becomes available again at 04:00", async () => {
  const s = scenario(at(28, 3, 59));
  const [first, duplicate] = await Promise.all([
    s.run("checkInToday"),
    s.run("checkInToday"),
  ]);
  assert.equal(first.sound, "success");
  assert.equal(first.notices[0].type, "success");
  assert.equal(duplicate.sound, undefined);
  assert.deepEqual(duplicate.notices, []);
  let state = s.read();
  assert.equal(
    state.dailyLogs["2026-11-27"].checkedInAt,
    new Date(at(28, 3, 59)).toISOString(),
  );
  assert.equal(state.dailyLogs["2026-11-27"].xpEarned, 10);
  assert.equal(state.dailyLogs["2026-11-27"].coinsEarned, 5);
  assert.equal(state.dailyLogs["2026-11-27"].disciplineTargets.focusTarget, 90);
  assert.equal(state.profile.totalXp, 10);
  assert.equal(state.stats.DIS, 10);
  assert.equal(state.profile.coins, 5);
  assert.equal(state.profile.currentStreak, 0);

  s.setTime(at(28, 4));
  await s.run("checkInToday");
  state = s.read();
  assert.equal(
    state.dailyLogs["2026-11-28"].checkedInAt,
    new Date(at(28, 4)).toISOString(),
  );
  assert.equal(state.profile.totalXp, 20);
  assert.equal(state.profile.coins, 10);
});

test("water edits serialize, give one reward per logical day and keep daily checklist state separate", async () => {
  const s = scenario(at(28, 3, 59));
  await s.run("adjustWaterCups", -1);
  const yesterday = "2026-11-27";
  assert.equal(s.read().dailyLogs[yesterday].waterCups, 0);
  const results = await Promise.all(
    Array.from({ length: 9 }, () => s.run("adjustWaterCups", 1)),
  );
  assert.equal(
    results.filter((result) => result.sound === "success").length,
    1,
  );
  let state = s.read();
  assert.equal(state.dailyLogs[yesterday].waterCups, 9);
  assert.equal(state.dailyLogs[yesterday].waterRewarded, true);
  assert.equal(state.dailyLogs[yesterday].xpEarned, 10);
  assert.equal(state.dailyLogs[yesterday].coinsEarned, 5);
  assert.equal(state.stats.STR, 10);
  assert.equal(state.profile.coins, 5);
  assert.equal(state.profile.currentStreak, 0);

  await s.run("adjustWaterCups", -1);
  await s.run("adjustWaterCups", -1);
  await s.run("adjustWaterCups", 1);
  await s.run("setSupplement", "noon", true);
  await s.run("setSupplement", "evening", true);
  await s.run("setSupplement", "noon", false);
  await s.run("setBedtimeStep", "phone", true);
  assert.equal(s.read().stats.STR, 10);

  s.setTime(at(28, 4));
  await s.run("adjustWaterCups", 1);
  state = s.read();
  assert.deepEqual(state.dailyLogs[yesterday].supplements, {
    noon: false,
    evening: true,
  });
  assert.equal(state.dailyLogs[yesterday].bedtimeChecklist.phone, true);
  assert.deepEqual(state.dailyLogs["2026-11-28"].supplements, {
    noon: false,
    evening: false,
  });
  assert.deepEqual(state.dailyLogs["2026-11-28"].bedtimeChecklist, {
    phone: false,
    bag: false,
    alarm: false,
  });
  assert.equal(state.dailyLogs["2026-11-28"].waterRewarded, false);
  assert.equal(state.dailyLogs["2026-11-28"].waterCups, 1);
});

test("the water goal is configurable and only the first qualifying change rewards XP", async () => {
  const s = scenario();
  assert.equal((await s.run("updateSettings", { waterGoal: 0 })).ok, false);
  assert.equal((await s.run("updateSettings", { waterGoal: 1.5 })).ok, false);
  assert.equal(s.read().settings.waterGoal, 8);
  await s.run("adjustWaterCups", 1);
  await s.run("adjustWaterCups", 1);
  assert.equal(s.read().stats.STR, 0);
  assert.equal(
    (await s.run("updateSettings", { waterGoal: 2 })).sound,
    "success",
  );
  await s.run("updateSettings", { waterGoal: 5 });
  await s.run("updateSettings", { waterGoal: 1 });
  assert.equal(s.read().settings.waterGoal, 1);
  assert.equal(s.read().stats.STR, 10);
  s.setTime(at(29, 4));
  await s.run("adjustWaterCups", 1);
  assert.equal(s.read().stats.STR, 20);
});

test("a quick note converts atomically into one standard DIS task", async () => {
  const s = scenario();
  assert.equal((await s.run("addQuickNote", "  ")).ok, false);
  await s.run("addQuickNote", "  Nộp bài  ");
  await s.run("addQuickNote", "Bản nháp");
  const [discard, note] = s.read().quickNotes;
  await s.run("deleteQuickNote", discard.id);
  await Promise.all([
    s.run("convertQuickNote", note.id),
    s.run("convertQuickNote", note.id),
  ]);
  let state = s.read();
  assert.deepEqual(state.quickNotes, []);
  assert.equal(state.tasks.length, 1);
  const { id, ...task } = state.tasks[0];
  assert.deepEqual(task, {
    title: "Nộp bài",
    stat: "DIS",
    difficulty: "default",
    completed: false,
    completedDateKey: null,
    completedAt: null,
  });
  assert.equal(state.stats.DIS, 0);
  await s.run("toggleTask", id, true);
  state = s.read();
  assert.equal(state.stats.DIS, 20);
  assert.equal(state.profile.coins, 10);
});

test("only valid themes are committed, including in a combined settings update", async () => {
  const s = scenario();
  for (const theme of ["light", "system", "dark"]) {
    assert.equal((await s.run("updateSettings", { theme })).ok, true);
    assert.equal(s.read().settings.theme, theme);
  }
  const writes = s.writes();
  assert.equal(
    (await s.run("updateSettings", { theme: null, waterGoal: 1 })).ok,
    false,
  );
  assert.equal(s.writes(), writes);
});

test("an invalid plan preserves the note, then competing conversions commit exactly one plan", async () => {
  const s = scenario();
  await s.run("addQuickNote", "Nộp bài");
  const [note] = s.read().quickNotes;
  const writes = s.writes();
  const draft = {
    date: "2026-12-01",
    startTime: "09:00",
    endTime: "10:00",
    location: " Lớp ",
  };
  assert.equal(
    (
      await s.run("convertQuickNoteToPlan", note.id, {
        ...draft,
        endTime: "08:00",
      })
    ).ok,
    false,
  );
  assert.equal(s.writes(), writes);
  assert.deepEqual(s.read().quickNotes, [note]);
  const results = await Promise.all([
    s.run("convertQuickNoteToPlan", note.id, draft),
    s.run("convertQuickNoteToPlan", note.id, draft),
  ]);
  assert.deepEqual(
    results.map((r) => r.ok),
    [true, false],
  );
  assert.equal(s.writes(), writes + 1);
  const { schedulePlans, quickNotes, tasks } = s.read();
  assert.deepEqual(quickNotes, []);
  assert.deepEqual(tasks, []);
  assert.deepEqual(schedulePlans, [
    {
      ...draft,
      id: results[0].id,
      title: note.text,
      carriedDays: 0,
      location: "Lớp",
      category: "personal",
      note: "",
      completed: false,
      repeat: "none",
      completedDates: [],
    },
  ]);
});

test("calendar export filters upcoming plans and writes local timed and all-day events", () => {
  const now = new Date(2026, 11, 31, 12);
  const base = {
    date: "2026-12-31",
    title: "Lịch học",
    location: "Lớp; A, B",
    note: "Ôn\\tập\r\nvăn\rToán",
  };
  const title = "Hẹn gặp 🌻 ".repeat(12);
  const calendar = buildScheduleIcs(
    [
      { ...base, id: "all-day", title },
      { ...base, id: "late", startTime: "23:59" },
      { ...base, id: "ongoing", startTime: "11:00", endTime: "12:30" },
      { ...base, id: "yesterday", date: "2026-12-30" },
      { ...base, id: "ended", startTime: "11:00", endTime: "12:00" },
      { ...base, id: "done", completed: true },
    ],
    now,
  );
  assert.ok(calendar.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(calendar.endsWith("END:VCALENDAR\r\n"));
  assert.doesNotMatch(calendar, /(?<!\r)\n|\r(?!\n)/);
  assert.ok(
    calendar.split("\r\n").every((line) => Buffer.byteLength(line) <= 75),
  );
  const unfolded = calendar.replaceAll("\r\n ", "");
  assert.ok(unfolded.includes("SUMMARY:" + title + "\r\n"));
  assert.equal(unfolded.match(/BEGIN:VEVENT/g).length, 3);
  assert.match(
    unfolded,
    /UID:all-day@lifeos\.local\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/,
  );
  assert.match(
    unfolded,
    /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/,
  );
  assert.match(unfolded, /DTSTART:20261231T235900\r\nDTEND:20270101T005900/);
  assert.match(unfolded, /DTSTART:20261231T110000\r\nDTEND:20261231T123000/);
  assert.ok(unfolded.includes("LOCATION:Lớp\\; A\\, B\r\n"));
  assert.ok(unfolded.includes("DESCRIPTION:Ôn\\\\tập\\nvăn\\nToán\r\n"));
});

test("countdowns persist date edits, explicit pins and deletion", async () => {
  const s = scenario(at(28, 2));
  const draft = {
    title: "  Thi Toán  ",
    targetDate: "2026-12-01",
    pinned: true,
  };
  assert.equal(
    (await s.run("saveCountdown", null, { ...draft, targetDate: "2026-02-29" }))
      .ok,
    false,
  );
  await s.run("saveCountdown", null, draft);
  const [saved] = s.read().countdowns;
  assert.equal(saved.title, "Thi Toán");
  assert.equal(saved.createdAt, "2026-11-28");
  s.setTime(at(29));
  await s.run("saveCountdown", saved.id, {
    ...draft,
    targetDate: "2026-12-03",
  });
  await s.run("setCountdownPinned", saved.id, false);
  assert.deepEqual(s.read().countdowns, [
    { ...saved, targetDate: "2026-12-03", pinned: false },
  ]);
  await s.run("deleteCountdown", saved.id);
  assert.equal((await s.run("saveCountdown", saved.id, draft)).ok, false);
  assert.deepEqual(s.read().countdowns, []);
});

test("daily utilities normalize old backups, round-trip new data and reject malformed fields", () => {
  const day = "2026-11-28";
  const backup = fresh(at(28)).state;
  const read = (state) => parseBackup(JSON.stringify(state), day);
  const {
    dailyLogs: { [day]: log },
  } = backup;
  delete backup.countdowns;
  delete backup.quickNotes;
  delete backup.settings.waterGoal;
  delete backup.settings.theme;
  for (const field of [
    "waterCups",
    "waterRewarded",
    "supplements",
    "bedtimeChecklist",
  ])
    delete log[field];
  const legacy = read(backup);
  assert.deepEqual(legacy.countdowns, []);
  assert.deepEqual(legacy.quickNotes, []);
  assert.equal(legacy.settings.waterGoal, 8);
  assert.equal(legacy.settings.theme, "light");
  assert.equal(legacy.dailyLogs[day].waterCups, 0);
  assert.equal(legacy.dailyLogs[day].waterRewarded, false);
  assert.deepEqual(legacy.dailyLogs[day].supplements, {
    noon: false,
    evening: false,
  });
  assert.deepEqual(legacy.dailyLogs[day].bedtimeChecklist, {
    phone: false,
    bag: false,
    alarm: false,
  });

  const next = structuredClone(legacy);
  next.countdowns = [
    { id: "exam", title: "Thi Toán", targetDate: "2026-12-01", pinned: true },
  ];
  next.quickNotes = [{ id: "idea", text: "Ôn bài" }];
  next.settings.waterGoal = 6;
  next.settings.theme = "system";
  Object.assign(next.dailyLogs[day], { waterCups: 6, waterRewarded: true });
  next.dailyLogs[day].supplements.noon = true;
  next.dailyLogs[day].bedtimeChecklist.bag = true;
  assert.equal(read(next).countdowns[0].createdAt, day);
  next.countdowns[0].createdAt = "2026-10-05";
  assert.deepEqual(read(next), next);
  for (const [path, value] of [
    [["countdowns", 0, "targetDate"], "2026-02-29"],
    [["countdowns", 0, "pinned"], 1],
    [["countdowns", 0, "createdAt"], "2026-02-29"],
    [["quickNotes", 0, "text"], " "],
    [["settings", "waterGoal"], 0],
    [["settings", "theme"], "auto"],
    [["dailyLogs", day, "waterCups"], -1],
    [["dailyLogs", day, "waterRewarded"], "true"],
    [["dailyLogs", day, "supplements", "noon"], 1],
    [["dailyLogs", day, "bedtimeChecklist"], null],
  ]) {
    const invalid = structuredClone(next);
    const target = path
      .slice(0, -1)
      .reduce((object, key) => object[key], invalid);
    target[path.at(-1)] = value;
    assert.throws(() => read(invalid), /Dữ liệu không hợp lệ/);
  }
});
test("legacy backups gain the fixed Class 12A10 timetable and nullable check-ins", () => {
  const day = "2026-11-28";
  const backup = fresh(at(28)).state;
  const read = (state) => parseBackup(JSON.stringify(state), day);
  delete backup.timetable;
  delete backup.dailyLogs[day].checkedInAt;
  assert.deepEqual(read(backup).timetable, createFixedTimetable12A10());
  assert.equal(read(backup).dailyLogs[day].checkedInAt, null);

  assert.deepEqual(
    read({ ...backup, timetable: { mon: null } }).timetable,
    createFixedTimetable12A10(),
  );
  backup.dailyLogs[day].checkedInAt = "2026-11-28";
  assert.throws(() => read(backup), /checkedInAt/);
});

test("importing an old timetable saves Class 12A10 while preserving the backup's progress", async () => {
  const backup = fresh(at(28)).state;
  backup.timetable = {
    mon: [],
    sun: [{
      id: "lesson-art",
      subject: "Mỹ thuật",
      startTime: "08:00",
      endTime: "09:00",
      note: "Mang màu",
    }],
  };
  backup.profile.name = "Dữ liệu cũ";
  backup.dailyLogs["2026-11-28"].focusMinutes = 25;

  const s = scenario();
  await s.run("importData", backup);
  const writes = s.writes();
  await s.run("sync");
  const restored = s.read();
  assert.deepEqual(restored.timetable, createFixedTimetable12A10());
  assert.equal(restored.profile.name, backup.profile.name);
  assert.equal(restored.dailyLogs["2026-11-28"].focusMinutes, 25);
  assert.equal(s.writes(), writes);
});

test("default timetable encodes Class 12A10 fixed schedule with exact morning and afternoon bell times", () => {
  const { timetable } = fresh(at(28)).state;
  assert.equal(
    Object.values(timetable).reduce((sum, items) => sum + items.length, 0),
    35,
  );
  assert.deepEqual(
    timetable.mon.map((l) => [l.subject, l.startTime, l.endTime]),
    [
      ["Trải nghiệm", "07:30", "08:15"],
      ["Trải nghiệm", "08:30", "09:15"],
      ["Tiếng Anh", "09:25", "10:10"],
      ["Văn", "10:20", "11:05"],
      ["Học IELTS", "20:00", "22:00"],
    ],
  );
  assert.deepEqual(
    timetable.tue.map((l) => [l.subject, l.startTime, l.endTime]),
    [
      ["Văn", "07:30", "08:15"],
      ["Văn", "08:30", "09:15"],
      ["Hóa", "09:25", "10:10"],
      ["Sinh", "10:20", "11:05"],
      ["Toán", "13:30", "14:15"],
      ["Tin", "14:25", "15:10"],
      ["Hóa", "15:25", "16:10"],
      ["GD địa phương", "16:20", "17:05"],
    ],
  );
  assert.deepEqual(
    timetable.wed.map((l) => [l.subject, l.startTime, l.endTime]),
    [
      ["Hóa", "07:30", "08:15"],
      ["Tiếng Anh", "08:30", "09:15"],
      ["Tiếng Anh", "09:25", "10:10"],
      ["Lịch sử", "10:20", "11:05"],
      ["Trải nghiệm", "11:15", "12:00"],
    ],
  );
  assert.deepEqual(
    timetable.thu.map((l) => [l.subject, l.startTime, l.endTime]),
    [
      ["Toán", "07:30", "08:15"],
      ["Toán", "08:30", "09:15"],
      ["Lý", "09:25", "10:10"],
      ["Lý", "10:20", "11:05"],
      ["Học thêm Toán", "14:15", "16:15"],
      ["Học thêm Vật Lý", "20:00", "22:00"],
    ],
  );
  assert.deepEqual(
    timetable.fri.map((l) => [l.subject, l.startTime, l.endTime]),
    [
      ["Sinh", "07:30", "08:15"],
      ["Tin", "08:30", "09:15"],
      ["Toán", "09:25", "10:10"],
      ["Lý", "10:20", "11:05"],
      ["GDQP", "13:30", "14:15"],
      ["Lịch sử", "14:25", "15:10"],
      ["Thể dục", "15:25", "16:10"],
      ["Thể dục", "16:20", "17:05"],
      ["Học IELTS", "18:00", "20:00"],
    ],
  );
  assert.deepEqual(
    timetable.sat.map((l) => [l.subject, l.startTime, l.endTime]),
    [
      ["Học thêm Lý", "15:00", "17:00"],
      ["Học thêm Toán", "18:00", "20:00"],
    ],
  );
  assert.deepEqual(timetable.sun, []);
});
test("normalizes a missing legacy list and settings, rejects malformed collections and nested rows", () => {
  const backup = fresh(at(28)).state;
  delete backup.tasks;
  delete backup.settings;
  assert.deepEqual(parseBackup(JSON.stringify(backup), "2026-11-28").tasks, []);
  for (const data of [
    { ...backup, tasks: {} },
    { ...backup, habits: [null] },
    { ...backup, dailyLogs: { wrong: {} } },
  ]) {
    assert.throws(() => parseBackup(JSON.stringify(data), "2026-11-28"));
  }
});
test("failed persistence leaves progress intact and rejects before publishing reward effects", async () => {
  const s = scenario();
  await s.run("sync");
  s.storage.setItem = () => {
    throw new DOMException("full", "QuotaExceededError");
  };
  await assert.rejects(s.run("toggleHabit", "habit-walk"));
  assert.equal(s.read().profile.totalXp, 0);
});
test("editing a completed habit preserves the original award for undo", async () => {
  const s = scenario();
  await s.run("toggleHabit", "habit-walk");
  await s.run("updateHabit", "habit-walk", { difficulty: "easy", stat: "INT" });
  await s.run("toggleHabit", "habit-walk");
  assert.equal(s.read().profile.coins, 0);
  assert.equal(s.read().profile.totalXp, 0);
  assert.equal(s.read().stats.STR, 0);
});
test("undo a task on its original date", async () => {
  const s = scenario(at(27));
  await s.run("addTask", { title: "One", stat: "DIS", difficulty: "default" });
  const id = s.read().tasks[0].id;
  await s.run("toggleTask", id);
  s.setTime(at(28));
  await s.run("toggleTask", id);
  assert.deepEqual(s.read().dailyLogs["2026-11-27"].completedTaskIds, []);
  assert.equal(s.read().dailyLogs["2026-11-27"].xpEarned, 0);
});
test("spending earnings blocks an unaffordable undo without minting coins", async () => {
  const s = scenario();
  await s.run("toggleHabit", "habit-walk", true);
  await s.run("toggleHabit", "habit-workout", true);
  await s.run("redeemReward", "reward-game");
  assert.equal((await s.run("toggleHabit", "habit-walk", false)).ok, false);
  await s.run("toggleHabit", "habit-walk", true);
  assert.equal(s.read().profile.coins, 0);
  assert.equal(s.read().redemptions.length, 1);
});
test("rollover consumes a shield before Review, enqueues a notice and undo preserves the protected streak", async () => {
  const seed = fresh(at(26)).state;
  Object.assign(seed.profile, {
    currentStreak: 4,
    longestStreak: 4,
    lastQualifiedDate: "2026-11-26",
    streakFreezes: 1,
  });
  const s = scenario(at(28), seed);
  const result = await s.run("saveDailyReview", {
    mood: 6,
    highlight: "",
    improvement: "",
  });
  assert.equal(result.notices.length, 2);
  assert.equal(s.read().profile.streakFreezes, 0);
  await s.run("toggleHabit", "habit-walk");
  assert.equal(s.read().profile.currentStreak, 5);
  await s.run("toggleHabit", "habit-walk");
  assert.equal(s.read().profile.currentStreak, 4);
  assert.equal(s.read().profile.streakFreezes, 0);
});
test("background focus settles exactly once on its end date, preserving its tag", async () => {
  const s = scenario(at(27, 23, 50));
  await s.run("startTimer", 25);
  await s.run("addTag", "Other", "STR");
  s.setTime(at(28, 8));
  await Promise.all([s.run("sync"), s.run("sync")]);
  const data = s.read();
  assert.equal(data.dailyLogs["2026-11-27"].focusMinutes, 25);
  assert.equal(data.dailyLogs["2026-11-28"].focusMinutes, 0);
  assert.equal(data.dailyLogs["2026-11-27"].focusSessions[0].tagId, "tag-math");
  assert.equal(data.dailyLogs["2026-11-27"].disciplineTargets.focusTarget, 90);
  assert.equal(data.dailyLogs["2026-11-28"].disciplineTargets, null);
});
test("backup replacement cancels old timer, even if overdue", async () => {
  const s = scenario();
  await s.run("startTimer", 15);
  s.setTime(at(29));
  await s.run("importData", fresh(at(29)).state);
  await s.run("sync");
  assert.equal(s.read().timer.status, "idle");
  assert.equal(s.read().profile.totalXp, 0);
});
test("timer display is derived from deadline, resume keeps remainder and early finish preserves short sessions", async () => {
  const s = scenario();
  await s.run("startTimer", 15);
  const startWrites = s.writes();
  s.setTime(at(28, 12, 2));
  await s.run("sync");
  assert.equal(remainingAt(s.read().timer, at(28, 12, 2)), 13 * 60000);
  assert.equal(s.writes(), startWrites);
  assert.equal((await s.run("completeTimerEarly")).ok, false);
  assert.equal(s.read().timer.status, "running");
  assert.equal(s.read().dailyLogs["2026-11-28"].disciplineTargets, null);
  await s.run("pauseTimer");
  s.setTime(at(28, 13));
  await s.run("startTimer");
  s.setTime(at(28, 13, 3));
  await s.run("completeTimerEarly");
  assert.equal(s.read().dailyLogs["2026-11-28"].focusMinutes, 5);
  assert.equal(s.read().dailyLogs["2026-11-28"].disciplineTargets.focusTarget, 90);
});
test("adding a minute preserves elapsed time, survives pause, and respects the duration limit", async () => {
  const s = scenario();
  await s.run("startTimer", 178);
  s.setTime(at(28, 12, 2));
  await s.run("extendTimer");
  assert.equal(remainingAt(s.read().timer, at(28, 12, 2)), 177 * 60000);
  assert.equal(elapsedAt(s.read().timer, at(28, 12, 2)), 2 * 60000);
  await s.run("pauseTimer");
  await s.run("extendTimer");
  await s.run("extendTimer");
  assert.equal(s.read().timer.plannedMinutes, 180);
  assert.equal(s.read().timer.remainingMs, 178 * 60000);
  await s.run("cancelTimer");
  await s.run("setTimerConfig", 25);
  await s.run("setTimerMode", "stopwatch");
  await s.run("extendTimer");
  assert.equal(s.read().timer.plannedMinutes, 25);
});

test("invalid duration cannot start a timer", async () => {
  for (const value of [0, 181, 1.5, NaN]) {
    const s = scenario();
    assert.equal((await s.run("startTimer", value)).ok, false);
    assert.equal(s.read().timer.status, "idle");
  }
});

test.each(["running", "paused"])("a %s stopwatch saves at most 480 minutes", async (status) => {
  const s = scenario();
  await s.run("setTimerMode", "stopwatch");
  await s.run("startTimer");
  s.setTime(at(30));
  if (status === "paused") await s.run("pauseTimer");

  const { day, ok } = await s.run("completeTimerEarly");
  assert.equal(ok, true);
  const { timer, dailyLogs } = s.read();
  const log = dailyLogs[day];
  assert.equal(timer.status, "idle");
  assert.equal(log.focusMinutes, 480);
  assert.deepEqual(log.focusByTag, { [timer.tagId]: 480 });
  assert.deepEqual(log.focusSessions.map((session) => session.minutes), [480]);
});

test("legacy timer and profile migrate together and never resurrect after reset", async () => {
  const now = at(28);
  const profile = fresh(now).state;
  profile.version = 1;
  delete profile.settings;
  const legacy = {
    status: "paused",
    remainingMs: 60000,
    plannedMinutes: 25,
    tagId: "tag-math",
  };
  let raw = JSON.stringify(profile);
  const values = {
    getItem: (key) => (key === STORAGE_KEY ? raw : JSON.stringify(legacy)),
    setItem: (_, s) => {
      raw = s;
    },
  };
  const run = (type) =>
    transact({
      lock: (fn) => fn(values),
      clock: () => now,
      reduce: transition,
      command: { id: "migration", type },
    });
  assert.equal(run("sync").timer.remainingMs, 60000);
  assert.equal(JSON.parse(raw).version, 2);
  run("resetAllData");
  assert.equal(run("sync").timer.status, "idle");
});
test("invalid import or corrupted storage preserves original bytes until an explicit restore", async () => {
  const s = scenario();
  await s.run("toggleHabit", "habit-walk");
  const original = s.read();
  await assert.rejects(s.run("importData", { profile: {} }));
  assert.deepEqual(s.read(), original);
  s.storage.setItem(STORAGE_KEY, "broken");
  await assert.rejects(s.run("sync"));
  assert.equal(s.storage.getItem(STORAGE_KEY), "broken");
  await s.run("importData", original);
  assert.equal(s.read().profile.totalXp, 30);
});
test("rollover on reopening emits the streak-loss notice exactly once", async () => {
  const seed = fresh(at(25)).state;
  Object.assign(seed.profile, {
    currentStreak: 3,
    longestStreak: 3,
    lastQualifiedDate: "2026-11-25",
  });
  const s = scenario(at(28), seed);
  assert.equal((await s.run("sync")).notices[0].type, "warning");
  assert.equal(s.read().profile.currentStreak, 0);
  assert.deepEqual((await s.run("sync")).notices, []);
});

test("migration recovers an edited legacy habit from recorded totals, and preserves ambiguous history", async () => {
  const state = fresh(at(28)).state;
  state.version = 1;
  state.profile.coins = 15;
  state.profile.totalXp = 30;
  state.stats.STR = 30;
  state.habits = state.habits.map((h) =>
    h.id === "habit-walk" ? { ...h, stat: "INT", difficulty: "easy" } : h,
  );
  const day = state.dailyLogs["2026-11-28"];
  Object.assign(day, {
    completedHabitIds: ["habit-walk"],
    xpEarned: 30,
    coinsEarned: 15,
  });
  const known = scenario(at(28), state);
  await known.run("toggleHabit", "habit-walk");
  assert.equal(known.read().stats.STR, 0);
  assert.equal(known.read().profile.coins, 0);
  state.stats.INT = 30;
  state.profile.totalXp = 60;
  const unknown = scenario(at(28), state);
  assert.equal((await unknown.run("toggleHabit", "habit-walk")).ok, false);
  assert.equal(unknown.read().profile.coins, 15);
  assert.deepEqual(unknown.read().dailyLogs["2026-11-28"].completedHabitIds, [
    "habit-walk",
  ]);
});

test("schedule plans save, validate, toggle, update, and delete", async () => {
  const s = scenario(at(28));
  const invalid = await s.run("saveSchedulePlan", null, {
    title: "Họp nhóm",
    date: "2026-11-28",
    startTime: "14:00",
    endTime: "13:00",
  });
  assert.equal(invalid.ok, false);

  await s.run("saveSchedulePlan", null, {
    title: "Họp nhóm",
    date: "2026-11-28",
    startTime: "09:00",
    endTime: "10:30",
    category: "study",
    location: "Thư viện",
    note: "Mang laptop",
  });
  const created = s.read().schedulePlans[0];
  assert.equal(created.title, "Họp nhóm");
  assert.equal(created.completed, false);

  await s.run("toggleSchedulePlan", created.id);
  assert.equal(s.read().schedulePlans[0].completed, true);

  await s.run("saveSchedulePlan", created.id, {
    ...created,
    title: "Họp nhóm đồ án",
  });
  assert.equal(s.read().schedulePlans[0].title, "Họp nhóm đồ án");
  assert.equal(s.read().schedulePlans[0].completed, true);

  await s.run("deleteSchedulePlan", created.id);
  assert.equal(s.read().schedulePlans.length, 0);
});

test("recurring plans match actual dates and track each occurrence independently", async () => {
  const s = scenario(at(28, 2));
  const date = "2026-11-20";
  const friday = "2026-11-27";
  await s.run("saveSchedulePlan", null, {
    title: "Ôn bài",
    date,
    repeat: "weekly",
    startTime: "14:00",
  });
  const [plan] = s.read().schedulePlans;
  assert.equal(occursOnDate(plan, date), true);
  assert.equal(occursOnDate(plan, "2026-11-13"), false);
  assert.equal(occursOnDate(plan, friday), true);
  assert.equal(occursOnDate(plan, "2026-11-28"), false);
  await s.run("toggleSchedulePlan", plan.id);
  await s.run("toggleSchedulePlan", plan.id, date);
  await s.run("saveSchedulePlan", plan.id, { ...plan, title: "Ôn Toán" });
  let [updated] = s.read().schedulePlans;
  assert.deepEqual(updated.completedDates, [friday, date]);
  assert.equal(updated.completed, false);
  assert.equal(isPlanCompletedOn(updated, friday), true);
  assert.equal(isPlanCompletedOn(updated, "2026-12-04"), false);
  await s.run("toggleSchedulePlan", plan.id, friday);
  assert.equal(
    (await s.run("toggleSchedulePlan", plan.id, "2026-02-30")).ok,
    false,
  );
  [updated] = s.read().schedulePlans;
  assert.deepEqual(updated.completedDates, [date]);
  const monthly = { date: "2026-10-31", repeat: "monthly" };
  assert.equal(occursOnDate(monthly, "2026-11-30"), false);
  assert.equal(occursOnDate(monthly, "2026-12-31"), true);
  assert.equal(occursOnDate(monthly, "2026-11-31"), false);
  const once = { date: friday, completed: true, startTime: "09:45" };
  assert.equal(isPlanCompletedOn(once, friday), true);
  const allDay = { date: friday };
  const list = [updated, monthly, once, allDay];
  assert.deepEqual(getPlansForDate(list, friday), [once, updated, allDay]);
  assert.equal(list[0], updated);
});

test("deadline edits preserve completion, reopening clears its timestamp and deletion persists", async () => {
  const s = scenario();
  const dueDate = "2026-12-01";
  const { id } = await s.run("saveDeadline", null, {
    title: " Nộp bài ",
    dueDate,
  });
  const [draft] = s.read().deadlines;
  assert.deepEqual(draft, {
    id,
    title: "Nộp bài",
    dueDate,
    priority: "medium",
    subject: "",
    note: "",
    completed: false,
    completedAt: null,
    subtasks: [],
  });
  await s.run("toggleDeadline", id);
  await s.run("saveDeadline", id, {
    ...draft,
    priority: "high",
    subject: "Toán",
  });
  assert.deepEqual(s.read().deadlines[0], {
    ...draft,
    priority: "high",
    subject: "Toán",
    completed: true,
    completedAt: new Date(at(28)).toISOString(),
  });
  await s.run("toggleDeadline", id);
  assert.equal(s.read().deadlines[0].completedAt, null);
  await s.run("deleteDeadline", id);
  assert.equal((await s.run("saveDeadline", id, draft)).ok, false);
  assert.deepEqual(s.read().deadlines, []);
});

test("sleep survives midnight, rounds on check-in and accumulates additional sessions once", async () => {
  const s = scenario(at(27, 23, 30));
  const start = await s.run("startSleep");
  assert.equal(start.notices[0].message, "Chúc ngủ ngon!");
  assert.equal(start.sound, "tick");
  s.setTime(at(28, 7) - 29000);
  await s.run("startSleep");
  const checkIn = await s.run("checkInToday");
  assert.equal(checkIn.notices[0].message, "Đã thức dậy · Ngủ 7g 30p");
  assert.equal(checkIn.sound, "success");
  let log = s.read().dailyLogs["2026-11-28"];
  assert.equal(log.sleepStartAt, new Date(at(27, 23, 30)).toISOString());
  assert.equal(log.sleepEndAt, log.checkedInAt);
  assert.equal(log.sleepMinutes, 450);
  assert.equal(s.read().dailyLogs["2026-11-27"].sleepMinutes, 0);
  assert.equal(s.read().profile.sleepingSince, null);
  await s.run("endSleep");
  await s.run("startSleep");
  s.setTime(at(28, 7, 10));
  await s.run("checkInToday");
  log = s.read().dailyLogs["2026-11-28"];
  assert.equal(log.sleepMinutes, 460);
  assert.equal(s.read().profile.totalXp, 10);
  await s.run("startSleep");
  s.setTime(at(30, 2));
  const wake = await s.run("endSleep");
  assert.equal(wake.sound, "success");
  assert.equal(s.read().dailyLogs["2026-11-29"].sleepMinutes, 1440);
});

test("workouts append to the logical day and delete only from the specified day", async () => {
  const s = scenario(at(28, 3));
  const draft = { name: "Chống đẩy", value: 15, unit: "cái" };
  const { id } = await s.run("addWorkout", draft);
  assert.deepEqual(s.read().dailyLogs["2026-11-27"].workouts, [
    { ...draft, id, loggedAt: new Date(at(28, 3)).toISOString() },
  ]);
  s.setTime(at(28, 12));
  await s.run("deleteWorkout", "2026-11-28", id);
  assert.equal(s.read().dailyLogs["2026-11-27"].workouts.length, 1);
  await s.run("deleteWorkout", "2026-11-27", id);
  assert.deepEqual(s.read().dailyLogs["2026-11-27"].workouts, []);
});

test("finance actions validate amounts, retain settlement on edits and serialize deposits", async () => {
  const s = scenario();
  await s.run("updateSettings", { weeklyBudget: 800000 });
  for (const weeklyBudget of [0, -1, "500", 5.5]) {
    assert.equal(
      (await s.run("updateSettings", { weeklyBudget, waterGoal: 1 })).ok,
      false,
    );
  }
  for (const budgetPeriodDays of [0, -7, 3651, "30", 7.5]) {
    assert.equal(
      (await s.run("updateSettings", { budgetPeriodDays })).ok,
      false,
    );
  }
  assert.equal(
    (await s.run("updateSettings", { budgetConfigured: "yes" })).ok,
    false,
  );
  const configured = await s.run("updateSettings", {
    weeklyBudget: 2000000,
    budgetPeriodDays: 30,
    budgetConfigured: true,
  });
  assert.equal(configured.ok, true);
  assert.equal(configured.sound, "success");
  assert.equal(s.read().settings.weeklyBudget, 2000000);
  assert.equal(s.read().settings.budgetPeriodDays, 30);
  assert.equal(s.read().settings.budgetConfigured, true);
  await s.run("updateSettings", { weeklyBudget: 800000 });
  assert.equal(s.read().settings.weeklyBudget, 800000);
  assert.equal(s.read().settings.waterGoal, 8);
  const transaction = {
    type: "expense",
    category: "study",
    title: "Sách",
    amount: 65000,
  };
  const { id: purchase } = await s.run("addTransaction", transaction);
  assert.deepEqual(s.read().transactions, [
    {
      ...transaction,
      id: purchase,
      account: "cash",
      dateKey: "2026-11-28",
      createdAt: new Date(at(28)).toISOString(),
    },
  ]);
  await s.run("deleteTransaction", purchase);
  const debt = {
    direction: "lent",
    person: "An",
    amount: 50000,
    dateKey: "2026-11-27",
  };
  const { id: loan } = await s.run("saveDebt", null, debt);
  await s.run("toggleDebtSettled", loan);
  await s.run("saveDebt", loan, { ...debt, note: "Tiền vé", settled: false });
  assert.deepEqual(s.read().debts[0], {
    ...debt,
    id: loan,
    note: "Tiền vé",
    settled: true,
    settledAt: new Date(at(28)).toISOString(),
  });
  await s.run("toggleDebtSettled", loan);
  assert.equal(s.read().debts[0].settledAt, null);
  await s.run("deleteDebt", loan);
  const { id: goal } = await s.run("saveSavingsGoal", null, {
    title: "Xe",
    targetAmount: 1000000,
  });
  await Promise.all([
    s.run("adjustSavingsGoal", goal, 4000),
    s.run("adjustSavingsGoal", goal, 5000),
  ]);
  await s.run("saveSavingsGoal", goal, { targetAmount: 2000000 });
  assert.equal(
    (await s.run("adjustSavingsGoal", goal, Number.MAX_SAFE_INTEGER)).ok,
    false,
  );
  assert.equal(s.read().savingsGoals[0].savedAmount, 9000);
  await s.run("adjustSavingsGoal", goal, -10000);
  assert.equal(s.read().savingsGoals[0].savedAmount, 0);
  await s.run("deleteSavingsGoal", goal);
  for (const name of ["transactions", "debts", "savingsGoals"])
    assert.deepEqual(s.read()[name], []);
});

test("wallet balances track transaction edits, deletion, undo and internal transfers", async () => {
  const day = "2026-11-28";
  const s = scenario();
  const balance = () => s.read().walletBalances;
  const expense = { type: "expense", title: "Sách", category: "study", amount: 35000 };
  assert.equal((await s.run("setWalletBalances", { cash: 100000, bank: 500000 })).ok, true);
  const { id } = await s.run("addTransaction", { ...expense, account: "bank" });
  assert.deepEqual(balance(), { cash: 100000, bank: 465000 });
  await s.run("saveTransaction", id, { amount: 45000, account: "bank" });
  assert.deepEqual(balance(), { cash: 100000, bank: 455000 });
  assert.equal((await s.run("saveTransaction", id, { amount: 0, account: "cash" })).ok, false);
  assert.deepEqual(balance(), { cash: 100000, bank: 455000 });
  await s.run("saveTransaction", id, { amount: 20000 });
  assert.equal(s.read().transactions[0].account, "bank");
  assert.deepEqual(balance(), { cash: 100000, bank: 480000 });
  await s.run("saveTransaction", id, { account: "cash" });
  assert.equal(s.read().transactions[0].account, "cash");
  assert.deepEqual(balance(), { cash: 80000, bank: 500000 });

  const { id: income } = await s.run("addTransaction", {
    type: "income", amount: 75000, title: "Tiền sinh nhật", category: "other", account: "bank",
  });
  assert.deepEqual(balance(), { cash: 80000, bank: 575000 });
  const cashDeletion = await s.run("deleteTransaction", id);
  const bankDeletion = await s.run("deleteTransaction", income);
  assert.deepEqual(balance(), { cash: 100000, bank: 500000 });
  const restoreCash = cashDeletion.notices[0].undo;
  const restoreBank = bankDeletion.notices[0].undo;
  await s.run("restoreDeletedItem", restoreCash);
  await s.run("restoreDeletedItem", restoreBank);
  await s.run("restoreDeletedItem", restoreBank);
  assert.deepEqual(balance(), { cash: 80000, bank: 575000 });

  const transactions = s.read().transactions;
  await s.run("transferWalletFunds", { from: "bank", to: "cash", amount: 60000 });
  assert.deepEqual(balance(), { cash: 140000, bank: 515000 });
  await s.run("transferWalletFunds", { from: "cash", to: "bank", amount: 10000 });
  assert.deepEqual(balance(), { cash: 130000, bank: 525000 });
  assert.deepEqual(s.read().transactions, transactions);
  assert.equal(computeCategoryBreakdown(s.read().transactions, 7, day).totalExpense, 20000);
});

test("wallet guards are atomic and concurrent transfers cannot overdraw the source", async () => {
  const s = scenario();
  const balance = () => s.read().walletBalances;
  for (const draft of [null, { cash: -1, bank: 0 }, { cash: 0, bank: 0.5 }, { cash: "0", bank: 0 }])
    assert.equal((await s.run("setWalletBalances", draft)).ok, false);
  await s.run("setWalletBalances", { cash: 30, bank: 100 });
  for (const draft of [
    { from: "cash", to: "cash", amount: 1 },
    { from: "savings", to: "bank", amount: 1 },
    { from: "bank", to: "cash", amount: 0 },
    { from: "bank", to: "cash", amount: 0.5 },
  ])
    assert.equal((await s.run("transferWalletFunds", draft)).ok, false);
  const transfer = () => s.run("transferWalletFunds", { from: "bank", to: "cash", amount: 80 });
  const [first, second] = await Promise.all([transfer(), transfer()]);
  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  assert.equal(second.notices[0].message, "Số dư nguồn không đủ để chuyển.");
  assert.deepEqual(balance(), { cash: 110, bank: 20 });
  const spend = { type: "expense", amount: 30, title: "Ăn trưa", category: "other", account: "bank" };
  const { id } = await s.run("addTransaction", spend);
  assert.deepEqual(balance(), { cash: 110, bank: 0 });

  await s.run("setWalletBalances", { cash: 10, bank: Number.MAX_SAFE_INTEGER });
  assert.equal((await s.run("transferWalletFunds", { from: "cash", to: "bank", amount: 1 })).ok, false);
  assert.equal((await s.run("addTransaction", { ...spend, type: "income", amount: 1 })).ok, false);
  assert.equal((await s.run("deleteTransaction", id)).ok, false);
  assert.deepEqual(balance(), { cash: 10, bank: Number.MAX_SAFE_INTEGER });
  assert.equal((await s.run("sync")).ok, true);
  assert.equal(s.read().transactions.length, 1);
});

test("bank messages distinguish signed transactions from reported balances and references", () => {
  const debit = "VCB TK 123456 -35,000VND. SD: 1,250,000VND. ND: Thanh toán Grab FT1234567890";
  assert.deepEqual(parseBankNotificationText(debit), {
    type: "expense", amount: 35000, title: "Thanh toán Grab",
    category: "transport", account: "bank", reportedBalance: 1250000,
  });
  const credit = "MB Bank TK **1234 +1 200 000 VND. Số dư: 2.500.000đ. Nội dung: Hoàn tiền Fahasa; REF: 7A8B9C0D1E";
  assert.deepEqual(parseBankNotificationText(credit), {
    type: "income", amount: 1200000, title: "Hoàn tiền Fahasa",
    category: "study", account: "bank", reportedBalance: 2500000,
  });
  for (const [text, amount, type, category] of [
    ["-35k an toi", 35000, "expense", "other"],
    ["+500k me gui", 500000, "income", "other"],
    ["1.5tr học", 1500000, "expense", "study"],
    ["1,5tr mua giày", 1500000, "expense", "shopping"],
    ["Hoàn tiền 50.000đ; ND: hóa đơn điện", 50000, "income", "bills"],
    ["Thanh toán 25k; ND: trà sữa", 25000, "expense", "entertainment"],
    ["-25k; ND: Hoàn tiền gửi xe", 25000, "expense", "transport"],
  ]) {
    const result = parseBankNotificationText(text);
    assert.deepEqual([result.amount, result.type, result.category], [amount, type, category]);
  }
  assert.deepEqual(parseBankNotificationText("TPBank: 28/11/2026 21:08 -35.000đ; So du: 0đ; SD khả dụng: 0đ"), {
    type: "expense", amount: 35000, title: "Chuyển khoản ngân hàng",
    category: "other", account: "bank", reportedBalance: 0,
  });
  for (const text of ["", "TK 123456. SD: 1,250,000 VND", "SD: 500đ. Số dư khả dụng: 200đ",
    "GD: -0 đ; SD: 500,000 đ", "ND: Mua sách 50k", "0.0001k", "9007199254740992đ"])
    assert.equal(parseBankNotificationText(text), null);
});

test("Shortcut URLs accept percent-encoded SMS and structured transaction drafts", () => {
  const sms = "+500k Mẹ gửi; SD: 1,200,000VND";
  for (const key of ["import_tx", "sms"]) {
    const params = new URLSearchParams({ [key]: sms });
    assert.deepEqual(parseTransactionUrlParams("?" + params), parseBankNotificationText(sms));
  }
  const structured = "?tx_amount=120000&tx_type=income&tx_title=Ti%E1%BB%81n+m%E1%BA%B7t&tx_category=study&tx_account=cash&tx_balance=0";
  assert.deepEqual(parseTransactionUrlParams(structured), {
    type: "income", amount: 120000, title: "Tiền mặt",
    category: "study", account: "cash", reportedBalance: 0,
  });
  assert.deepEqual(parseTransactionUrlParams("?import_tx=hello&tx_amount=1%2C5tr&tx_title=Wifi&tx_balance=-1"), {
    type: "expense", amount: 1500000, title: "Wifi",
    category: "bills", account: "bank", reportedBalance: null,
  });
  for (const query of ["", "?tx_amount=0", "?tx_amount=-1", "?tx_amount=20ABC", "?tx_amount=9007199254740992"])
    assert.equal(parseTransactionUrlParams(query), null);
});

test("SePay normalizes amounts, dates and categories and sorts from oldest to newest", () => {
  const payload = {
    transactions: [
      {
        id: "2", amount_out: "35000.00", accumulated: "1250000.00",
        transaction_date: "2026-11-30 14:25:00", transaction_content: "  Thanh toán Grab  ",
      },
      {
        id: "99", amount_in: "500000.00", amount_out: "0.00", accumulated: "1285000.00",
        transaction_date: "2026-11-30 08:00:00", transaction_content: "Tiền mua sách",
      },
      { id: "empty", amount_in: "0.00", amount_out: "0.00" },
      { amount_in: "500000.00" },
    ],
  };
  assert.deepEqual(normalizeSePayPayload(payload), [
    {
      externalId: "99", type: "income", amount: 500000, accumulatedBalance: 1285000,
      dateKey: "2026-11-30", title: "Tiền mua sách", category: "study",
    },
    {
      externalId: "2", type: "expense", amount: 35000, accumulatedBalance: 1250000,
      dateKey: "2026-11-30", title: "Thanh toán Grab", category: "transport",
    },
  ]);
  assert.deepEqual(normalizeSePayPayload([
    { reference_number: " 10 ", amount_out: "35.60", accumulated: "-8.00", bank_brand_name: "Vietcombank" },
    { id: 2, amount_in: "50.49", amount_out: "1", accumulated: "", transaction_date: "2026-02-30" },
    { id: "9007199254740994", amount_in: "9007199254740992.00" },
    null,
  ], "2026-12-01"), [
    {
      externalId: "2", type: "income", amount: 50, accumulatedBalance: null,
      dateKey: "2026-12-01", title: "Giao dịch SePay", category: "other",
    },
    {
      externalId: "10", type: "expense", amount: 36, accumulatedBalance: null,
      dateKey: "2026-12-01", title: "Vietcombank", category: "other",
    },
  ]);
  assert.deepEqual(normalizeSePayPayload([
    { id: "1", amount_in: "100000.00", accumulated: "100000.00", transaction_date: "2026-12-01 08:00:00" },
    { id: "2", amount_out: "100000.00", accumulated: "-8.00", transaction_date: "2026-12-01 09:00:00" },
  ]).map((item) => item.accumulatedBalance), [100000, 0]);
  assert.deepEqual(normalizeSePayPayload({ transactions: {} }), []);
});

test("normalizeSePayPayload strips MB Bank and system prefixes while preserving fallback text", () => {
  const cases = [
    ["QAARHN0116 APPMB11 O5CH7L8OG45G Minh dung Zalopay", "Minh dung Zalopay"],
    ["QAARHN0116 APPMB11 NGUYEN HUY PHAN thanh toan", "NGUYEN HUY PHAN thanh toan"],
    ["Qaarhn0116 APPMB11 O5CH7L8OG45G Minh dung Zalopay", "Minh dung Zalopay"],
    ["FT24335123456789 - Mua sach", "Mua sach"],
    ["TRACE: 123456 Cafe", "123456 Cafe"],
    ["QR123456: Tra sua", "Tra sua"],
    ["MBVCB.123456.Cafe", "123456.Cafe"],
    ["TRACE: -", "TRACE"],
  ];
  const payload = cases.map(([transaction_content], index) => ({
    id: String(index + 1),
    amount_out: "10000.00",
    transaction_content,
  }));
  assert.deepEqual(
    normalizeSePayPayload(payload, "2026-12-02").map((item) => item.title),
    cases.map(([, expected]) => expected),
  );
});

test("SePay sync ignores zero accumulated balances when bank reports all zeros", async () => {
  const s = scenario(at(30, 18));
  await s.run("setWalletBalances", { cash: 50000, bank: 1000000 });
  const payload = {
    transactions: [
      {
        id: "201",
        amount_out: "205000.00",
        accumulated: "0.00",
        transaction_date: "2026-11-30 12:00:00",
        transaction_content: "QAARHN0116 APPMB11 O5CH7L8OG45G Minh dung Zalopay",
      },
    ],
  };
  await s.run("syncBankTransactions", payload);
  assert.deepEqual(s.read().walletBalances, { cash: 50000, bank: 795000 });
  assert.equal(s.read().transactions[0].title, "Minh dung Zalopay");

  // Re-syncing the same zero-accumulated payload keeps the calculated balance.
  await s.run("syncBankTransactions", payload);
  assert.deepEqual(s.read().walletBalances, { cash: 50000, bank: 795000 });

  // When a batch includes a positive accumulated balance, a latest 0.00 balance is real.
  await s.run("syncBankTransactions", [
    { id: "202", amount_in: "5000.00", accumulated: "800000.00", transaction_date: "2026-11-30 13:00:00" },
    { id: "203", amount_out: "800000.00", accumulated: "0.00", transaction_date: "2026-11-30 14:00:00" },
  ]);
  assert.deepEqual(s.read().walletBalances, { cash: 50000, bank: 0 });
});

test("SePay sync preserves existing bank balance on initial history import when requested", async () => {
  const withPositiveAccumulated = scenario(at(30, 18));
  await withPositiveAccumulated.run("setWalletBalances", { cash: 10000, bank: 43000 });
  await withPositiveAccumulated.run(
    "syncBankTransactions",
    {
      transactions: [
        {
          id: "hist-1",
          amount_out: "20000.00",
          accumulated: "500000.00",
          transaction_date: "2026-11-29 10:00:00",
          transaction_content: "An sang",
        },
        {
          id: "hist-2",
          amount_in: "100000.00",
          accumulated: "600000.00",
          transaction_date: "2026-11-29 18:00:00",
          transaction_content: "Hoan tien",
        },
      ],
    },
    { preserveBankBalance: true },
  );
  assert.deepEqual(withPositiveAccumulated.read().walletBalances, { cash: 10000, bank: 43000 });
  assert.equal(withPositiveAccumulated.read().transactions.length, 2);
  assert.deepEqual(withPositiveAccumulated.read().syncedBankTxIds, ["hist-1", "hist-2"]);

  const s = scenario(at(30, 18));
  await s.run("setWalletBalances", { cash: 10000, bank: 43000 });
  const initialHistory = {
    transactions: [
      {
        id: "hist-1",
        amount_out: "20000.00",
        accumulated: "0.00",
        transaction_date: "2026-11-29 10:00:00",
        transaction_content: "An sang",
      },
      {
        id: "hist-2",
        amount_in: "100000.00",
        accumulated: "0.00",
        transaction_date: "2026-11-29 18:00:00",
        transaction_content: "Hoan tien",
      },
    ],
  };

  await s.run("syncBankTransactions", initialHistory, { preserveBankBalance: true });
  assert.deepEqual(s.read().walletBalances, { cash: 10000, bank: 43000 });
  assert.equal(s.read().transactions.length, 2);
  assert.deepEqual(s.read().syncedBankTxIds, ["hist-1", "hist-2"]);

  // Next normal sync skips hist-1/hist-2 and applies delta only for new transactions.
  await s.run("syncBankTransactions", {
    transactions: [
      ...initialHistory.transactions,
      {
        id: "new-3",
        amount_out: "15000.00",
        accumulated: "0.00",
        transaction_date: "2026-11-30 09:00:00",
        transaction_content: "Gui xe",
      },
    ],
  });
  assert.deepEqual(s.read().walletBalances, { cash: 10000, bank: 28000 });
  assert.equal(s.read().transactions.length, 3);
});

test("SePay sync imports each external ID once and reconciles the latest balance on repeat", async () => {
  const s = scenario(at(30, 18));
  await s.run("setWalletBalances", { cash: 10000, bank: 80000 });
  const income = {
    id: "100", amount_in: "500000.00", accumulated: "1285000.00",
    transaction_date: "2026-11-30 09:00:00", transaction_content: "Tiền mua sách",
  };
  const expense = {
    id: "101", amount_out: "35000.00", accumulated: "1250000.00",
    transaction_date: "2026-11-30 14:25:00", transaction_content: "Thanh toán Grab",
  };
  const payload = { transactions: [expense, income, income] };
  const [first, repeated] = await Promise.all([
    s.run("syncBankTransactions", payload),
    s.run("syncBankTransactions", payload),
  ]);
  assert.match(first.notices[0].message, /2 giao dịch mới/);
  assert.match(repeated.notices[0].message, /0 giao dịch mới/);
  const firstSync = s.read();
  assert.deepEqual(firstSync.walletBalances, { cash: 10000, bank: 1250000 });
  assert.deepEqual(firstSync.syncedBankTxIds, ["100", "101"]);
  assert.equal(firstSync.lastBankSyncAt, new Date(at(30, 18)).toISOString());
  assert.deepEqual(
    firstSync.transactions.map(({ type, amount, category, account, dateKey }) =>
      [type, amount, category, account, dateKey]),
    [["income", 500000, "study", "bank", "2026-11-30"], ["expense", 35000, "transport", "bank", "2026-11-30"]],
  );

  await s.run("setWalletBalances", { cash: 10000, bank: 5 });
  s.setTime(at(30, 19));
  await s.run("syncBankTransactions", payload);
  const synced = s.read();
  assert.deepEqual(synced.transactions, firstSync.transactions);
  assert.deepEqual(synced.walletBalances, firstSync.walletBalances);
  assert.equal(synced.lastBankSyncAt, new Date(at(30, 19)).toISOString());

  const noReportedBalance = { id: "102", amount_out: "50.00" };
  await s.run("syncBankTransactions", [noReportedBalance]);
  assert.deepEqual(s.read().walletBalances, { cash: 10000, bank: 1249950 });
  assert.equal(s.read().transactions.at(-1).dateKey, "2026-11-30");
  const beforeFailure = s.read();
  s.setTime(at(30, 20));
  assert.equal((await s.run("syncBankTransactions", { error: "Invalid response" })).ok, false);
  assert.deepEqual(s.read(), beforeFailure);
  const empty = await s.run("syncBankTransactions", { transactions: [] });
  assert.match(empty.notices[0].message, /0 giao dịch mới/);
  assert.equal(s.read().lastBankSyncAt, new Date(at(30, 20)).toISOString());
});

test("SePay silent sync updates timestamps and balances without feedback for duplicates", async () => {
  const s = scenario(at(30, 18));
  const transaction = { id: "silent-sync", amount_in: "100", accumulated: "400" };
  const options = { silentIfEmpty: true };
  const first = await s.run("syncBankTransactions", [transaction], options);
  assert.equal(first.notices[0].message, "Đã đồng bộ SePay: 1 giao dịch mới.");
  assert.equal(first.sound, "success");

  s.setTime(at(30, 19));
  const repeated = await s.run("syncBankTransactions", [
    { ...transaction, accumulated: "500" },
  ], options);
  assert.deepEqual(repeated.notices, []);
  assert.equal(repeated.sound, undefined);
  assert.equal(s.read().lastBankSyncAt, new Date(at(30, 19)).toISOString());
  assert.equal(s.read().walletBalances.bank, 500);
  assert.equal(s.read().transactions.length, 1);
});

test("SePay prevents duplicate imports after cache eviction, deletion and backup restore", async () => {
  const old = { id: "1", amount_in: "10.00" };
  const entries = Array.from({ length: 502 }, (_, index) => ({
    ...old,
    id: String(index + 1),
  }));
  const s = scenario();
  await s.run("syncBankTransactions", entries);
  const initial = s.read();
  assert.equal(initial.transactions.length, 502);
  assert.equal(initial.syncedBankTxIds.length, 500);
  assert.equal(initial.syncedBankTxIds[0], "3");
  assert.equal(initial.syncedBankTxIds.at(-1), "502");

  await s.run("deleteTransaction", initial.transactions[0].id);
  const restored = scenario();
  await restored.run("importData", s.read());
  const replay = await restored.run("syncBankTransactions", [old, entries[1]]);
  assert.match(replay.notices[0].message, /0 giao dịch mới/);
  assert.equal(restored.read().transactions.length, 501);
  assert.deepEqual(restored.read().walletBalances, { cash: 0, bank: 5010 });
});

test("undoing deletion restores a SePay transaction and clears its deletion ID", async () => {
  const s = scenario();
  const entry = { id: "77", amount_in: "100.00" };
  await s.run("syncBankTransactions", [entry]);
  const [transaction] = s.read().transactions;
  const deleted = await s.run("deleteTransaction", transaction.id);
  assert.deepEqual(s.read().deletedBankTxIds, ["77"]);
  assert.equal(s.read().walletBalances.bank, 0);

  await s.run("restoreDeletedItem", deleted.notices[0].undo);
  assert.deepEqual(s.read().deletedBankTxIds, []);
  assert.deepEqual(s.read().transactions, [transaction]);
  assert.equal(s.read().walletBalances.bank, 100);
  assert.match((await s.run("syncBankTransactions", [entry])).notices[0].message, /0 giao dịch mới/);
  assert.equal(s.read().transactions.length, 1);
});

test("the SePay API rejects unauthorized requests before fetching and disables caching", async () => {
  const call = async (method, headers = {}) => {
    const sentHeaders = {};
    const response = {
      setHeader: (name, value) => { sentHeaders[name] = value; },
      status: (status) => ({ json: (body) => ({ status, body, headers: sentHeaders }) }),
    };
    const result = await sepaySyncHandler({ method, headers }, response);
    assert.equal(result.headers["Cache-Control"], "no-store, max-age=0");
    return result;
  };
  const key = "test-sync-key";
  const token = "test-sepay-token";
  const payload = { transactions: [] };
  const upstream = vi.spyOn(globalThis, "fetch").mockResolvedValue({
    ok: true,
    json: async () => payload,
  });
  try {
    vi.stubEnv("SEPAY_SYNC_KEY", undefined);
    vi.stubEnv("SEPAY_API_TOKEN", token);
    vi.stubEnv("SEPAY_ACCOUNT_NUMBER", "001234567");
    const get = await call("GET");
    assert.equal(get.status, 405);
    assert.equal(get.headers.Allow, "POST");
    const unconfigured = await call("POST");
    assert.equal(unconfigured.status, 500);
    assert.deepEqual(unconfigured.body, { error: "Chưa cấu hình SEPAY_SYNC_KEY trên Vercel." });

    vi.stubEnv("SEPAY_SYNC_KEY", key);
    for (const value of [undefined, "short", "wrong-sync-k!", [key, key]]) {
      const unauthorized = await call("POST", { "x-lifeos-sync-key": value });
      assert.equal(unauthorized.status, 401);
      assert.deepEqual(unauthorized.body, { error: "Khóa đồng bộ SePay không đúng hoặc chưa nhập." });
    }
    assert.equal(upstream.mock.calls.length, 0);

    const success = await call("POST", { "x-lifeos-sync-key": key });
    assert.equal(success.status, 200);
    assert.deepEqual(success.body, payload);
    const [url, options] = upstream.mock.calls[0];
    assert.equal(url, "https://my.sepay.vn/userapi/transactions/list?limit=25&account_number=001234567");
    assert.equal(options.method, "GET");
    assert.equal(options.headers.Authorization, "Bearer " + token);
    assert.equal(options.headers["x-lifeos-sync-key"], undefined);

    upstream.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) });
    const upstreamDenied = await call("POST", { "x-lifeos-sync-key": key });
    assert.equal(upstreamDenied.status, 502);
    assert.match(upstreamDenied.body.error, /SEPAY_API_TOKEN/);
  } finally {
    upstream.mockRestore();
    vi.unstubAllEnvs();
  }
});

test("backups predating wallets retain their transactions with a zero balance and cash default", async () => {
  const day = "2026-11-28";
  const backup = fresh(at(28)).state;
  delete backup.walletBalances;
  delete backup.syncedBankTxIds;
  delete backup.deletedBankTxIds;
  delete backup.lastBankSyncAt;
  const transaction = {
    id: "older-transaction", type: "income", amount: 100, category: "other",
    title: "Tiền cũ", dateKey: day, createdAt: new Date(at(28)).toISOString(),
  };
  backup.transactions = [transaction];
  for (const version of [undefined, 1, 2]) {
    const imported = parseBackup(JSON.stringify({ ...backup, version }), day);
    assert.deepEqual(imported.walletBalances, { cash: 0, bank: 0 });
    assert.deepEqual(imported.syncedBankTxIds, []);
    assert.deepEqual(imported.deletedBankTxIds, []);
    assert.equal(imported.lastBankSyncAt, null);
    assert.deepEqual(imported.transactions, [{ ...transaction, account: "cash" }]);
  }
  const s = scenario(at(28), backup);
  assert.equal((await s.run("sync")).ok, true);
  assert.deepEqual(s.read().walletBalances, { cash: 0, bank: 0 });
  for (const walletBalances of [null, {}, { cash: 0, bank: -1 }, { cash: 0, bank: Number.MAX_SAFE_INTEGER + 1 }])
    assert.throws(() => parseBackup(JSON.stringify({ ...backup, walletBalances }), day), /walletBalances/);
  for (const field of ["syncedBankTxIds", "deletedBankTxIds"])
    assert.throws(() => parseBackup(JSON.stringify({ ...backup, [field]: [1] }), day), new RegExp(field));
  assert.throws(() => parseBackup(JSON.stringify({ ...backup, lastBankSyncAt: day }), day), /lastBankSyncAt/);
  backup.transactions[0] = { ...transaction, account: "savings" };
  assert.throws(() => parseBackup(JSON.stringify(backup), day), /transactions.*account/);
});

test("chores use calendar dates and birthdays use their next real month/day", async () => {
  const s = scenario(at(28, 2));
  const today = "2026-11-28";
  const { id } = await s.run("saveChore", null, {
    title: "Giặt đồ",
    intervalDays: 3,
  });
  let chore = s.read().recurringChores[0];
  assert.deepEqual(getChoreStatus(chore, today), {
    nextDueDate: today,
    daysRemaining: 0,
    isDue: true,
  });
  await s.run("markChoreDone", id);
  await s.run("saveChore", id, { note: "Buổi sáng" });
  chore = s.read().recurringChores[0];
  assert.equal(chore.lastDoneDate, today);
  assert.deepEqual(getChoreStatus(chore, today), {
    nextDueDate: "2026-12-01",
    daysRemaining: 3,
    isDue: false,
  });
  assert.deepEqual(getChoreStatus(chore, "2026-12-02"), {
    nextDueDate: "2026-12-01",
    daysRemaining: -1,
    isDue: true,
  });
  await s.run("deleteChore", id);
  const { id: birthdayId } = await s.run("saveBirthday", null, {
    name: "An",
    month: 2,
    day: 29,
  });
  await s.run("saveBirthday", birthdayId, { name: "Anh" });
  const [birthday] = s.read().birthdays;
  assert.equal(birthday.name, "Anh");
  assert.equal(daysUntilBirthday(birthday, "2027-02-28"), 366);
  assert.equal(daysUntilBirthday(birthday, "2028-02-29"), 0);
  assert.equal(daysUntilBirthday({ month: 1, day: 1 }, "2026-12-31"), 1);
  assert.equal(
    (await s.run("saveBirthday", birthdayId, { month: 4, day: 31 })).ok,
    false,
  );
  await s.run("deleteBirthday", birthdayId);
  assert.deepEqual(s.read().birthdays, []);
  assert.deepEqual(s.read().recurringChores, []);
});

test("vault notes validate links and tags, persist edits and refresh updatedAt", async () => {
  const s = scenario();
  const { id } = await s.run("saveVaultNote", null, {
    title: "Tài liệu",
    content: "Ôn tập",
  });
  assert.deepEqual(s.read().vaultNotes[0], {
    id,
    title: "Tài liệu",
    content: "Ôn tập",
    url: "",
    tag: "other",
    pinned: false,
    updatedAt: new Date(at(28)).toISOString(),
  });
  s.setTime(at(29));
  for (const changes of [{ url: "ftp://example.org" }, { tag: "unknown" }])
    assert.equal((await s.run("saveVaultNote", id, changes)).ok, false);
  await s.run("saveVaultNote", id, {
    url: "https://example.org",
    tag: "doc",
    pinned: true,
  });
  const [note] = s.read().vaultNotes;
  assert.equal(note.pinned, true);
  assert.equal(note.updatedAt, new Date(at(29)).toISOString());
  await s.run("deleteVaultNote", id);
  assert.deepEqual(s.read().vaultNotes, []);
});

test("weekly summary includes exactly seven days and averages only recorded sleep", () => {
  const today = "2026-11-28";
  const state = fresh(at(28)).state;
  const empty = {
    focusMinutes: 0,
    topFocusTag: null,
    avgSleepMinutes: 0,
    workoutCount: 0,
    weeklyExpense: 0,
    weeklyIncome: 0,
    weeklyBudget: 500000,
    completedDeadlines: 0,
    checkInDays: 0,
    avgEnergy: 0,
    highlights: [],
  };
  assert.deepEqual(computeWeeklySummary(state, today), empty);
  for (const day of [21, 22, 28, 29]) {
    const date = "2026-11-" + day;
    const iso = new Date(at(day)).toISOString();
    state.dailyLogs[date] = {
      focusMinutes: 30,
      focusByTag:
        day === 22 ? { "tag-math": 20, retired: 10 } : { retired: 30 },
      focusSessions: [{ tagId: "retired", tagName: "Đọc sách" }],
      sleepMinutes: day === 22 ? 400 : 451,
      workouts: [{}],
      checkedInAt: iso,
    };
    state.transactions.push({
      type: day === 22 ? "expense" : "income",
      amount: day,
      dateKey: date,
    });
    state.deadlines.push({
      completed: true,
      completedAt: iso,
      dueDate: "2026-12-10",
    });
  }
  state.deadlines.push({ completed: false, completedAt: null, dueDate: today });
  state.dailyLogs["2026-11-24"] = { sleepMinutes: 0 };
  state.settings.weeklyBudget = 700000;
  assert.deepEqual(computeWeeklySummary(state, today), {
    focusMinutes: 60,
    topFocusTag: "Đọc sách",
    avgSleepMinutes: 426,
    workoutCount: 2,
    weeklyExpense: 22,
    weeklyIncome: 28,
    weeklyBudget: 700000,
    completedDeadlines: 2,
    checkInDays: 2,
    avgEnergy: 0,
    highlights: [],
  });
});

test("weekly summary counts calendar-day transactions and completed deadlines logged at 01:00 AM before reset", async () => {
  const earlyMorning = at(29, 1);
  const s = scenario(earlyMorning);
  const logicalToday = getLogicalDateKey(new Date(earlyMorning), 4);
  assert.equal(logicalToday, "2026-11-28");
  assert.equal(formatDateKey(new Date(earlyMorning)), "2026-11-29");

  await s.run("addTransaction", {
    type: "expense",
    category: "other",
    title: "Ăn đêm",
    amount: 45000,
  });
  const { id: deadlineId } = await s.run("saveDeadline", null, {
    title: "Nộp bài sớm",
    dueDate: "2026-11-29",
  });
  await s.run("toggleDeadline", deadlineId);
  await s.run("addWorkout", { name: "Giãn cơ", value: 10, unit: "phút" });

  const summary = computeWeeklySummary(s.read(), logicalToday, earlyMorning);
  assert.equal(summary.weeklyExpense, 45000);
  assert.equal(summary.completedDeadlines, 1);
  assert.equal(summary.workoutCount, 1);
});

test("export eligibility and ICS agree for recurring, all-day and overnight plans", () => {
  const now = new Date(2026, 10, 28, 0, 15);
  const base = { date: "2026-11-27", title: "Lịch" };
  const plans = [
    {
      ...base,
      id: "weekly",
      repeat: "weekly",
      completed: true,
      completedDates: [base.date],
    },
    { ...base, id: "monthly", startTime: "09:00", repeat: "monthly" },
    { ...base, id: "ongoing", startTime: "23:30" },
    { ...base, id: "ended", startTime: "23:15" },
    { ...base, id: "yesterday" },
    { ...base, id: "today", date: "2026-11-28" },
  ];
  const included = [plans[0], plans[1], plans[2], plans[5]];
  assert.deepEqual(getExportablePlans(plans, now), included);
  assert.deepEqual(getExportableSchedulePlans(plans, now), included);
  const events = buildScheduleIcs(plans, now)
    .split("BEGIN:VEVENT\r\n")
    .slice(1);
  assert.equal(events.length, included.length);
  for (const [index, plan] of included.entries()) {
    assert.ok(events[index].includes(`UID:${plan.id}@lifeos.local\r\n`));
    if (plan.repeat)
      assert.ok(
        events[index].includes(`RRULE:FREQ=${plan.repeat.toUpperCase()}\r\n`),
      );
    else assert.ok(!events[index].includes("RRULE"));
  }
});

test("legacy JSON gets independent defaults and round-trips without a second storage write", async () => {
  const day = "2026-11-28";
  const legacy = fresh(at(28)).state;
  legacy.schedulePlans = ["a", "b"].map((id) => ({ id, title: id, date: day }));
  delete legacy.profile.sleepingSince;
  delete legacy.settings.weeklyBudget;
  delete legacy.settings.budgetPeriodDays;
  delete legacy.settings.budgetConfigured;
  for (const field of ["strictMode", "dailyFocusTargetMinutes", "sleepCurfewHour"])
    delete legacy.settings[field];
  for (const field of ["commitments", "commitmentsLocked", "abortedFocusSessions", "droppedTasks"])
    delete legacy.dailyLogs[day][field];
  const lists = [
    "deadlines",
    "transactions",
    "debts",
    "savingsGoals",
    "recurringChores",
    "birthdays",
    "vaultNotes",
  ];
  for (const name of lists) delete legacy[name];
  for (const name of ["sleepMinutes", "sleepStartAt", "sleepEndAt", "workouts"])
    delete legacy.dailyLogs[day][name];
  for (const version of [undefined, 1, 2]) {
    const normalized = parseBackup(JSON.stringify({ ...legacy, version }), day);
    assert.equal(normalized.profile.sleepingSince, null);
    assert.equal(normalized.settings.weeklyBudget, 500000);
    assert.equal(normalized.settings.budgetPeriodDays, 7);
    assert.equal(normalized.settings.budgetConfigured, false);
    assert.equal(normalized.settings.lastExportedAt, null);
    assert.equal(normalized.settings.vaultPinHash, null);
    assert.deepEqual(normalized.examLogs, []);
    assert.deepEqual(normalized.prepLists, []);
    const log = normalized.dailyLogs[day];
    assert.deepEqual([normalized.settings.strictMode, normalized.settings.dailyFocusTargetMinutes,
      normalized.settings.sleepCurfewHour], [true, 90, 23]);
    assert.deepEqual([log.commitments, log.commitmentsLocked, log.abortedFocusSessions, log.droppedTasks],
      [[], false, [], []]);
    assert.equal(normalized.schedulePlans[0].carriedDays, 0);
    assert.deepEqual(
      [log.sleepMinutes, log.sleepStartAt, log.sleepEndAt, log.workouts],
      [0, null, null, []],
    );
    for (const name of lists) assert.deepEqual(normalized[name], []);
    const [a, b] = normalized.schedulePlans;
    assert.equal(a.repeat, "none");
    a.completedDates.push(day);
    assert.deepEqual(b.completedDates, []);
  }
  const s = scenario(at(28), legacy);
  await s.run("sync");
  await s.run("sync");
  assert.equal(s.writes(), 1);
});

test("invalid drafts are atomic and the same malformed fields are rejected on import", async () => {
  const day = "2026-11-28";
  const s = scenario();
  const examples = [
    [
      "saveDeadline",
      "deadlines",
      { title: "Thi", dueDate: day },
      { priority: "urgent" },
      { dueDate: "2026-02-29" },
    ],
    [
      "addWorkout",
      "workouts",
      { name: "Chạy", value: 2, unit: "km" },
      { value: -1 },
      { unit: "" },
      { unit: "a".repeat(21) },
    ],
    [
      "addTransaction",
      "transactions",
      { type: "income", amount: 5, category: "other", title: "Lương" },
      { amount: 1.5 },
      { type: "deposit" },
      { category: "unknown" },
    ],
    [
      "saveDebt",
      "debts",
      { direction: "borrowed", person: "An", amount: 3 },
      { direction: "loan" },
      { person: " " },
      { amount: 0 },
    ],
    [
      "saveSavingsGoal",
      "savingsGoals",
      { title: "Quỹ", targetAmount: 5 },
      { targetAmount: 0 },
      { savedAmount: -1 },
    ],
    [
      "saveChore",
      "recurringChores",
      { title: "Dọn nhà", intervalDays: 2 },
      { intervalDays: 0 },
      { lastDoneDate: "x" },
    ],
    [
      "saveBirthday",
      "birthdays",
      { name: "An", month: 2, day: 29 },
      { day: 30 },
      { month: 13 },
    ],
    [
      "saveVaultNote",
      "vaultNotes",
      { title: "Ý tưởng" },
      { url: "javascript:alert(1)" },
      { pinned: 1 },
    ],
    [
      "saveSchedulePlan",
      "schedulePlans",
      { title: "Học", date: day },
      { repeat: "yearly" },
      { carriedDays: -1 },
      { completedDates: [day, day] },
      { completedDates: ["2026-02-30"] },
    ],
  ];
  for (const [action, collection, draft, ...invalid] of examples) {
    const args = action.startsWith("save") ? [null] : [];
    assert.equal((await s.run(action, ...args, draft)).ok, true);
    const rows = (state) =>
      collection === "workouts"
        ? state.dailyLogs[day].workouts
        : state[collection];
    const writes = s.writes();
    for (const change of invalid) {
      assert.equal(
        (await s.run(action, ...args, { ...draft, ...change })).ok,
        false,
      );
      const backup = s.read();
      Object.assign(rows(backup)[0], change);
      assert.throws(
        () => parseBackup(JSON.stringify(backup), day),
        /Dữ liệu không hợp lệ/,
      );
    }
    const backup = s.read();
    rows(backup).push(rows(backup)[0]);
    assert.throws(
      () => parseBackup(JSON.stringify(backup), day),
      /Dữ liệu không hợp lệ/,
    );
    assert.equal(s.writes(), writes);
  }
  for (const mutate of [
    (state) => {
      state.profile.sleepingSince = "2026-02-30T10:00:00Z";
    },
    (state) => {
      state.dailyLogs[day].sleepEndAt = day;
    },
    (state) => {
      state.dailyLogs[day].sleepMinutes = -1;
    },
    (state) => {
      state.settings.weeklyBudget = 0;
    },
    (state) => {
      state.transactions = null;
    },
    (state) => {
      state.vaultNotes[0].updatedAt = "yesterday";
    },
  ]) {
    const backup = s.read();
    mutate(backup);
    assert.throws(
      () => parseBackup(JSON.stringify(backup), day),
      /Dữ liệu không hợp lệ/,
    );
  }
  const { timer, ...state } = s.read();
  assert.equal(timer.status, "idle");
  assert.deepEqual(parseBackup(JSON.stringify(state), day), state);
});

test("early focus completion uses whole elapsed minutes and a duration-only toast", async () => {
  const s = scenario();
  await s.run("startTimer", 180);
  s.setTime(at(28, 12, 5) - 1);
  const tooEarly = await s.run("completeTimerEarly");
  assert.equal(tooEarly.ok, false);
  assert.equal(tooEarly.notices[0].message, "Chưa đủ 5 phút để lưu phiên tập trung.");
  s.setTime(at(28, 12, 5));
  const result = await s.run("completeTimerEarly");
  assert.equal(result.notices[0].message, "Hoàn thành 5 phút tập trung.");
  assert.equal(result.state.dailyLogs["2026-11-28"].focusMinutes, 5);
  assert.ok(result.state.profile.totalXp > 0);
});

test("useLifeOSStore exposes the expansion actions alongside data and the focus timer", () => {
  let store;
  function Probe() {
    store = useLifeOSStore();
    return null;
  }
  renderToString(createElement(Probe));
  for (const name of [
    "saveSchedulePlan",
    "toggleSchedulePlan",
    "checkInToday",
    "completeTimerEarly",
    "saveDeadline",
    "toggleDeadline",
    "toggleDeadlineSubtask",
    "deleteDeadline",
    "startSleep",
    "endSleep",
    "addWorkout",
    "saveWorkout",
    "deleteWorkout",
    "updateSettings",
    "addTransaction",
    "saveTransaction",
    "deleteTransaction",
    "setWalletBalances",
    "transferWalletFunds",
    "syncBankTransactions",
    "saveDebt",
    "toggleDebtSettled",
    "deleteDebt",
    "saveSavingsGoal",
    "adjustSavingsGoal",
    "deleteSavingsGoal",
    "saveChore",
    "markChoreDone",
    "deleteChore",
    "saveBirthday",
    "deleteBirthday",
    "saveVaultNote",
    "deleteVaultNote",
  ])
    assert.equal(typeof store[name], "function", name);
  assert.equal(store.timer.status, "idle");
  assert.equal(store.state.profile.sleepingSince, null);
  assert.equal(store.state.settings.weeklyBudget, 500000);
  assert.deepEqual(store.todayLog.workouts, []);
});

test("expansion actions emit toast notices and feedback sounds", async () => {
  const s = scenario();
  const tx = await s.run("addTransaction", {
    type: "expense",
    category: "other",
    title: "Gửi xe",
    amount: 5000,
  });
  assert.equal(tx.sound, "success");
  assert.equal(tx.notices.length, 1);

  const deadline = await s.run("saveDeadline", null, {
    title: "Ôn tập",
    dueDate: "2026-11-30",
  });
  assert.equal(deadline.sound, "success");
  assert.equal(deadline.notices.length, 1);

  const deadlineDone = await s.run("toggleDeadline", deadline.id);
  assert.equal(deadlineDone.sound, "success");
  assert.equal(deadlineDone.notices[0].message, "Đã hoàn thành deadline.");
  const deadlineReopen = await s.run("toggleDeadline", deadline.id);
  assert.equal(deadlineReopen.sound, "tick");
  assert.equal(deadlineReopen.notices[0].type, "info");

  const workout = await s.run("addWorkout", {
    name: "Đi bộ",
    value: 30,
    unit: "phút",
  });
  assert.equal(workout.sound, "success");
  assert.equal(workout.notices.length, 1);

  const debt = await s.run("saveDebt", null, {
    direction: "lent",
    person: "Bình",
    amount: 50000,
  });
  assert.equal(debt.sound, "success");
  assert.equal(debt.notices.length, 1);

  const debtSettled = await s.run("toggleDebtSettled", debt.id);
  assert.equal(debtSettled.sound, "success");
  assert.equal(debtSettled.notices[0].message, "Đã đánh dấu đã trả.");
  const debtUndo = await s.run("toggleDebtSettled", debt.id);
  assert.equal(debtUndo.sound, "tick");
  assert.equal(debtUndo.notices[0].type, "info");

  const goal = await s.run("saveSavingsGoal", null, {
    title: "Tai nghe",
    targetAmount: 500000,
  });
  assert.equal(goal.sound, "success");
  assert.equal(goal.notices.length, 1);

  const deposit = await s.run("adjustSavingsGoal", goal.id, 50000);
  assert.equal(deposit.sound, "success");
  assert.equal(deposit.notices.length, 1);
  const withdraw = await s.run("adjustSavingsGoal", goal.id, -10000);
  assert.equal(withdraw.sound, "tick");
  assert.equal(withdraw.notices[0].type, "info");

  const chore = await s.run("saveChore", null, {
    title: "Lau bàn",
    intervalDays: 7,
  });
  assert.equal(chore.sound, "success");
  assert.equal(chore.notices.length, 1);

  const choreDone = await s.run("markChoreDone", chore.id);
  assert.equal(choreDone.sound, "success");
  assert.equal(choreDone.notices.length, 1);

  const birthday = await s.run("saveBirthday", null, {
    name: "Chi",
    month: 5,
    day: 12,
  });
  assert.equal(birthday.sound, "success");
  assert.equal(birthday.notices.length, 1);

  const note = await s.run("saveVaultNote", null, {
    title: "Mẹo học",
    content: "Pomodoro",
  });
  assert.equal(note.sound, "success");
  assert.equal(note.notices.length, 1);

  const editedNote = await s.run("saveVaultNote", note.id, {
    content: "Pomodoro 25p",
  });
  assert.equal(editedNote.sound, "tick");
  assert.equal(editedNote.notices[0].message, "Đã cập nhật ghi chú kho.");

  for (const [action, args] of [
    ["deleteDeadline", [deadline.id]],
    ["deleteWorkout", ["2026-11-28", workout.id]],
    ["deleteTransaction", [tx.id]],
    ["deleteDebt", [debt.id]],
    ["deleteSavingsGoal", [goal.id]],
    ["deleteChore", [chore.id]],
    ["deleteBirthday", [birthday.id]],
    ["deleteVaultNote", [note.id]],
  ]) {
    const deleted = await s.run(action, ...args);
    assert.equal(deleted.sound, "tick", action);
    assert.equal(deleted.notices[0]?.type, "info", action);
    const noop = await s.run(action, ...args);
    assert.equal(noop.sound, undefined, `${action} noop`);
    assert.deepEqual(noop.notices, [], `${action} noop`);
  }
});

test("undo restore preserves active timer and restores deleted entries across collections", async () => {
  const s = scenario();
  await s.run("startTimer", 25);
  const { id: planId } = await s.run("saveSchedulePlan", null, {
    title: "Ôn tiếng Anh",
    date: "2026-11-28",
  });
  await s.run("addQuickNote", "Mua bút");
  const noteId = s.read().quickNotes[0].id;
  const { id: workoutId } = await s.run("addWorkout", {
    name: "Hít đất",
    value: 20,
    unit: "cái",
  });

  const delPlan = await s.run("deleteSchedulePlan", planId);
  const delNote = await s.run("deleteQuickNote", noteId);
  const delWorkout = await s.run("deleteWorkout", "2026-11-28", workoutId);
  assert.equal(s.read().schedulePlans.length, 0);
  assert.equal(s.read().quickNotes.length, 0);
  assert.equal(s.read().dailyLogs["2026-11-28"].workouts.length, 0);

  await s.run("restoreDeletedItem", delPlan.notices[0].undo);
  await s.run("restoreDeletedItem", delNote.notices[0].undo);
  await s.run("restoreDeletedItem", delWorkout.notices[0].undo);
  assert.equal(s.read().schedulePlans[0].title, "Ôn tiếng Anh");
  assert.equal(s.read().quickNotes[0].text, "Mua bút");
  assert.equal(s.read().dailyLogs["2026-11-28"].workouts[0].name, "Hít đất");
  assert.equal(s.read().timer.status, "running");
});

test("PIN hashing, backup export stamp, stopwatch focus + deadline linking, workout PR & heatmap", async () => {
  const hash = await hashVaultPin("1234");
  assert.equal(await verifyVaultPin("1234", hash), true);
  assert.equal(await verifyVaultPin("9999", hash), false);

  const s = scenario(at(28, 10, 0));
  await s.run("updateSettings", { vaultPinHash: hash });
  assert.equal(s.read().settings.vaultPinHash, hash);
  await s.run("markBackupExported");
  assert.equal(
    s.read().settings.lastExportedAt,
    new Date(at(28, 10, 0)).toISOString(),
  );

  const { id: dlId } = await s.run("saveDeadline", null, {
    title: "Đồ án cuối kỳ",
    dueDate: "2026-12-01",
  });
  await s.run("setTimerMode", "stopwatch");
  await s.run("setTimerDeadline", dlId);
  await s.run("startTimer");
  s.setTime(at(28, 10, 4));
  await s.run("pauseTimer");
  assert.equal(elapsedAt(s.read().timer, at(28, 10, 4)), 4 * 60000);
  assert.equal((await s.run("completeTimerEarly")).ok, false);

  s.setTime(at(28, 10, 10));
  await s.run("startTimer");
  s.setTime(at(28, 10, 13));
  const savedSession = await s.run("completeTimerEarly");
  assert.equal(savedSession.ok, true);
  assert.equal(s.read().timer.status, "idle");
  assert.equal(s.read().dailyLogs["2026-11-28"].focusMinutes, 7);
  assert.equal(s.read().dailyLogs["2026-11-28"].focusSessions[0].deadlineId, dlId);

  const firstW = await s.run("addWorkout", { name: "Kéo xà", value: 10, unit: "cái" });
  assert.equal(firstW.notices[0].message, "Đã lưu buổi tập.");
  const prW = await s.run("addWorkout", { name: "kéo xà", value: 15, unit: "cái" });
  assert.equal(prW.notices[0].message, "Kỷ lục mới! kéo xà: 15 cái");
  const records = getWorkoutRecords(s.read().dailyLogs);
  assert.equal(records[0].maxValue, 15);
  const heatmap = getWorkoutHeatmap(s.read().dailyLogs, "2026-11-28", 12);
  assert.equal(heatmap.days.length, 84);
  assert.equal(heatmap.totalWorkouts, 2);
});

test("examLogs, daily reflection, spaced review, finance category breakdown, debt/goal wallet links & prepLists", async () => {
  const s = scenario(at(28, 22, 15));
  const { id: examId } = await s.run("saveExamLog", null, {
    subject: "Toán",
    title: "Đề thử 1",
    score: 8.255,
    maxScore: 10,
    dateKey: "2026-11-28",
    mistakeNote: "Quên điều kiện xác định",
  });
  assert.equal(s.read().examLogs[0].score, 8.26);
  const delExam = await s.run("deleteExamLog", examId);
  assert.equal(s.read().examLogs.length, 0);
  await s.run("restoreDeletedItem", delExam.notices[0].undo);
  assert.equal(s.read().examLogs.length, 1);

  await s.run("saveDailyReflection", { energy: 5, highlight: "Hoàn thành đề Toán" });
  const summary = computeWeeklySummary(s.read(), "2026-11-28", at(28, 22, 15));
  assert.equal(summary.avgEnergy, 5);
  assert.equal(summary.highlights[0].text, "Hoàn thành đề Toán");

  await s.run("createSpacedReviewPlans", "Chương 1 Giải tích", "2026-11-28");
  assert.deepEqual(
    s.read().schedulePlans.map((p) => p.date),
    ["2026-11-29", "2026-12-01", "2026-12-05", "2026-12-12"],
  );

  const { id: debtId } = await s.run("saveDebt", null, {
    direction: "lent",
    person: "Huy",
    amount: 120000,
  });
  await s.run("toggleDebtSettled", debtId, true);
  assert.equal(s.read().transactions[0].type, "income");
  assert.equal(s.read().transactions[0].amount, 120000);
  assert.deepEqual(s.read().walletBalances, { cash: 120000, bank: 0 });

  const { id: goalId } = await s.run("saveSavingsGoal", null, {
    title: "Laptop",
    targetAmount: 5000000,
    savedAmount: 100000,
  });
  await s.run("adjustSavingsGoal", goalId, 200000, true);
  await s.run("adjustSavingsGoal", goalId, -50000, true);
  assert.equal(s.read().transactions.length, 3);
  assert.equal(s.read().transactions[1].type, "expense");
  assert.equal(s.read().transactions[2].type, "income");
  assert.deepEqual(s.read().walletBalances, { cash: 50000, bank: 0 });

  const breakdown = computeCategoryBreakdown(
    s.read().transactions,
    7,
    "2026-11-28",
  );
  assert.equal(breakdown.totalExpense, 200000);
  assert.equal(breakdown.categories[0].percent, 100);

  const { id: prepId } = await s.run("savePrepList", null, {
    title: "Đi học",
    items: [{ text: "Laptop" }, { text: "Sạc" }],
  });
  const firstItemId = s.read().prepLists[0].items[0].id;
  await s.run("togglePrepListItem", prepId, firstItemId);
  assert.equal(s.read().prepLists[0].items[0].done, true);
  await s.run("resetPrepList", prepId);
  assert.equal(s.read().prepLists[0].items[0].done, false);
  const delPrep = await s.run("deletePrepList", prepId);
  assert.equal(s.read().prepLists.length, 0);
  await s.run("restoreDeletedItem", delPrep.notices[0].undo);
  assert.equal(s.read().prepLists.length, 1);
});

test("device reminder settings validate, normalize old backups, and collectDueReminders deduplicates", async () => {
  const s = scenario(at(30, 7, 20));
  await s.run("sync");
  assert.equal(s.read().settings.notificationsEnabled, false);
  assert.equal(s.read().settings.reminderLeadMinutes, 15);
  assert.equal(
    (await s.run("updateSettings", { notificationsEnabled: "yes" })).ok,
    false,
  );
  assert.equal(
    (await s.run("updateSettings", { reminderLeadMinutes: 180 })).ok,
    false,
  );
  assert.equal(
    (
      await s.run("updateSettings", {
        notificationsEnabled: true,
        reminderLeadMinutes: 30,
      })
    ).ok,
    true,
  );
  assert.equal(s.read().settings.notificationsEnabled, true);
  assert.equal(s.read().settings.reminderLeadMinutes, 30);

  const legacy = structuredClone(s.read());
  delete legacy.settings.notificationsEnabled;
  delete legacy.settings.reminderLeadMinutes;
  const restored = parseBackup(JSON.stringify(legacy), "2026-11-30");
  assert.equal(restored.settings.notificationsEnabled, false);
  assert.equal(restored.settings.reminderLeadMinutes, 15);

  await s.run("saveSchedulePlan", null, {
    title: "Họp nhóm",
    date: "2026-11-30",
    startTime: "07:30",
  });
  await s.run("saveDeadline", null, {
    title: "Nộp báo cáo",
    dueDate: "2026-11-30",
  });
  await s.run("saveChore", null, {
    title: "Dọn bàn",
    intervalDays: 3,
  });
  await s.run("saveBirthday", null, {
    name: "Minh",
    month: 11,
    day: 30,
  });

  const atMorning = at(30, 7, 20);
  const due = collectDueReminders(s.read(), atMorning, new Set());
  const lessonReminder = due.find((r) => r.key.startsWith("lesson:2026-11-30:"));
  assert.equal(lessonReminder?.body, "Trải nghiệm · 07:30–08:15");
  assert.ok(due.some((r) => r.key.startsWith("plan:2026-11-30:")));
  assert.ok(due.some((r) => r.key === "deadlines:2026-11-30"));
  assert.ok(due.some((r) => r.key === "chores:2026-11-30"));
  assert.ok(due.some((r) => r.key.startsWith("birthday:2026-11-30:")));

  const delivered = new Set(due.map((r) => r.key));
  assert.deepEqual(collectDueReminders(s.read(), atMorning, delivered), []);

  const bedtimeDue = collectDueReminders(s.read(), at(30, 22, 5), delivered);
  assert.ok(bedtimeDue.some((r) => r.key === "bedtime:2026-11-30"));

  const preview = buildTodayReminderPreview(s.read(), atMorning);
  const digest = buildDailyDigestBody(preview);
  assert.ok(digest.includes("1 deadline"));
  assert.ok(digest.includes("1 kế hoạch"));
  assert.ok(digest.includes("5 tiết học"));
  assert.ok(digest.includes("1 việc định kỳ"));
  assert.ok(digest.includes("1 sinh nhật"));
});

test("collectDueReminders notifies at least 30 minutes before timetable and extra classes even with default 15-minute lead setting", async () => {
  const s = scenario(at(30, 19, 30)); // Monday 19:30 -> 30m before Học IELTS 20:00-22:00
  await s.run("updateSettings", { notificationsEnabled: true });
  assert.equal(s.read().settings.reminderLeadMinutes, 15);

  const due = collectDueReminders(s.read(), at(30, 19, 30), new Set());
  const ieltsReminder = due.find((item) => item.body === "Học IELTS · 20:00–22:00");
  assert.ok(ieltsReminder);
  assert.equal(ieltsReminder.title, "Sắp tới giờ đi học (30 phút nữa)");

  const tooEarly = collectDueReminders(s.read(), at(30, 19, 25), new Set());
  assert.equal(
    tooEarly.some((item) => item.body === "Học IELTS · 20:00–22:00"),
    false,
  );
});

test("daily deadline and chore reminders stay deduplicated as items are completed", async () => {
  const now = at(28, 3, 30);
  const s = scenario(now);
  await s.run("updateSettings", { notificationsEnabled: true });
  const deadline = await s.run("saveDeadline", null, {
    title: "Nộp báo cáo",
    dueDate: "2026-11-27",
  });
  await s.run("saveDeadline", null, {
    title: "Nộp đề cương",
    dueDate: "2026-11-27",
  });
  const chore = await s.run("saveChore", null, {
    title: "Dọn bàn",
    intervalDays: 2,
  });
  await s.run("saveChore", null, { title: "Giặt đồ", intervalDays: 2 });

  const groupKeys = (time, deliveredKeys) =>
    collectDueReminders(s.read(), time, deliveredKeys)
      .map(({ key }) => key)
      .filter((key) => /^(deadlines|chores):/.test(key));
  const keys = groupKeys(now);
  assert.deepEqual(keys, ["deadlines:2026-11-27", "chores:2026-11-28"]);

  await s.run("toggleDeadline", deadline.id);
  await s.run("markChoreDone", chore.id);
  assert.deepEqual(groupKeys(now), keys);
  assert.deepEqual(groupKeys(now, new Set(keys)), []);
  assert.deepEqual(groupKeys(now, new Set(keys.map((key) => `${key}:2`))), []);
  assert.deepEqual(groupKeys(at(28, 4), new Set(keys)), ["deadlines:2026-11-28"]);
  assert.deepEqual(groupKeys(at(29, 4), new Set(keys)), [
    "deadlines:2026-11-29",
    "chores:2026-11-29",
  ]);
});

test.each([
  [0, 0, "00:05"],
  [1, 15, "01:30"],
  [3, 50, "03:55"],
])("timed plans follow the calendar date at %i:%i before reset", async (hour, minute, startTime) => {
  const now = at(28, hour, minute);
  const s = scenario(now);
  await s.run("updateSettings", { notificationsEnabled: true, resetHour: 4 });
  await s.run("saveSchedulePlan", null, {
    title: "Kế hoạch có giờ hôm qua",
    date: "2026-11-27",
    startTime,
  });
  const todayPlan = await s.run("saveSchedulePlan", null, {
    title: "Kế hoạch có giờ hôm nay",
    date: "2026-11-28",
    startTime,
    repeat: "weekly",
  });
  await s.run("saveSchedulePlan", null, {
    title: "Kế hoạch cả ngày theo ngày logic",
    date: "2026-11-27",
  });

  const duePlans = () => collectDueReminders(s.read(), now).filter(
    ({ key }) => key.startsWith("plan:"),
  );
  const previewTitles = () => buildTodayReminderPreview(s.read(), now)
    .plans.map(({ title }) => title);
  assert.deepEqual(duePlans().map(({ key, body }) => ({ key, body })), [{
    key: `plan:2026-11-28:${todayPlan.id}:${startTime}`,
    body: `Kế hoạch có giờ hôm nay · ${startTime}`,
  }]);
  assert.deepEqual(previewTitles(), [
    "Kế hoạch có giờ hôm nay",
    "Kế hoạch cả ngày theo ngày logic",
  ]);

  await s.run("toggleSchedulePlan", todayPlan.id, "2026-11-28");
  assert.deepEqual(duePlans(), []);
  assert.deepEqual(previewTitles(), ["Kế hoạch cả ngày theo ngày logic"]);
});

test("a saved Vault PIN change invalidates the previous unlocked hash", async () => {
  const s = scenario();
  await s.run("sync");
  assert.equal(isVaultUnlocked(s.read().settings.vaultPinHash, null), true);

  const previous = await hashVaultPin("1234");
  await s.run("updateSettings", { vaultPinHash: previous });
  assert.equal(isVaultUnlocked(s.read().settings.vaultPinHash, null), false);
  assert.equal(isVaultUnlocked(s.read().settings.vaultPinHash, previous), true);

  const next = await hashVaultPin("5678");
  await s.run("updateSettings", { vaultPinHash: next });
  assert.equal(isVaultUnlocked(s.read().settings.vaultPinHash, previous), false);
  assert.equal(isVaultUnlocked(s.read().settings.vaultPinHash, next), true);
  assert.equal(await verifyVaultPin("1234", next), false);
  assert.equal(await verifyVaultPin("5678", next), true);
});

test("spaced review creation rejects a duplicate first review for the same title and date", async () => {
  const s = scenario();
  const [first, duplicate] = await Promise.all([
    s.run("createSpacedReviewPlans", "Giải tích", "2026-11-28"),
    s.run("createSpacedReviewPlans", "  Giải tích  ", "2026-11-28"),
  ]);
  assert.equal(first.ok, true);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.notices[0].message, "Lịch ôn cho mục này đã tồn tại.");
  assert.equal(s.read().schedulePlans.length, 4);
  assert.equal(
    (await s.run("createSpacedReviewPlans", "Giải tích", "2026-11-29")).ok,
    true,
  );
  assert.equal(
    (await s.run("createSpacedReviewPlans", "Đại số", "2026-11-28")).ok,
    true,
  );
  assert.equal(s.read().schedulePlans.length, 12);
});

test("deleting a deadline detaches the current focus timer and preserves its time", async () => {
  const s = scenario();
  const linked = await s.run("saveDeadline", null, {
    title: "Deadline được gắn",
    dueDate: "2026-11-29",
  });
  const other = await s.run("saveDeadline", null, {
    title: "Deadline khác",
    dueDate: "2026-11-29",
  });
  await s.run("setTimerDeadline", linked.id);
  await s.run("startTimer", 5);
  const target = s.read().timer.targetEndTime;
  await s.run("deleteDeadline", other.id);
  assert.equal(s.read().timer.deadlineId, linked.id);
  await s.run("deleteDeadline", linked.id);
  assert.equal(s.read().timer.deadlineId, null);
  assert.equal(s.read().timer.status, "running");
  assert.equal(s.read().timer.targetEndTime, target);
  s.setTime(target);
  await s.run("sync");
  const [session] = s.read().dailyLogs["2026-11-28"].focusSessions;
  assert.equal(session.minutes, 5);
  assert.equal(session.deadlineId, undefined);
});

test("the focus notification selects the completion notice on day rollover", async () => {
  const s = scenario(at(27, 3, 55));
  await s.run("toggleHabit", "habit-walk", true);
  s.setTime(at(28, 3, 58));
  await s.run("startTimer", 5);
  s.setTime(at(28, 4, 3));
  const result = await s.run("sync");
  assert.equal(result.sound, "timer");
  assert.match(result.notices[0].message, /^Chuỗi/);
  assert.equal(getFocusCompletionBody(result.notices), "Hoàn thành 5 phút tập trung.");
  const unrelated = { message: "Đã đồng bộ." };
  assert.equal(
    getFocusCompletionBody([...result.notices, unrelated]),
    "Hoàn thành 5 phút tập trung.",
  );
  assert.equal(getFocusCompletionBody([unrelated]), unrelated.message);
  assert.equal(getFocusCompletionBody([]), "Đã hoàn thành phiên tập trung trên LifeOS.");
});

test("transaction edits preserve identity and creation time across calendar days", async () => {
  const s = scenario(at(28, 1));
  const { id } = await s.run("saveTransaction", null, {
    title: "Sách", type: "expense", category: "study", amount: 50, dateKey: null,
  });
  const [original] = s.read().transactions;
  assert.equal(original.dateKey, "2026-11-28");
  assert.equal(original.createdAt, new Date(at(28, 1)).toISOString());
  s.setTime(at(29));
  const changes = {
    title: "Hoàn tiền", type: "income", category: "other", amount: 40, dateKey: "2026-11-27",
  };
  const edited = await s.run("saveTransaction", id, { ...changes, createdAt: "ignored" });
  assert.equal(edited.sound, "tick");
  assert.equal(edited.notices.at(-1).message, "Đã cập nhật giao dịch.");
  await s.run("saveTransaction", id, { amount: 45 });
  assert.equal((await s.run("saveTransaction", id, { amount: 0 })).ok, false);
  assert.equal((await s.run("saveTransaction", "missing", changes)).ok, false);
  assert.deepEqual(s.read().transactions, [{ ...original, ...changes, amount: 45 }]);
});

test("workouts can be added and edited on an explicit date without moving the entry", async () => {
  const s = scenario();
  const day = "2026-11-25";
  const draft = { name: "Chạy", value: 5, unit: "km" };
  const { id } = await s.run("saveWorkout", day, null, draft);
  const loggedAt = new Date(at(28)).toISOString();
  s.setTime(at(29));
  const edited = await s.run("saveWorkout", day, id, {
    name: "Bơi", value: 10, unit: "vòng", loggedAt: "ignored",
  });
  assert.equal(edited.sound, "tick");
  assert.equal(edited.notices.at(-1).message, "Đã cập nhật buổi tập.");
  assert.deepEqual(s.read().dailyLogs[day].workouts, [
    { id, name: "Bơi", value: 10, unit: "vòng", loggedAt },
  ]);
  const writes = s.writes();
  assert.equal((await s.run("saveWorkout", "2026-11-26", id, draft)).ok, false);
  assert.equal((await s.run("saveWorkout", "2026-11-26", null, { ...draft, value: 0 })).ok, false);
  assert.equal((await s.run("saveWorkout", "2026-02-30", null, draft)).ok, false);
  assert.equal(s.writes(), writes);
  const record = await s.run("saveWorkout", day, null, { name: "Bơi", unit: "vòng", value: 11 });
  assert.equal(record.notices.at(-1).message, "Kỷ lục mới! Bơi: 11 vòng");
});

test("subtasks have stable per-deadline IDs, toggle independently and survive backup migration", async () => {
  const s = scenario();
  const draft = { title: "Nộp bài", dueDate: "2026-11-29" };
  const { id } = await s.run("saveDeadline", null, { ...draft, subtasks: [
    { id: "prototype", text: "  Soạn bài " }, { id: "send", text: "Gửi", done: true },
  ] });
  const second = await s.run("saveDeadline", null, { ...draft, subtasks: [
    { id: "send", text: "Gửi bản in" },
  ] });
  const toggled = await s.run("toggleDeadlineSubtask", id, "send");
  assert.equal(toggled.sound, "tick");
  await s.run("saveDeadline", id, { title: "Nộp sớm" });
  const [first, other] = s.read().deadlines;
  assert.deepEqual(first.subtasks, [
    { id: id + "-st-1", text: "Soạn bài", done: false },
    { id: "send", text: "Gửi", done: false },
  ]);
  assert.equal(first.completed, false);
  await s.run("toggleDeadlineSubtask", second.id, "send");
  assert.equal(s.read().deadlines[1].subtasks[0].done, true);
  assert.deepEqual(s.read().deadlines[0], first);
  const backup = s.read();
  const parse = () => parseBackup(JSON.stringify(backup), "2026-11-28");
  assert.deepEqual(parse().deadlines, backup.deadlines);
  const writes = s.writes();
  for (const subtasks of [null, [null], [other.subtasks[0], other.subtasks[0]],
    [{ id: "a", text: " ", done: true }], [{ id: "a", text: "A", done: 1 }]]) {
    assert.equal((await s.run("saveDeadline", id, { subtasks })).ok, false);
    backup.deadlines[0].subtasks = subtasks;
    assert.throws(parse, /subtasks/);
  }
  assert.equal(s.writes(), writes);
  for (const entry of backup.deadlines) delete entry.subtasks;
  const migrated = parse().deadlines;
  assert.deepEqual(migrated.map((entry) => entry.subtasks), [[], []]);
  assert.notEqual(migrated[0].subtasks, migrated[1].subtasks);
});

test("daily plans recur from the start date and toggle each occurrence independently", async () => {
  const s = scenario();
  const { id } = await s.run("saveSchedulePlan", null, {
    title: "Đi bộ", date: "2026-11-27", repeat: "daily",
  });
  await s.run("toggleSchedulePlan", id);
  await s.run("toggleSchedulePlan", id, "2026-12-01");
  await s.run("toggleSchedulePlan", id);
  const [plan] = s.read().schedulePlans;
  assert.deepEqual(plan.completedDates, ["2026-12-01"]);
  assert.equal(plan.completed, false);
  for (const day of [plan.date, "2026-11-28", "2027-01-01"]) assert.ok(occursOnDate(plan, day));
  for (const day of ["2026-11-26", "2026-11-31"]) assert.equal(occursOnDate(plan, day), false);
  assert.ok(isPlanCompletedOn(plan, "2026-12-01"));
  assert.equal(isPlanCompletedOn(plan, "2026-11-28"), false);
});

test("daily calendar exports include an escaped display alarm only for timed events", () => {
  const now = new Date(at(28));
  const plan = { id: "daily", title: "A,B;C\nD", date: "2026-11-01", repeat: "daily", completed: true };
  const timed = { ...plan, startTime: "09:00" };
  assert.deepEqual(getExportablePlans([timed], now), [timed]);
  for (const [lead, trigger] of [[undefined, "-PT15M"], [7, "-PT7M"], [0, "PT0M"]]) {
    const ics = buildScheduleIcs([timed], now, lead);
    assert.ok(ics.includes("RRULE:FREQ=DAILY\r\n"));
    assert.ok(ics.includes([
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Nhắc việc: A\\,B\\;C\\nD",
      "TRIGGER:" + trigger, "END:VALARM", "END:VEVENT",
    ].join("\r\n")));
  }
  assert.ok(!buildScheduleIcs([plan], now).includes("VALARM"));
  for (const invalid of [-1, 1.5, "15", null]) {
    assert.ok(!buildScheduleIcs([timed], now, invalid).includes("VALARM"));
  }
});

test("monthly finance compares January to December and ranks only expense categories", () => {
  const transactions = [
    { dateKey: "2025-12-31", type: "expense", amount: 60, category: "other" },
    { dateKey: "2025-12-01", type: "income", amount: 10, category: "other" },
    { dateKey: "2026-01-01", type: "expense", amount: 20, category: "study" },
    { dateKey: "2026-01-02", type: "expense", amount: 20, category: "bills" },
    { dateKey: "2026-01-31", type: "expense", amount: 40, category: "bills" },
    { dateKey: "2026-01-31", type: "income", amount: 110, category: "other" },
    { dateKey: "2026-02-01", type: "income", amount: 999, category: "other" },
  ];
  assert.deepEqual(computeMonthlyFinanceSummary(transactions, "2026-01"), {
    monthKey: "2026-01", prevMonthKey: "2025-12", expense: 80, income: 110,
    prevExpense: 60, expenseDeltaPercent: 33, categories: [
      { category: "bills", label: "Hóa đơn", amount: 60, percent: 75 },
      { category: "study", label: "Học tập", amount: 20, percent: 25 },
    ],
  });
  assert.equal(computeMonthlyFinanceSummary(transactions, "2026-02").expenseDeltaPercent, -100);
  assert.equal(computeMonthlyFinanceSummary(transactions, "2025-12").expenseDeltaPercent, null);
  assert.equal(computeMonthlyFinanceSummary().monthKey, formatDateKey(new Date()).slice(0, 7));
});

test("CSV filters and sorts a copy, preserves Vietnamese and quotes multiline fields", () => {
  const tx = {
    dateKey: "2026-11-01", createdAt: new Date(at(28)).toISOString(), type: "expense",
    category: "study", title: 'Bút, "vở"\r\ngiấy', amount: 50,
  };
  const income = { ...tx, type: "income", category: "other", title: "Lương", amount: 300 };
  const transactions = [tx, { ...tx, dateKey: "2026-10-31" },
    { ...income, createdAt: new Date(at(29)).toISOString() }, { ...income, dateKey: "2026-11-30" }];
  const original = structuredClone(transactions);
  const header = "\uFEFFNgày,Loại,Danh mục,Nội dung,Số tiền (VNĐ)";
  const november = [header, "2026-11-30,Thu,Khác,Lương,300", "2026-11-01,Thu,Khác,Lương,300",
    '2026-11-01,Chi,Học tập,"Bút, ""vở""\r\ngiấy",50'].join("\r\n");
  assert.equal(buildTransactionsCsv(transactions, "2026-11"), november);
  assert.equal(buildTransactionsCsv(transactions), november + '\r\n2026-10-31,Chi,Học tập,"Bút, ""vở""\r\ngiấy",50');
  assert.equal(buildTransactionsCsv([], "2026-12"), header);
  assert.deepEqual(transactions, original);
});

test("monthly summary uses log keys and counts deadlines by their local completion date", () => {
  const start = new Date(2026, 0, 1, 0, 15).toISOString();
  const nextMonth = new Date(2026, 1, 1, 0, 15).toISOString();
  const state = {
    dailyLogs: {
      "2025-12-31": { focusMinutes: 400, sleepMinutes: 10, checkedInAt: start },
      "2026-01-01": { focusMinutes: 25, focusByTag: { retired: 25 }, sleepMinutes: 455,
        checkedInAt: start, workouts: [{}], reflection: { energy: 4 },
        focusSessions: [{ tagId: "retired", tagName: "Ôn thi" }] },
      "2026-01-20": { sleepMinutes: 0 },
      "2026-01-31": { focusMinutes: 15, focusByTag: { math: 15 }, sleepMinutes: 400,
        checkedInAt: nextMonth, workouts: [{}, {}], reflection: { energy: 3 } },
      "2026-02-01": { focusMinutes: 100, reflection: { energy: 1 } },
    },
    deadlines: [
      { completed: true, completedAt: start, dueDate: "2025-12-31" },
      { completed: true, completedAt: nextMonth, dueDate: "2026-01-31" },
      { completed: false, completedAt: null },
    ],
    transactions: [
      { type: "expense", dateKey: "2025-12-31", amount: 80 },
      { type: "expense", dateKey: "2026-01-31", amount: 40 },
      { type: "income", dateKey: "2026-01-01", amount: 90 },
    ],
  };
  assert.deepEqual(computeMonthlySummary(state, "2026-01"), {
    monthKey: "2026-01", prevMonthKey: "2025-12", focusMinutes: 40, topFocusTag: "Ôn thi",
    avgSleepMinutes: 428, workoutCount: 3, checkInDays: 2, completedDeadlines: 1,
    avgEnergy: 3.5, monthlyExpense: 40, monthlyIncome: 90, prevMonthlyExpense: 80, expenseDeltaPercent: -50,
  });
  assert.deepEqual(computeMonthlySummary(state, "2026-04"), {
    monthKey: "2026-04", prevMonthKey: "2026-03", focusMinutes: 0, topFocusTag: null,
    avgSleepMinutes: 0, workoutCount: 0, checkInDays: 0, completedDeadlines: 0,
    avgEnergy: 0, monthlyExpense: 0, monthlyIncome: 0, prevMonthlyExpense: 0, expenseDeltaPercent: null,
  });
});

test("offline downloads use the selected CSV month and calendar reminder", async () => {
  const anchor = { click: vi.fn() };
  const createObjectURL = vi.fn(() => "blob:export");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("document", { createElement: () => anchor });
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  try {
    downloadTransactionsCsv([], "2026-01");
    const csv = createObjectURL.mock.calls[0][0];
    assert.equal(csv.type, "text/csv;charset=utf-8");
    assert.deepEqual(new Uint8Array(await csv.arrayBuffer()), new TextEncoder().encode(buildTransactionsCsv([])));
    assert.equal(anchor.download, "lifeos-chi-tieu-2026-01.csv");
    const plan = { id: "a", title: "Đi bộ", date: "2026-01-01", repeat: "daily", startTime: "09:00" };
    downloadScheduleIcs([plan], "lich.ics", 3);
    assert.ok((await createObjectURL.mock.calls[1][0].text()).includes("TRIGGER:-PT3M\r\n"));
    assert.equal(anchor.download, "lich.ics");
    assert.equal(anchor.href, "blob:export");
    assert.equal(anchor.click.mock.calls.length, 2);
    assert.deepEqual(revokeObjectURL.mock.calls, [["blob:export"], ["blob:export"]]);
  } finally {
    vi.unstubAllGlobals();
  }
});

test("screen wake lock degrades gracefully and tracks explicit or automatic release", async () => {
  const request = vi.fn();
  try {
    for (const browser of [undefined, {}, { wakeLock: {} }]) {
      vi.stubGlobal("navigator", browser);
      assert.equal(isWakeLockSupported(), false);
      const lock = await requestScreenWakeLock();
      assert.equal(lock.active, false);
      await lock.release();
    }
    vi.stubGlobal("navigator", { wakeLock: { request } });
    assert.equal(isWakeLockSupported(), true);
    request.mockRejectedValueOnce(new Error("Denied"));
    const denied = await requestScreenWakeLock();
    assert.equal(denied.active, false);
    await denied.release();

    const sentinel = { released: false, release: vi.fn().mockRejectedValueOnce(new Error("Busy")) };
    request.mockResolvedValue(sentinel);
    const lock = await requestScreenWakeLock();
    assert.ok(lock.active);
    await lock.release();
    assert.ok(lock.active);
    await lock.release();
    await lock.release();
    assert.equal(lock.active, false);
    assert.equal(sentinel.release.mock.calls.length, 2);
    const automatic = await requestScreenWakeLock();
    sentinel.released = true;
    assert.equal(automatic.active, false);
    await automatic.release();
    assert.equal(sentinel.release.mock.calls.length, 2);
    assert.deepEqual(request.mock.calls, [["screen"], ["screen"], ["screen"]]);
  } finally {
    vi.unstubAllGlobals();
  }
});
