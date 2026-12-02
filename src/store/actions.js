import {
  addDaysToKey,
  formatDateKey,
  getLogicalDateKey,
} from "../utils/dateUtils.js";
import { isDateKey } from "../utils/scheduleUtils.js";
import { IELTS_SKILL_IDS, inferIeltsSkillFromText } from "../utils/ieltsStats.js";
import {
  DAILY_CHECK_IN_REWARD,
  DAILY_REVIEW_REWARD,
  DAILY_WATER_REWARD,
  STREAK_FREEZE_PRICE,
} from "../utils/gameMath.js";
import { getWorkoutRecords, normalizeWorkoutKey } from "../utils/workoutStats.js";
import { normalizeSePayPayload } from "../utils/bankMessageParser.js";
import { advanceDay, award, logFor } from "./progress.js";
import { idleTimer, recordFocus, focusActions } from "./focus.js";
import {
  entrySchemas,
  isBudgetPeriodDays,
  isDailyFocusTarget,
  isSleepCurfewHour,
  isCountdown,
  isHexHash,
  isIeltsTargetBand,
  isIeltsWeeklyGoal,
  isPositiveInteger,
  isReminderLeadMinutes,
  isSchedulePlan,
  isTheme,
  isWaterGoal,
  nonBlankText,
  normalizeBackup,
  normalizePrepLists,
  schedulePlanDefaults,
} from "./schema.js";
import { BEDTIME_STEPS, SUPPLEMENT_SLOTS } from "../utils/seedData.js";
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
  beforeSave,
) {
  const existing = id == null ? null : items.find((item) => item.id === id);
  if (id != null && !existing) return warn(ctx, "Mục này đã bị xóa.");
  if (!draft || typeof draft !== "object" || Array.isArray(draft))
    return warn(ctx, "Dữ liệu không hợp lệ.");
  const schema = entrySchemas[name];
  const values = {
    ...structuredClone(schema.defaults),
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
  if (beforeSave && !beforeSave(item, existing)) return false;
  if (existing) Object.assign(existing, item);
  else items.push(item);
  return true;
}

function feedback(ctx, message, sound = "success", type = "success", extra = {}) {
  ctx.sound = sound;
  notice(ctx, message, type, extra);
}

function saveAndNotify(
  ctx,
  name,
  id,
  draft,
  addMessage,
  editMessage = addMessage,
  managedFields,
  items = ctx.state[name],
) {
  if (!saveEntry(ctx, name, id, draft, managedFields, items)) return false;
  feedback(
    ctx,
    id == null ? addMessage : editMessage,
    id == null ? "success" : "tick",
  );
  return true;
}

function removeEntry(items, id) {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return null;
  const [removed] = items.splice(index, 1);
  return removed;
}

function removeAndNotify(ctx, items, id, message, collection, extra = {}) {
  const removed = removeEntry(items, id);
  if (!removed) return null;
  feedback(ctx, message, "tick", "info", {
    undo: {
      collection,
      item: structuredClone(removed),
      ...extra,
    },
  });
  return removed;
}

function applyBalanceDelta(walletBalances, account, type, amount, direction = 1) {
  const signed = (type === "income" ? amount : -amount) * direction;
  const balance = Math.max(0, (walletBalances[account] || 0) + signed);
  if (!Number.isSafeInteger(balance)) return false;
  walletBalances[account] = balance;
  return true;
}

function appendWalletTransaction(ctx, item) {
  const { walletBalances, transactions } = ctx.state;
  const { account, type, amount } = item;
  if (!applyBalanceDelta(walletBalances, account, type, amount)) {
    warn(ctx, "Số dư ví vượt giới hạn.");
    return false;
  }
  transactions.push(item);
  return true;
}

const isWalletAccount = (value) => value === "cash" || value === "bank";
const SEPAY_TRANSACTION_PREFIX = "sepay:";
const MAX_RECENT_BANK_TX_IDS = 500;

const VALID_ID = (v) =>
  typeof v === "string" &&
  v.trim().length > 0 &&
  !(v in Object.prototype) &&
  v !== "prototype";
const round2 = (n) => Math.round(n * 100) / 100;

function snapshotTargetsFrom(settings) {
  return {
    focusTarget: settings.dailyFocusTargetMinutes ?? 90,
    sleepCurfewHour: settings.sleepCurfewHour ?? 23,
    dailyBudget: Math.max(
      1,
      Math.round((settings.weeklyBudget ?? 500000) / (settings.budgetPeriodDays ?? 7)),
    ),
  };
}

function snapshotDailyTargets(state, log) {
  log.disciplineTargets ??= snapshotTargetsFrom(state.settings);
}

function autoMarkIeltsDay(ctx, dateKey, inferredSkill = null, autoNote = "") {
  if (!isDateKey(dateKey) || dateKey > ctx.day) return;
  const log = logFor(ctx.state, dateKey);
  const hasSkill = IELTS_SKILL_IDS.includes(inferredSkill);
  if (log.ielts) {
    if (hasSkill && !log.ielts.skills.includes(inferredSkill))
      log.ielts.skills.push(inferredSkill);
    return;
  }
  log.ielts = {
    skills: hasSkill ? [inferredSkill] : [],
    note: autoNote.trim().slice(0, 240),
    source: "auto",
    loggedAt: ctx.iso,
  };
}

function onFocusRecorded(ctx, day, log) {
  snapshotDailyTargets(ctx.state, log);
  const session = log.focusSessions.at(-1);
  if (
    session.minutes >= 15 &&
    (session.tagId === "tag-english" || /ielts|tiếng anh|english/i.test(session.tagName))
  )
    autoMarkIeltsDay(ctx, day);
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
  snapshotDailyTargets(ctx.state, log);
  log.sleepMinutes += minutes;
  log.sleepStartAt = start;
  log.sleepEndAt = ctx.iso;
  ctx.state.profile.sleepingSince = null;
  feedback(
    ctx,
    `Đã thức dậy · Ngủ ${Math.floor(minutes / 60)}g ${minutes % 60}p`,
    "success",
  );
}

const handlers = {
  sync() {},
  lockDailyCommitments(ctx, items) {
    const log = logFor(ctx.state, ctx.day);
    if (log.commitmentsLocked)
      return warn(ctx, "Cam kết hôm nay đã khóa, không thể sửa danh sách.");
    if (!Array.isArray(items) || items.length !== 3)
      return warn(ctx, "Cần nhập đúng 3 cam kết.");

    const previous = [...log.commitments];
    const commitments = [];
    for (const item of items) {
      const title = typeof item === "string" ? item : item?.title;
      if (!nonBlankText(title)) return warn(ctx, "Tên cam kết không được để trống.");
      const trimmed = title.trim();
      // Titles may repeat; prefer the matching carry count when the draft supplies it.
      const suppliedDays = Math.max(0, Number(item.carriedDays) || 0);
      let index = previous.findIndex((entry) => entry.title === trimmed && entry.carriedDays === suppliedDays);
      if (index < 0) index = previous.findIndex((entry) => entry.title === trimmed);
      const retained = index < 0 ? null : previous.splice(index, 1)[0];
      const carriedDays = retained?.carriedDays ?? suppliedDays;
      if (!Number.isSafeInteger(carriedDays)) return warn(ctx, "Số ngày dời việc không hợp lệ.");
      commitments.push({
        id: retained?.id ?? `${ctx.id}-${commitments.length + 1}`,
        title: trimmed, status: "pending", failReason: "", carriedDays,
      });
    }
    snapshotDailyTargets(ctx.state, log);
    log.commitments = commitments;
    log.commitmentsLocked = true;
    feedback(ctx, "Đã khóa 3 cam kết bắt buộc hôm nay.");
  },
  updateCommitmentStatus(ctx, commitmentId, status, failReason = "") {
    const item = logFor(ctx.state, ctx.day).commitments.find((entry) => entry.id === commitmentId);
    if (!item || !["done", "failed", "pending"].includes(status))
      return warn(ctx, "Cam kết hoặc trạng thái không hợp lệ.");
    if (status === "failed" && !nonBlankText(failReason))
      return warn(ctx, "Bắt buộc nhập lý do khi đánh dấu thất bại.");
    item.status = status;
    item.failReason = status === "failed" ? failReason.trim() : "";
    feedback(ctx, "Đã cập nhật trạng thái cam kết.", "tick");
  },
  resolveYesterdayItem(ctx, payload) {
    const { kind, id, sourceDate, action, reason } = payload || {};
    if (!isDateKey(sourceDate) || sourceDate !== addDaysToKey(ctx.day, -1) ||
        !["commitment", "plan"].includes(kind) || !["carry", "drop"].includes(action))
      return warn(ctx, "Yêu cầu xử lý việc hôm qua không hợp lệ.");
    if (action === "drop" && !nonBlankText(reason))
      return warn(ctx, "Bắt buộc nhập lý do bỏ việc.");

    const { state } = ctx;
    const isPlan = kind === "plan";
    const item = isPlan
      ? state.schedulePlans.find((p) => p.id === id && p.date === sourceDate && p.repeat === "none" && !p.completed)
      : state.dailyLogs[sourceDate]?.commitments.find((c) => c.id === id && c.status === "pending");
    if (!item) return warn(ctx, "Việc hôm qua đã được xử lý hoặc không tồn tại.");

    const today = logFor(state, ctx.day);
    if (action === "drop") {
      if (isPlan) removeEntry(state.schedulePlans, id);
      else Object.assign(item, { status: "failed", failReason: reason.trim() });
      today.droppedTasks.push({
        id: ctx.id, title: item.title, sourceDate, reason: reason.trim(), droppedAt: ctx.iso,
      });
      return feedback(ctx, "Đã ghi nhận bỏ việc vào lịch sử.", "tick", "warning");
    }

    const carriedDays = (item.carriedDays || 0) + 1;
    if (!Number.isSafeInteger(carriedDays)) return warn(ctx, "Số ngày dời việc vượt giới hạn.");
    if (isPlan) {
      Object.assign(item, { date: ctx.day, carriedDays });
    } else {
      Object.assign(item, { status: "failed", failReason: "Dời sang hôm nay" });
      const carried = { id: ctx.id, title: item.title, carriedDays };
      if (!today.commitmentsLocked && today.commitments.length < 3) {
        today.commitments.push({ ...carried, status: "pending", failReason: "" });
      } else {
        state.schedulePlans.push({ ...structuredClone(schedulePlanDefaults), ...carried, date: ctx.day });
      }
    }
    feedback(ctx, "Đã dời việc sang hôm nay.");
  },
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
  completeTimerEarly(ctx) {
    const log = logFor(ctx.state, ctx.day);
    const recordedCount = log.focusSessions.length;
    focusActions.completeTimerEarly(ctx);
    if (log.focusSessions.length > recordedCount)
      onFocusRecorded(ctx, ctx.day, log);
  },
  cancelTimer(ctx, reason) {
    const log = logFor(ctx.state, ctx.day);
    const recordedCount = log.abortedFocusSessions.length;
    focusActions.cancelTimer(ctx, reason);
    if (log.abortedFocusSessions.length > recordedCount)
      snapshotDailyTargets(ctx.state, log);
  },
  startSleep(ctx) {
    if (ctx.state.profile.sleepingSince) return;
    const log = logFor(ctx.state, ctx.day);
    const hour = new Date(ctx.now).getHours();
    const { sleepCurfewHour = 23, resetHour } = ctx.state.settings;
    snapshotDailyTargets(ctx.state, log);
    if ((hour >= 18 || hour < resetHour) && log.sleepCurfewMet === null)
      log.sleepCurfewMet = hour >= 18 && hour < sleepCurfewHour;
    ctx.state.profile.sleepingSince = ctx.iso;
    feedback(ctx, "Chúc ngủ ngon!", "tick");
  },
  endSleep,
  checkInToday(ctx) {
    endSleep(ctx);
    if (!ctx.ok) return;
    const log = logFor(ctx.state, ctx.day);
    if (log.checkedInAt) return;
    snapshotDailyTargets(ctx.state, log);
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
    removeAndNotify(
      ctx,
      ctx.state.quickNotes,
      id,
      "Đã xóa ghi chú nhanh.",
      "quickNotes",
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
      carriedDays: candidate.carriedDays,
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
    removeAndNotify(
      ctx,
      ctx.state.schedulePlans,
      id,
      "Đã xóa kế hoạch.",
      "schedulePlans",
    );
  },
  createSpacedReviewPlans(ctx, title, baseDateKey, category = "study") {
    if (!nonBlankText(title) || !isDateKey(baseDateKey))
      return warn(ctx, "Kiểm tra tiêu đề và ngày gốc hợp lệ.");
    if (!["study", "work", "personal", "health", "other"].includes(category))
      return warn(ctx, "Nhóm lịch trình không hợp lệ.");
    const trimmed = title.trim();
    const firstReviewDate = addDaysToKey(baseDateKey, 1);
    const plans = ctx.state.schedulePlans;
    if (
      plans.some(
        (plan) =>
          plan.date === firstReviewDate && plan.title === `Ôn lần 1: ${trimmed}`,
      )
    ) {
      return warn(ctx, "Lịch ôn cho mục này đã tồn tại.");
    }
    const offsets = [1, 3, 7, 14];
    offsets.forEach((offset, idx) => {
      plans.push({
        id: `${ctx.id}-sr-${offset}`,
        date: addDaysToKey(baseDateKey, offset),
        title: `Ôn lần ${idx + 1}: ${trimmed}`,
        startTime: "",
        endTime: "",
        category,
        location: "",
        note: `Nhắc ôn ngắt quãng (+${offset} ngày)`,
        completed: false,
        repeat: "none",
        completedDates: [],
        carriedDays: 0,
      });
    });
    feedback(ctx, "Đã tạo 4 lịch ôn ngắt quãng (1–3–7–14 ngày).", "success");
  },
  saveDeadline(ctx, id, draft) {
    if (Array.isArray(draft?.subtasks)) {
      const subtasks = draft.subtasks.map((item, i) => ({
        id: VALID_ID(item?.id) ? item.id : `${ctx.id}-st-${i + 1}`,
        text: typeof item?.text === "string" ? item.text.trim() : "",
        done: item?.done === undefined ? false : item.done,
      }));
      draft = { ...draft, subtasks };
    }
    saveAndNotify(
      ctx,
      "deadlines",
      id,
      draft,
      "Đã thêm deadline.",
      "Đã cập nhật deadline.",
      (existing) => ({
        completed: existing?.completed ?? false,
        completedAt: existing?.completedAt ?? null,
      }),
    );
  },
  toggleDeadlineSubtask(ctx, deadlineId, subtaskId) {
    const deadline = ctx.state.deadlines.find((item) => item.id === deadlineId);
    const subtask = deadline?.subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return;
    subtask.done = !subtask.done;
    ctx.sound = "tick";
  },
  toggleDeadline(ctx, id) {
    const item = ctx.state.deadlines.find((entry) => entry.id === id);
    if (!item) return;
    item.completed = !item.completed;
    item.completedAt = item.completed ? ctx.iso : null;
    feedback(
      ctx,
      item.completed ? "Đã hoàn thành deadline." : "Đã mở lại deadline.",
      item.completed ? "success" : "tick",
      item.completed ? "success" : "info",
    );
  },
  deleteDeadline(ctx, id) {
    if (ctx.timer.deadlineId === id) ctx.timer.deadlineId = null;
    removeAndNotify(
      ctx,
      ctx.state.deadlines,
      id,
      "Đã xóa deadline.",
      "deadlines",
    );
  },
  addWorkout(ctx, draft) {
    return handlers.saveWorkout(ctx, ctx.day, null, draft);
  },
  saveWorkout(ctx, dayKey, id, draft) {
    if (!isDateKey(dayKey)) return warn(ctx, "Ngày không hợp lệ.");
    const workouts = ctx.state.dailyLogs[dayKey]?.workouts ?? [];
    const prevKey = id == null && draft?.name && draft?.unit
      ? normalizeWorkoutKey(draft.name, draft.unit)
      : null;
    const prevRecord = prevKey
      ? getWorkoutRecords(ctx.state.dailyLogs).find((r) => r.key === prevKey)
      : null;
    if (
      !saveEntry(
        ctx,
        "workouts",
        id,
        draft,
        (existing) => ({ loggedAt: existing?.loggedAt ?? ctx.iso }),
        workouts,
      )
    )
      return;
    if (id != null) return feedback(ctx, "Đã cập nhật buổi tập.", "tick");
    logFor(ctx.state, dayKey).workouts = workouts;
    if (prevRecord && draft.value > prevRecord.maxValue) {
      feedback(
        ctx,
        `Kỷ lục mới! ${draft.name.trim()}: ${draft.value} ${draft.unit.trim()}`,
        "success",
      );
      return;
    }
    feedback(ctx, "Đã lưu buổi tập.", "success");
  },
  deleteWorkout(ctx, dayKey, id) {
    const log = isDateKey(dayKey) && ctx.state.dailyLogs[dayKey];
    if (log)
      removeAndNotify(ctx, log.workouts, id, "Đã xóa buổi tập.", "workouts", {
        dayKey,
      });
  },
  addTransaction(ctx, draft) {
    return handlers.saveTransaction(ctx, null, draft);
  },
  saveTransaction(ctx, id, draft) {
    const { transactions, walletBalances } = ctx.state;
    const updated = saveEntry(
      ctx,
      "transactions",
      id,
      draft,
      (existing) => ({
        createdAt: existing?.createdAt ?? ctx.iso,
        dateKey: draft.dateKey ?? existing?.dateKey ?? ctx.calendarDate,
        account: draft.account ?? existing?.account ?? entrySchemas.transactions.defaults.account,
      }),
      transactions,
      (item, existing) => {
        const next = { ...walletBalances };
        if (
          (existing && !applyBalanceDelta(next, existing.account, existing.type, existing.amount, -1)) ||
          !applyBalanceDelta(next, item.account, item.type, item.amount)
        )
          return warn(ctx, "Số dư ví vượt giới hạn.");
        ctx.state.walletBalances = next;
        return true;
      },
    );
    if (!updated) return;
    if (id != null) return feedback(ctx, "Đã cập nhật giao dịch.", "tick");
    feedback(ctx, draft.type === "income" ? "Đã ghi khoản thu." : "Đã ghi khoản chi.");
  },
  deleteTransaction(ctx, id) {
    const { transactions, walletBalances } = ctx.state;
    const item = transactions.find((row) => row.id === id);
    if (!item) return;
    if (!applyBalanceDelta(walletBalances, item.account, item.type, item.amount, -1))
      return warn(ctx, "Số dư ví vượt giới hạn.");
    if (item.id.startsWith(SEPAY_TRANSACTION_PREFIX)) {
      const externalId = item.id.slice(SEPAY_TRANSACTION_PREFIX.length);
      if (!ctx.state.deletedBankTxIds.includes(externalId))
        ctx.state.deletedBankTxIds.push(externalId);
    }
    removeAndNotify(
      ctx,
      transactions,
      id,
      "Đã xóa giao dịch.",
      "transactions",
    );
  },
  setWalletBalances(ctx, draft) {
    const { cash, bank } = draft ?? {};
    if (!Number.isSafeInteger(cash) || cash < 0 || !Number.isSafeInteger(bank) || bank < 0)
      return warn(ctx, "Số dư phải là số nguyên không âm.");
    ctx.state.walletBalances = { cash, bank };
    feedback(ctx, "Đã cập nhật số dư ví.", "success");
  },
  transferWalletFunds(ctx, draft) {
    const { from, to, amount } = draft ?? {};
    if (!isWalletAccount(from) || !isWalletAccount(to) || from === to || !isPositiveInteger(amount))
      return warn(ctx, "Thông tin chuyển tiền không hợp lệ.");
    const { walletBalances } = ctx.state;
    if (walletBalances[from] < amount)
      return warn(ctx, "Số dư nguồn không đủ để chuyển.");
    if (!applyBalanceDelta(walletBalances, to, "income", amount))
      return warn(ctx, "Số dư ví vượt giới hạn.");
    walletBalances[from] -= amount;
    feedback(ctx, "Đã chuyển tiền giữa hai ví.", "success");
  },
  syncBankTransactions(ctx, rawPayload, options = {}) {
    if (!Array.isArray(rawPayload?.transactions ?? rawPayload))
      return warn(ctx, "Dữ liệu SePay trả về không hợp lệ.");
    const preserveBankBalance = options?.preserveBankBalance === true;
    const incoming = normalizeSePayPayload(rawPayload, ctx.calendarDate);
    const { transactions, syncedBankTxIds, deletedBankTxIds, walletBalances } = ctx.state;
    // Transaction IDs and deletion records survive eviction from the recent ID list.
    const seen = new Set([...syncedBankTxIds, ...deletedBankTxIds]);
    for (const { id } of transactions) {
      if (id.startsWith(SEPAY_TRANSACTION_PREFIX))
        seen.add(id.slice(SEPAY_TRANSACTION_PREFIX.length));
    }

    const newTransactions = [];
    const newExternalIds = [];
    const nextBalances = { ...walletBalances };
    for (const { externalId, type, amount, title, category, dateKey } of incoming) {
      if (seen.has(externalId)) continue;
      if (
        !preserveBankBalance &&
        !applyBalanceDelta(nextBalances, "bank", type, amount)
      )
        return warn(ctx, "Số dư ví vượt giới hạn.");
      newTransactions.push({
        id: SEPAY_TRANSACTION_PREFIX + externalId,
        account: "bank",
        type,
        amount,
        title,
        category,
        dateKey,
        createdAt: ctx.iso,
      });
      newExternalIds.push(externalId);
      seen.add(externalId);
    }
    if (!preserveBankBalance) {
      const latest = incoming.at(-1);
      if (latest && latest.accumulatedBalance !== null)
        nextBalances.bank = latest.accumulatedBalance;
      ctx.state.walletBalances = nextBalances;
    }

    ctx.state.transactions = transactions.concat(newTransactions);
    ctx.state.syncedBankTxIds = syncedBankTxIds.concat(newExternalIds).slice(-MAX_RECENT_BANK_TX_IDS);
    ctx.state.lastBankSyncAt = ctx.iso;
    if (options?.silentIfEmpty === true && newTransactions.length === 0) return;
    feedback(ctx, "Đã đồng bộ SePay: " + newTransactions.length + " giao dịch mới.", "success");
  },
  saveDebt(ctx, id, draft) {
    saveAndNotify(
      ctx,
      "debts",
      id,
      draft,
      "Đã thêm khoản vay mượn.",
      "Đã cập nhật khoản vay mượn.",
      (existing) => ({
        dateKey:
          draft.dateKey === undefined
            ? (existing?.dateKey ?? ctx.calendarDate)
            : draft.dateKey,
        settled: existing?.settled ?? false,
        settledAt: existing?.settledAt ?? null,
      }),
    );
  },
  toggleDebtSettled(ctx, id, recordTransaction = false) {
    const item = ctx.state.debts.find((entry) => entry.id === id);
    if (!item) return;
    const settled = !item.settled;
    if (recordTransaction && settled) {
      const recorded = appendWalletTransaction(ctx, {
        id: ctx.id + "-debt-tx",
        account: entrySchemas.transactions.defaults.account,
        type: item.direction === "lent" ? "income" : "expense",
        amount: item.amount,
        category: "other",
        title:
          item.direction === "lent"
            ? `Thu hồi nợ: ${item.person}`
            : `Trả nợ: ${item.person}`,
        dateKey: ctx.calendarDate,
        createdAt: ctx.iso,
      });
      if (!recorded) return;
    }
    item.settled = settled;
    item.settledAt = settled ? ctx.iso : null;
    feedback(
      ctx,
      item.settled ? "Đã đánh dấu đã trả." : "Đã hoàn tác khoản vay mượn.",
      item.settled ? "success" : "tick",
      item.settled ? "success" : "info",
    );
  },
  deleteDebt: (ctx, id) =>
    removeAndNotify(ctx, ctx.state.debts, id, "Đã xóa khoản vay mượn.", "debts"),
  saveSavingsGoal: (ctx, id, draft) =>
    saveAndNotify(
      ctx,
      "savingsGoals",
      id,
      draft,
      "Đã thêm mục tiêu tiết kiệm.",
      "Đã cập nhật mục tiêu tiết kiệm.",
    ),
  adjustSavingsGoal(ctx, id, delta, recordTransaction = false) {
    const goal = ctx.state.savingsGoals.find((entry) => entry.id === id);
    if (!goal) return;
    if (
      !Number.isSafeInteger(delta) ||
      !Number.isSafeInteger(goal.savedAmount + delta)
    )
      return warn(ctx, "Số tiền điều chỉnh không hợp lệ.");
    const nextSaved = Math.max(0, goal.savedAmount + delta);
    const appliedDelta = nextSaved - goal.savedAmount;
    if (recordTransaction && appliedDelta !== 0) {
      const recorded = appendWalletTransaction(ctx, {
        id: ctx.id + "-goal-tx",
        account: entrySchemas.transactions.defaults.account,
        type: appliedDelta > 0 ? "expense" : "income",
        amount: Math.abs(appliedDelta),
        category: "other",
        title:
          appliedDelta > 0
            ? `Nạp quỹ: ${goal.title}`
            : `Rút quỹ: ${goal.title}`,
        dateKey: ctx.calendarDate,
        createdAt: ctx.iso,
      });
      if (!recorded) return;
    }
    goal.savedAmount = nextSaved;
    feedback(
      ctx,
      delta >= 0 ? "Đã nạp thêm vào quỹ." : "Đã rút bớt từ quỹ.",
      delta > 0 ? "success" : "tick",
      delta >= 0 ? "success" : "info",
    );
  },
  deleteSavingsGoal: (ctx, id) =>
    removeAndNotify(
      ctx,
      ctx.state.savingsGoals,
      id,
      "Đã xóa mục tiêu tiết kiệm.",
      "savingsGoals",
    ),
  saveChore: (ctx, id, draft) =>
    saveAndNotify(
      ctx,
      "recurringChores",
      id,
      draft,
      "Đã thêm việc định kỳ.",
      "Đã cập nhật việc định kỳ.",
    ),
  markChoreDone(ctx, id) {
    const chore = ctx.state.recurringChores.find((entry) => entry.id === id);
    if (!chore) return;
    chore.lastDoneDate = ctx.calendarDate;
    feedback(ctx, "Đã xong việc định kỳ.");
  },
  deleteChore: (ctx, id) =>
    removeAndNotify(
      ctx,
      ctx.state.recurringChores,
      id,
      "Đã xóa việc định kỳ.",
      "recurringChores",
    ),
  saveBirthday: (ctx, id, draft) =>
    saveAndNotify(
      ctx,
      "birthdays",
      id,
      draft,
      "Đã thêm sinh nhật.",
      "Đã cập nhật sinh nhật.",
    ),
  deleteBirthday: (ctx, id) =>
    removeAndNotify(
      ctx,
      ctx.state.birthdays,
      id,
      "Đã xóa sinh nhật.",
      "birthdays",
    ),
  saveVaultNote(ctx, id, draft) {
    saveAndNotify(
      ctx,
      "vaultNotes",
      id,
      draft,
      "Đã lưu ghi chú kho.",
      "Đã cập nhật ghi chú kho.",
      () => ({ updatedAt: ctx.iso }),
    );
  },
  deleteVaultNote: (ctx, id) =>
    removeAndNotify(
      ctx,
      ctx.state.vaultNotes,
      id,
      "Đã xóa ghi chú kho.",
      "vaultNotes",
    ),
  saveExamLog(ctx, id, draft) {
    if (!draft || typeof draft !== "object" || Array.isArray(draft))
      return warn(ctx, "Dữ liệu không hợp lệ.");
    const normalized = {
      ...draft,
      ...(typeof draft.score === "number" && Number.isFinite(draft.score)
        ? { score: round2(draft.score) }
        : {}),
      ...(typeof draft.maxScore === "number" && Number.isFinite(draft.maxScore)
        ? { maxScore: round2(draft.maxScore) }
        : {}),
    };
    const saved = saveAndNotify(
      ctx,
      "examLogs",
      id,
      normalized,
      "Đã lưu bài luyện đề.",
      "Đã cập nhật bài luyện đề.",
    );
    if (saved && id == null && /ielts/i.test(draft.subject + " " + draft.title)) {
      const skill = inferIeltsSkillFromText(draft.title + " " + draft.subject);
      autoMarkIeltsDay(ctx, draft.dateKey, skill, draft.title);
    }
  },
  saveIeltsLog(ctx, dateKey, draft = {}) {
    const targetDay = dateKey || ctx.day;
    if (!isDateKey(targetDay)) return warn(ctx, "Ngày học IELTS không hợp lệ.");
    if (targetDay > ctx.day)
      return warn(ctx, "Không thể đánh dấu ngày học IELTS trong tương lai.");
    if (!draft || typeof draft !== "object" || Array.isArray(draft))
      return warn(ctx, "Dữ liệu không hợp lệ.");
    const { skills = [], note = "" } = draft;
    if (!Array.isArray(skills))
      return warn(ctx, "Kỹ năng IELTS không hợp lệ.");
    const uniqueSkills = [...new Set(skills)];
    if (!uniqueSkills.every((id) => IELTS_SKILL_IDS.includes(id)))
      return warn(ctx, "Kỹ năng IELTS không hợp lệ.");
    if (typeof note !== "string") return warn(ctx, "Ghi chú IELTS không hợp lệ.");
    const log = logFor(ctx.state, targetDay);
    const message = log.ielts ? "Đã cập nhật nhật ký học IELTS." : "Đã đánh dấu ngày học IELTS.";
    log.ielts = {
      skills: uniqueSkills,
      note: note.trim().slice(0, 240),
      source: "manual",
      loggedAt: ctx.iso,
    };
    feedback(ctx, message);
  },
  deleteIeltsLog(ctx, dateKey) {
    const log = ctx.state.dailyLogs[dateKey || ctx.day];
    if (log?.ielts) {
      log.ielts = null;
      feedback(ctx, "Đã bỏ đánh dấu ngày học IELTS.", "tick", "info");
    }
  },
  deleteExamLog: (ctx, id) =>
    removeAndNotify(
      ctx,
      ctx.state.examLogs,
      id,
      "Đã xóa bài luyện đề.",
      "examLogs",
    ),
  saveDailyReflection(ctx, draft) {
    if (
      !draft ||
      typeof draft !== "object" ||
      !Number.isInteger(draft.energy) ||
      draft.energy < 1 ||
      draft.energy > 5 ||
      typeof (draft.highlight ?? "") !== "string"
    )
      return warn(ctx, "Chọn mức năng lượng từ 1 đến 5.");
    logFor(ctx.state, ctx.day).reflection = {
      energy: draft.energy,
      highlight: String(draft.highlight ?? "").trim(),
      savedAt: ctx.iso,
    };
    feedback(ctx, "Đã lưu phản chiếu cuối ngày.", "success");
  },
  savePrepList(ctx, id, draft) {
    const lists = ctx.state.prepLists;
    const existing = id == null ? null : lists.find((l) => l.id === id);
    if (id != null && !existing) return warn(ctx, "Checklist này đã bị xóa.");
    if (!draft || typeof draft !== "object" || !nonBlankText(draft.title))
      return warn(ctx, "Nhập tên checklist hợp lệ.");
    const rawItems = Array.isArray(draft.items)
      ? draft.items
      : existing?.items ?? [];
    const seenIds = new Set();
    const items = [];
    for (let i = 0; i < rawItems.length; i += 1) {
      const entry = rawItems[i];
      if (!entry || !nonBlankText(entry.text))
        return warn(ctx, "Nội dung mục checklist không được để trống.");
      const itemId = VALID_ID(entry.id)
        ? entry.id
        : `${ctx.id}-item-${i + 1}`;
      if (seenIds.has(itemId)) return warn(ctx, "Trùng mã mục checklist.");
      seenIds.add(itemId);
      items.push({
        id: itemId,
        text: entry.text.trim(),
        done: Boolean(entry.done),
      });
    }
    const list = {
      id: id ?? ctx.id,
      title: draft.title.trim(),
      items,
    };
    if (existing) Object.assign(existing, list);
    else lists.push(list);
    feedback(
      ctx,
      id == null ? "Đã tạo checklist chuẩn bị." : "Đã cập nhật checklist.",
      id == null ? "success" : "tick",
    );
  },
  togglePrepListItem(ctx, listId, itemId) {
    const list = ctx.state.prepLists.find((l) => l.id === listId);
    const item = list?.items.find((entry) => entry.id === itemId);
    if (!item) return;
    item.done = !item.done;
    ctx.sound = "tick";
  },
  resetPrepList(ctx, listId) {
    const list = ctx.state.prepLists.find((l) => l.id === listId);
    if (!list) return;
    for (const item of list.items) item.done = false;
    feedback(ctx, "Đã bỏ chọn toàn bộ checklist.", "tick", "info");
  },
  deletePrepList: (ctx, id) =>
    removeAndNotify(
      ctx,
      ctx.state.prepLists,
      id,
      "Đã xóa checklist.",
      "prepLists",
    ),
  restoreDeletedItem(ctx, payload) {
    if (!payload || typeof payload !== "object" || !payload.item)
      return warn(ctx, "Không thể hoàn tác mục này.");
    const { collection, item, dayKey } = payload;
    if (!VALID_ID(item.id)) return warn(ctx, "Dữ liệu hoàn tác không hợp lệ.");
    if (collection === "schedulePlans") {
      if (!isSchedulePlan(item))
        return warn(ctx, "Dữ liệu hoàn tác không hợp lệ.");
      if (!ctx.state.schedulePlans.some((p) => p.id === item.id))
        ctx.state.schedulePlans.push(structuredClone(item));
    } else if (collection === "quickNotes") {
      if (!nonBlankText(item.text))
        return warn(ctx, "Dữ liệu hoàn tác không hợp lệ.");
      if (!ctx.state.quickNotes.some((n) => n.id === item.id))
        ctx.state.quickNotes.unshift(structuredClone(item));
    } else if (collection === "workouts") {
      if (!isDateKey(dayKey)) return warn(ctx, "Ngày không hợp lệ.");
      const target = logFor(ctx.state, dayKey).workouts;
      const schema = entrySchemas.workouts;
      if (
        !Object.entries(schema.fields).every(([k, test]) => test(item[k]))
      )
        return warn(ctx, "Dữ liệu hoàn tác không hợp lệ.");
      if (!target.some((w) => w.id === item.id))
        target.push(structuredClone(item));
    } else if (collection === "prepLists") {
      try {
        const [normalized] = normalizePrepLists([item]);
        if (!ctx.state.prepLists.some((l) => l.id === normalized.id))
          ctx.state.prepLists.push(normalized);
      } catch {
        return warn(ctx, "Dữ liệu hoàn tác không hợp lệ.");
      }
    } else if (Object.hasOwn(entrySchemas, collection)) {
      const schema = entrySchemas[collection];
      const restored = collection === "transactions" && item.account === undefined
        ? { ...item, account: schema.defaults.account }
        : item;
      if (
        !Object.entries(schema.fields).every(([k, test]) => test(restored[k])) ||
        (schema.validate && !schema.validate(restored))
      )
        return warn(ctx, "Dữ liệu hoàn tác không hợp lệ.");
      const target = ctx.state[collection];
      if (!target.some((row) => row.id === item.id)) {
        if (collection === "transactions") {
          if (!appendWalletTransaction(ctx, structuredClone(restored))) return;
          if (restored.id.startsWith(SEPAY_TRANSACTION_PREFIX)) {
            const externalId = restored.id.slice(SEPAY_TRANSACTION_PREFIX.length);
            ctx.state.deletedBankTxIds = ctx.state.deletedBankTxIds.filter(
              (id) => id !== externalId,
            );
          }
        } else target.push(structuredClone(restored));
      }
    } else {
      return warn(ctx, "Không thể hoàn tác mục này.");
    }
    feedback(ctx, "Đã khôi phục mục vừa xóa.", "success");
  },
  markBackupExported(ctx) {
    ctx.state.settings.lastExportedAt = ctx.iso;
    feedback(ctx, "Đã xuất bản sao lưu JSON.", "success");
  },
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
    if (changes && Object.hasOwn(changes, "ieltsWeeklyGoal") && !isIeltsWeeklyGoal(changes.ieltsWeeklyGoal))
      return warn(ctx, "Mục tiêu IELTS phải từ 1 đến 7 ngày mỗi tuần.");
    if (changes && Object.hasOwn(changes, "ieltsTargetBand") && !isIeltsTargetBand(changes.ieltsTargetBand))
      return warn(ctx, "Điểm mục tiêu IELTS phải từ 4 đến 9, theo bước 0.5.");
    if (changes && Object.hasOwn(changes, "ieltsExamDate") && changes.ieltsExamDate !== null && !isDateKey(changes.ieltsExamDate))
      return warn(ctx, "Ngày thi IELTS không hợp lệ.");
    if (changes && Object.hasOwn(changes, "strictMode") && typeof changes.strictMode !== "boolean")
      return warn(ctx, "Chế độ kỷ luật không hợp lệ.");
    if (changes && Object.hasOwn(changes, "dailyFocusTargetMinutes") && !isDailyFocusTarget(changes.dailyFocusTargetMinutes))
      return warn(ctx, "Mục tiêu tập trung phải từ 15 đến 600 phút.");
    if (changes && Object.hasOwn(changes, "sleepCurfewHour") && !isSleepCurfewHour(changes.sleepCurfewHour))
      return warn(ctx, "Giờ giới nghiêm phải từ 20 đến 23 giờ.");
    if (
      changes &&
      Object.hasOwn(changes, "weeklyBudget") &&
      !isPositiveInteger(changes.weeklyBudget)
    )
      return warn(ctx, "Ngân sách tuần phải là số nguyên dương.");
    if (
      changes &&
      Object.hasOwn(changes, "budgetPeriodDays") &&
      !isBudgetPeriodDays(changes.budgetPeriodDays)
    )
      return warn(ctx, "Số ngày dùng ngân sách phải từ 1 đến 3650 ngày.");
    if (
      changes &&
      Object.hasOwn(changes, "budgetConfigured") &&
      typeof changes.budgetConfigured !== "boolean"
    )
      return warn(ctx, "Trạng thái cấu hình ngân sách không hợp lệ.");
    if (
      changes &&
      Object.hasOwn(changes, "vaultPinHash") &&
      changes.vaultPinHash !== null &&
      !isHexHash(changes.vaultPinHash)
    )
      return warn(ctx, "Mã PIN không hợp lệ.");
    if (
      changes &&
      Object.hasOwn(changes, "lastExportedAt") &&
      changes.lastExportedAt !== null &&
      (typeof changes.lastExportedAt !== "string" ||
        !Number.isFinite(Date.parse(changes.lastExportedAt)))
    )
      return warn(ctx, "Mốc thời gian sao lưu không hợp lệ.");
    if (changes && Object.hasOwn(changes, "theme") && !isTheme(changes.theme))
      return warn(ctx, "Chế độ giao diện không hợp lệ.");
    if (
      changes &&
      Object.hasOwn(changes, "notificationsEnabled") &&
      typeof changes.notificationsEnabled !== "boolean"
    )
      return warn(ctx, "Trạng thái thông báo không hợp lệ.");
    if (
      changes &&
      Object.hasOwn(changes, "reminderLeadMinutes") &&
      !isReminderLeadMinutes(changes.reminderLeadMinutes)
    )
      return warn(ctx, "Thời gian nhắc trước phải từ 0 đến 120 phút.");
    const changesWaterGoal = changes && Object.hasOwn(changes, "waterGoal");
    if (changesWaterGoal && !isWaterGoal(changes.waterGoal))
      return warn(ctx, "Mục tiêu nước phải là số nguyên dương.");
    const { settings, dailyLogs } = ctx.state;
    const changesIeltsGoal = changes && ["ieltsWeeklyGoal", "ieltsTargetBand", "ieltsExamDate"].some(
      (key) => Object.hasOwn(changes, key) && changes[key] !== settings[key],
    );
    const changesTargets = changes && [
      "dailyFocusTargetMinutes",
      "sleepCurfewHour",
      "weeklyBudget",
      "budgetPeriodDays",
    ].some(
      (key) => Object.hasOwn(changes, key) && changes[key] !== settings[key],
    );
    if (changesTargets) {
      const prevTargets = snapshotTargetsFrom(settings);
      for (const [dayKey, log] of Object.entries(dailyLogs)) {
        if (dayKey < ctx.day && log.disciplineTargets == null)
          log.disciplineTargets = { ...prevTargets };
      }
    }
    Object.assign(settings, changes);
    if (changesTargets && dailyLogs[ctx.day])
      dailyLogs[ctx.day].disciplineTargets = snapshotTargetsFrom(settings);
    if (changesWaterGoal) {
      const day = getLogicalDateKey(
        new Date(ctx.now),
        ctx.state.settings.resetHour,
      );
      awardWaterGoal(ctx, day, logFor(ctx.state, day));
    } else if (
      changes &&
      (Object.hasOwn(changes, "weeklyBudget") ||
        Object.hasOwn(changes, "budgetPeriodDays"))
    ) {
      feedback(ctx, "Đã lưu ngân sách chi tiêu.", "success");
    } else if (
      changes &&
      (Object.hasOwn(changes, "notificationsEnabled") ||
        Object.hasOwn(changes, "reminderLeadMinutes"))
    ) {
      feedback(ctx, "Đã lưu cài đặt thông báo nhắc nhở.", "success");
    }
    if (changesIeltsGoal) feedback(ctx, "Đã lưu mục tiêu IELTS.", "success");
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
    if (
      timer.mode !== "stopwatch" &&
      timer.status === "running" &&
      timer.targetEndTime <= now
    ) {
      const endedAt = timer.targetEndTime;
      recordFocus(ctx, timer.plannedMinutes, true, endedAt);
      // A countdown that finished in the background may belong to an earlier day.
      const focusDay = getLogicalDateKey(new Date(endedAt), state.settings.resetHour);
      onFocusRecorded(ctx, focusDay, logFor(state, focusDay));
    }
    advanceDay(state, ctx.day, ctx.notices);
  }
  handlers[command.type](ctx, ...(command.args || []));
  ctx.day = dayAt(ctx.state);
  advanceDay(ctx.state, ctx.day, ctx.notices);
  return ctx;
}
