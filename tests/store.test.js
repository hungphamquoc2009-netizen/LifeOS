import { test } from "vitest";
import assert from "node:assert/strict";
import { fresh, transact, STORAGE_KEY } from "../src/store/storage.js";
import { transition } from "../src/store/actions.js";
import { parseBackup } from "../src/store/schema.js";
import { remainingAt } from "../src/store/focus.js";

const at = (day, hour = 12, min = 0) => +new Date(2026, 10, day, hour, min);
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
  await s.run("pauseTimer");
  s.setTime(at(28, 13));
  await s.run("startTimer");
  s.setTime(at(28, 13, 3));
  await s.run("completeTimerEarly");
  assert.equal(s.read().dailyLogs["2026-11-28"].focusMinutes, 5);
});
test("invalid duration cannot start a timer", async () => {
  for (const value of [0, 181, 1.5, NaN]) {
    const s = scenario();
    assert.equal((await s.run("startTimer", value)).ok, false);
    assert.equal(s.read().timer.status, "idle");
  }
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
