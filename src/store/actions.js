import { formatDateKey, getLogicalDateKey } from "../utils/dateUtils.js";
import { isDateKey } from "../utils/scheduleUtils.js";
import {
  DAILY_CHECK_IN_REWARD,
  DAILY_REVIEW_REWARD,
  DAILY_WATER_REWARD,
  STREAK_FREEZE_PRICE,
} from "../utils/gameMath.js";
import { advanceDay, award, logFor } from "./progress.js";
import { idleTimer, recordFocus, focusActions } from "./focus.js";
import {
  entrySchemas,
  isCountdown,
  isPositiveInteger,
  isSchedulePlan,
  isTheme,
  isTimetableLesson,
  isWaterGoal,
  nonBlankText,
  normalizeBackup,
  schedulePlanDefaults,
} from "./schema.js";
import {
  BEDTIME_STEPS,
  SUPPLEMENT_SLOTS,
  TIMETABLE_DAYS,
} from "../utils/seedData.js";
import { toggleQuest } from "./quests.js";
import { notice, warn } from "./feedback.js";
import { fresh } from "./storage.js";

const colors = [
  "#3B82F6",
  "#06B6D4",
  "#6366F1",
  "#10B981",
  "#F97316",
  "#A855F7",
  "#EC4899",
];
function purchase(ctx, reward, shield) {
  const state = ctx.state;
  if (!reward) return;
  if (state.profile.coins < reward.cost)
    return warn(ctx, "Không đủ Xu để đổi phần thưởng này.");
  state.profile.coins -= reward.cost;
  if (shield) state.profile.streakFreezes++;
  state.redemptions.unshift({
    id: ctx.id,
    title: reward.title,
    cost: reward.cost,
    redeemedAt: ctx.iso,
    dateKey: ctx.day,
    isStreakFreeze: shield,
  });
  ctx.sound = "purchase";
  notice(ctx, "Đã đổi " + reward.title + ".");
}
function awardWaterGoal(ctx, day, log) {
  if (log.waterRewarded || log.waterCups < ctx.state.settings.waterGoal) return;
  log.waterRewarded = true;
  const { stat, xp, coins } = DAILY_WATER_REWARD;
  award(ctx.state, day, stat, xp, coins);
  ctx.sound = "success";
  notice(ctx, "Đã đạt mục tiêu nước!");
}

function saveEntry(
  ctx,
  name,
  id,
  draft,
  managedFields,
  items = ctx.state[name],
) {
  const existing = id == null ? null : items.find((item) => item.id === id);
  if (id != null && !existing) return warn(ctx, "Mục này đã bị xóa.");
  if (!draft || typeof draft !== "object" || Array.isArray(draft))
    return warn(ctx, "Dữ liệu không hợp lệ.");
  const schema = entrySchemas[name];
  const values = {
    ...schema.defaults,
    ...existing,
    ...draft,
    ...managedFields?.(existing),
  };
  const item = { id: id ?? ctx.id };
  for (const [key, validate] of Object.entries(schema.fields)) {
    const value = values[key];
    if (!validate(value))
      return warn(ctx, "Dữ liệu không hợp lệ ở mục " + key + ".");
    item[key] = typeof value === "string" ? value.trim() : value;
  }
  if (schema.validate && !schema.validate(item))
    return warn(ctx, "Ngày trong tháng không hợp lệ.");
  if (existing) Object.assign(existing, item);
  else items.push(item);
}

function removeEntry(items, id) {
  const index = items.findIndex((item) => item.id === id);
  if (index >= 0) items.splice(index, 1);
}

function endSleep(ctx) {
  const start = ctx.state.profile.sleepingSince;
  if (!start) return;
  const minutes = Math.min(
    1440,
    Math.max(0, Math.round((ctx.now - Date.parse(start)) / 60000)),
  );
  const log = logFor(ctx.state, ctx.day);
  if (!Number.isSafeInteger(log.sleepMinutes + minutes))
    return warn(ctx, "Tổng số phút ngủ vượt giới hạn.");
  log.sleepMinutes += minutes;
  log.sleepStartAt = start;
  log.sleepEndAt = ctx.iso;
  ctx.state.profile.sleepingSince = null;
  notice(
    ctx,
    `Đã thức dậy · Ngủ ${Math.floor(minutes / 60)}g ${minutes % 60}p`,
  );
}

const handlers = {
  sync() {},
  toggleHabit: (ctx, id, desired, seenDay) =>
    toggleQuest(
      ctx,
      "toggleHabit",
      id,
      seenDay && seenDay !== ctx.day ? true : desired,
    ),
  toggleTask: (ctx, id, desired) => toggleQuest(ctx, "toggleTask", id, desired),
  addHabit(ctx, item) {
    ctx.state.habits.push({ ...item, id: ctx.id });
    notice(ctx, "Đã thêm thói quen.");
  },
  updateHabit(ctx, id, changes) {
    const h = ctx.state.habits.find((i) => i.id === id);
    if (h) Object.assign(h, changes);
  },
  deleteHabit(ctx, id) {
    ctx.state.habits = ctx.state.habits.filter((i) => i.id !== id);
    notice(ctx, "Đã xóa thói quen.", "info");
  },
  addTask(ctx, item) {
    ctx.state.tasks.unshift({
      ...item,
      id: ctx.id,
      completed: false,
      completedDateKey: null,
      completedAt: null,
    });
    notice(ctx, "Đã thêm nhiệm vụ.");
  },
  deleteTask(ctx, id) {
    ctx.state.tasks = ctx.state.tasks.filter((i) => i.id !== id);
  },
  addTag(ctx, name, stat) {
    const tag = {
      name: name.trim(),
      stat,
      id: ctx.id,
      color: colors[ctx.state.tags.length % colors.length],
    };
    ctx.state.tags.push(tag);
    if (ctx.timer.status === "idle") ctx.timer.tagId = tag.id;
    notice(ctx, "Đã thêm nhãn " + tag.name + ".");
  },
  deleteTag(ctx, id) {
    if (ctx.state.tags.length <= 1)
      return warn(ctx, "Cần giữ ít nhất một nhãn.");
    if (ctx.timer.status !== "idle" && ctx.timer.tagId === id)
      return warn(ctx, "Nhãn đang dùng cho phiên Focus.");
    ctx.state.tags = ctx.state.tags.filter((t) => t.id !== id);
    if (ctx.timer.tagId === id) ctx.timer.tagId = ctx.state.tags[0].id;
  },
  ...focusActions,
  startSleep(ctx) {
    if (ctx.state.profile.sleepingSince) return;
    ctx.state.profile.sleepingSince = ctx.iso;
    notice(ctx, "Chúc ngủ ngon!");
  },
  endSleep,
  checkInToday(ctx) {
    endSleep(ctx);
    if (!ctx.ok) return;
    const log = logFor(ctx.state, ctx.day);
    if (log.checkedInAt) return;
    log.checkedInAt = ctx.iso;
    const { stat, xp, coins } = DAILY_CHECK_IN_REWARD;
    award(ctx.state, ctx.day, stat, xp, coins);
    ctx.sound = "success";
    notice(ctx, "Điểm danh thành công!");
  },
  saveCountdown(ctx, countdownId, draft) {
    if (!isCountdown(draft))
      return warn(ctx, "Nhập tên và ngày hợp lệ cho cột mốc.");
    const countdown = {
      id: countdownId ?? ctx.id,
      title: draft.title.trim(),
      targetDate: draft.targetDate,
      createdAt: draft.createdAt ?? formatDateKey(new Date(ctx.now)),
      pinned: draft.pinned,
    };
    const items = ctx.state.countdowns;
    if (countdownId == null) {
      items.push(countdown);
      return;
    }
    const index = items.findIndex((item) => item.id === countdownId);
    if (index < 0) return warn(ctx, "Cột mốc này đã bị xóa.");
    countdown.createdAt = items[index].createdAt ?? countdown.createdAt;
    items[index] = countdown;
  },
  setCountdownPinned(ctx, id, pinned) {
    const item = ctx.state.countdowns.find((item) => item.id === id);
    if (item && typeof pinned === "boolean") item.pinned = pinned;
  },
  deleteCountdown(ctx, id) {
    ctx.state.countdowns = ctx.state.countdowns.filter(
      (item) => item.id !== id,
    );
  },
  adjustWaterCups(ctx, change) {
    if (change !== 1 && change !== -1)
      return warn(ctx, "Số cốc chỉ thay đổi từng cốc.");
    const log = logFor(ctx.state, ctx.day);
    const cups = Math.max(0, log.waterCups + change);
    if (!Number.isSafeInteger(cups))
      return warn(ctx, "Số cốc đã vượt giới hạn.");
    log.waterCups = cups;
    if (change === 1) awardWaterGoal(ctx, ctx.day, log);
  },
  setSupplement(ctx, slot, done) {
    if (SUPPLEMENT_SLOTS.includes(slot) && typeof done === "boolean")
      logFor(ctx.state, ctx.day).supplements[slot] = done;
  },
  setBedtimeStep(ctx, step, done) {
    if (Object.hasOwn(BEDTIME_STEPS, step) && typeof done === "boolean")
      logFor(ctx.state, ctx.day).bedtimeChecklist[step] = done;
  },
  addQuickNote(ctx, text) {
    if (!nonBlankText(text)) return warn(ctx, "Nhập nội dung ghi chú.");
    ctx.state.quickNotes.unshift({ id: ctx.id, text: text.trim() });
  },
  deleteQuickNote(ctx, id) {
    ctx.state.quickNotes = ctx.state.quickNotes.filter(
      (note) => note.id !== id,
    );
  },
  convertQuickNote(ctx, id) {
    const index = ctx.state.quickNotes.findIndex((note) => note.id === id);
    if (index < 0) return;
    const [note] = ctx.state.quickNotes.splice(index, 1);
    handlers.addTask(ctx, {
      title: note.text,
      stat: "DIS",
      difficulty: "default",
    });
  },
  convertQuickNoteToPlan(ctx, noteId, planDraft) {
    const notes = ctx.state.quickNotes;
    const index = notes.findIndex((note) => note.id === noteId);
    if (index < 0) return warn(ctx, "Ghi chú này đã được chuyển hoặc xóa.");
    handlers.saveSchedulePlan(ctx, null, {
      date: ctx.day,
      title: notes[index].text,
      ...planDraft,
    });
    if (ctx.ok) {
      notes.splice(index, 1);
      ctx.sound = "success";
    }
  },
  saveTimetableLesson(ctx, day, lessonId, draft) {
    if (!TIMETABLE_DAYS.includes(day) || !isTimetableLesson(draft))
      return warn(ctx, "Kiểm tra tên môn và giờ bắt đầu, kết thúc.");
    const lessons = ctx.state.timetable[day];
    const lesson = {
      id: lessonId ?? ctx.id,
      subject: draft.subject.trim(),
      startTime: draft.startTime,
      endTime: draft.endTime,
      note: draft.note.trim(),
    };
    if (lessonId == null) {
      lessons.push(lesson);
      return;
    }
    const index = lessons.findIndex((item) => item.id === lessonId);
    if (index < 0) return warn(ctx, "Môn học này đã bị xóa.");
    lessons[index] = lesson;
  },
  deleteTimetableLesson(ctx, day, lessonId) {
    if (!TIMETABLE_DAYS.includes(day)) return;
    ctx.state.timetable[day] = ctx.state.timetable[day].filter(
      (item) => item.id !== lessonId,
    );
  },
  saveSchedulePlan(ctx, planId, draft) {
    const plans = ctx.state.schedulePlans;
    const existing =
      planId != null ? plans.find((item) => item.id === planId) : null;
    if (planId != null && !existing)
      return warn(ctx, "Kế hoạch này đã bị xóa.");
    const candidate = { ...schedulePlanDefaults, ...existing, ...draft };
    if (!isSchedulePlan(candidate))
      return warn(ctx, "Kiểm tra tiêu đề, ngày và khoảng giờ hợp lệ.");
    const plan = {
      id: planId ?? ctx.id,
      date: candidate.date,
      title: candidate.title.trim(),
      startTime: candidate.startTime,
      endTime: candidate.endTime,
      category: candidate.category,
      location: candidate.location.trim(),
      note: candidate.note.trim(),
      completed: existing ? existing.completed : Boolean(candidate.completed),
      repeat: candidate.repeat,
      completedDates: [
        ...(existing?.completedDates ?? candidate.completedDates),
      ],
    };
    if (planId == null) {
      plans.push(plan);
      notice(ctx, "Đã thêm kế hoạch.");
      return;
    }
    const index = plans.findIndex((item) => item.id === planId);
    plans[index] = plan;
    notice(ctx, "Đã cập nhật kế hoạch.");
  },
  toggleSchedulePlan(ctx, id, dateKey) {
    const plan = ctx.state.schedulePlans.find((item) => item.id === id);
    if (!plan) return;
    if (plan.repeat === "none") plan.completed = !plan.completed;
    else {
      const date = dateKey || ctx.day;
      if (!isDateKey(date)) return warn(ctx, "Ngày không hợp lệ.");
      if (plan.completedDates.includes(date))
        plan.completedDates = plan.completedDates.filter((key) => key !== date);
      else plan.completedDates.push(date);
    }
    ctx.sound = "tick";
  },
  deleteSchedulePlan(ctx, id) {
    const before = ctx.state.schedulePlans.length;
    ctx.state.schedulePlans = ctx.state.schedulePlans.filter(
      (item) => item.id !== id,
    );
    if (ctx.state.schedulePlans.length < before)
      notice(ctx, "Đã xóa kế hoạch.", "info");
  },
  saveDeadline(ctx, id, draft) {
    saveEntry(ctx, "deadlines", id, draft, (existing) => ({
      completed: existing?.completed ?? false,
      completedAt: existing?.completedAt ?? null,
    }));
  },
  toggleDeadline(ctx, id) {
    const item = ctx.state.deadlines.find((entry) => entry.id === id);
    if (!item) return;
    item.completed = !item.completed;
    item.completedAt = item.completed ? ctx.iso : null;
  },
  deleteDeadline: (ctx, id) => removeEntry(ctx.state.deadlines, id),
  addWorkout(ctx, draft) {
    saveEntry(
      ctx,
      "workouts",
      null,
      draft,
      () => ({ loggedAt: ctx.iso }),
      logFor(ctx.state, ctx.day).workouts,
    );
  },
  deleteWorkout(ctx, dayKey, id) {
    const log = isDateKey(dayKey) && ctx.state.dailyLogs[dayKey];
    if (log) removeEntry(log.workouts, id);
  },
  addTransaction(ctx, draft) {
    saveEntry(ctx, "transactions", null, draft, () => ({
      createdAt: ctx.iso,
      dateKey: draft.dateKey === undefined ? ctx.calendarDate : draft.dateKey,
    }));
  },
  deleteTransaction: (ctx, id) => removeEntry(ctx.state.transactions, id),
  saveDebt(ctx, id, draft) {
    saveEntry(ctx, "debts", id, draft, (existing) => ({
      dateKey:
        draft.dateKey === undefined
          ? (existing?.dateKey ?? ctx.calendarDate)
          : draft.dateKey,
      settled: existing?.settled ?? false,
      settledAt: existing?.settledAt ?? null,
    }));
  },
  toggleDebtSettled(ctx, id) {
    const item = ctx.state.debts.find((entry) => entry.id === id);
    if (!item) return;
    item.settled = !item.settled;
    item.settledAt = item.settled ? ctx.iso : null;
  },
  deleteDebt: (ctx, id) => removeEntry(ctx.state.debts, id),
  saveSavingsGoal: (ctx, id, draft) =>
    saveEntry(ctx, "savingsGoals", id, draft),
  adjustSavingsGoal(ctx, id, delta) {
    const goal = ctx.state.savingsGoals.find((entry) => entry.id === id);
    if (!goal) return;
    if (
      !Number.isSafeInteger(delta) ||
      !Number.isSafeInteger(goal.savedAmount + delta)
    )
      return warn(ctx, "Số tiền điều chỉnh không hợp lệ.");
    goal.savedAmount = Math.max(0, goal.savedAmount + delta);
  },
  deleteSavingsGoal: (ctx, id) => removeEntry(ctx.state.savingsGoals, id),
  saveChore: (ctx, id, draft) => saveEntry(ctx, "recurringChores", id, draft),
  markChoreDone(ctx, id) {
    const chore = ctx.state.recurringChores.find((entry) => entry.id === id);
    if (chore) chore.lastDoneDate = ctx.calendarDate;
  },
  deleteChore: (ctx, id) => removeEntry(ctx.state.recurringChores, id),
  saveBirthday: (ctx, id, draft) => saveEntry(ctx, "birthdays", id, draft),
  deleteBirthday: (ctx, id) => removeEntry(ctx.state.birthdays, id),
  saveVaultNote(ctx, id, draft) {
    saveEntry(ctx, "vaultNotes", id, draft, () => ({ updatedAt: ctx.iso }));
  },
  deleteVaultNote: (ctx, id) => removeEntry(ctx.state.vaultNotes, id),
  saveDailyReview(ctx, review) {
    const log = logFor(ctx.state, ctx.day);
    const first = !log.review;
    log.review = { ...review, savedAt: ctx.iso };
    if (first)
      award(
        ctx.state,
        ctx.day,
        DAILY_REVIEW_REWARD.stat,
        DAILY_REVIEW_REWARD.xp,
        DAILY_REVIEW_REWARD.coins,
      );
    ctx.sound = "success";
    notice(
      ctx,
      first ? "Đã lưu Review. +15 DIS XP, +10 Xu." : "Đã cập nhật Review.",
    );
  },
  buyStreakFreeze(ctx) {
    purchase(
      ctx,
      { title: "Khiên Streak Freeze", cost: STREAK_FREEZE_PRICE },
      true,
    );
  },
  redeemReward(ctx, id) {
    purchase(
      ctx,
      ctx.state.rewards.find((r) => r.id === id),
      false,
    );
  },
  addReward(ctx, item) {
    ctx.state.rewards.push({ ...item, cost: Number(item.cost), id: ctx.id });
    notice(ctx, "Đã thêm phần thưởng.");
  },
  deleteReward(ctx, id) {
    ctx.state.rewards = ctx.state.rewards.filter((r) => r.id !== id);
  },
  updateProfileName(ctx, name) {
    if (name.trim()) ctx.state.profile.name = name.trim();
  },
  updateSettings(ctx, changes) {
    if (
      changes &&
      Object.hasOwn(changes, "weeklyBudget") &&
      !isPositiveInteger(changes.weeklyBudget)
    )
      return warn(ctx, "Ngân sách tuần phải là số nguyên dương.");
    if (changes && Object.hasOwn(changes, "theme") && !isTheme(changes.theme))
      return warn(ctx, "Chế độ giao diện không hợp lệ.");
    const changesWaterGoal = changes && Object.hasOwn(changes, "waterGoal");
    if (changesWaterGoal && !isWaterGoal(changes.waterGoal))
      return warn(ctx, "Mục tiêu nước phải là số nguyên dương.");
    Object.assign(ctx.state.settings, changes);
    if (changesWaterGoal) {
      const day = getLogicalDateKey(
        new Date(ctx.now),
        ctx.state.settings.resetHour,
      );
      awardWaterGoal(ctx, day, logFor(ctx.state, day));
    }
  },
  toggleMinimumViableMode(ctx) {
    ctx.state.settings.minimumViableMode =
      !ctx.state.settings.minimumViableMode;
    ctx.sound = "tick";
  },
  importData(ctx, data) {
    ctx.state = normalizeBackup(
      data,
      ctx.day,
      formatDateKey(new Date(ctx.now)),
    );
    ctx.timer = idleTimer(ctx.state.tags[0].id);
    notice(ctx, "Đã khôi phục dữ liệu.");
  },
  resetAllData(ctx) {
    Object.assign(ctx, fresh(ctx.now));
    notice(ctx, "Đã đặt lại dữ liệu.", "info");
  },
};
export const actionNames = Object.keys(handlers);
export function transition(snapshot, command, now) {
  const { state, timer } = structuredClone(snapshot);
  const dayAt = (s) => getLogicalDateKey(new Date(now), s.settings.resetHour);
  const ctx = {
    state,
    timer,
    now,
    day: dayAt(state),
    calendarDate: formatDateKey(new Date(now)),
    id: command.id,
    iso: new Date(now).toISOString(),
    notices: [],
    ok: true,
  };
  const replacing = ["importData", "resetAllData"].includes(command.type);
  if (!replacing) {
    if (timer.status === "running" && timer.targetEndTime <= now)
      recordFocus(ctx, timer.plannedMinutes, true, timer.targetEndTime);
    advanceDay(state, ctx.day, ctx.notices);
  }
  handlers[command.type](ctx, ...(command.args || []));
  ctx.day = dayAt(ctx.state);
  advanceDay(ctx.state, ctx.day, ctx.notices);
  return ctx;
}
