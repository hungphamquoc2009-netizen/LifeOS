import { getLogicalDateKey } from "../utils/dateUtils.js";
import {
  calculateFocusRewards,
  MIN_EARLY_COMPLETE_MINUTES,
} from "../utils/gameMath.js";
import {
  advanceDay,
  logFor,
  award,
  qualifies,
  updateQualification,
} from "./progress.js";
import { notice, warn } from "./feedback.js";

export const validMinutes = (v) => Number.isInteger(v) && v >= 1 && v <= 180;
export const validMode = (v) => v === "countdown" || v === "stopwatch";
const MAX_STOPWATCH_MINUTES = 480;

export function idleTimer(
  tagId,
  plannedMinutes = 25,
  mode = "countdown",
  deadlineId = null,
) {
  return {
    status: "idle",
    mode: mode === "stopwatch" ? "stopwatch" : "countdown",
    tagId,
    plannedMinutes,
    remainingMs: plannedMinutes * 60000,
    targetEndTime: null,
    elapsedMs: 0,
    startedAt: null,
    deadlineId: deadlineId || null,
  };
}

export function normalizeTimer(raw, tags) {
  const tagId = tags.find((t) => t.id === raw?.tagId)?.id || tags[0].id;
  const mode = raw?.mode === "stopwatch" ? "stopwatch" : "countdown";
  const deadlineId =
    typeof raw?.deadlineId === "string" && raw.deadlineId.trim()
      ? raw.deadlineId
      : null;
  const timer = idleTimer(
    tagId,
    validMinutes(raw?.plannedMinutes) ? raw.plannedMinutes : 25,
    mode,
    deadlineId,
  );
  if (mode === "stopwatch") {
    const elapsedMs =
      Number.isFinite(raw?.elapsedMs) && raw.elapsedMs >= 0 ? raw.elapsedMs : 0;
    if (raw?.status === "paused") {
      return { ...timer, status: "paused", elapsedMs, startedAt: null };
    }
    if (
      raw?.status === "running" &&
      Number.isFinite(raw.startedAt) &&
      raw.startedAt > 0 &&
      raw.startedAt < 8.64e15
    ) {
      return { ...timer, status: "running", elapsedMs, startedAt: raw.startedAt };
    }
    return timer;
  }
  if (raw?.status === "paused" && Number.isFinite(raw.remainingMs)) {
    return {
      ...timer,
      status: "paused",
      remainingMs: Math.max(0, Math.min(timer.remainingMs, raw.remainingMs)),
    };
  }
  if (
    raw?.status === "running" &&
    Number.isFinite(raw.targetEndTime) &&
    raw.targetEndTime > 0 &&
    raw.targetEndTime < 8.64e15
  ) {
    return { ...timer, status: "running", targetEndTime: raw.targetEndTime };
  }
  return timer;
}

export function remainingAt(timer, now) {
  if (timer.mode === "stopwatch") return 0;
  return timer.status === "running"
    ? Math.max(0, timer.targetEndTime - now)
    : timer.remainingMs;
}

export function elapsedAt(timer, now) {
  if (timer.mode === "stopwatch") {
    const base = Number.isFinite(timer.elapsedMs) ? timer.elapsedMs : 0;
    return timer.status === "running" && Number.isFinite(timer.startedAt)
      ? Math.max(0, base + (now - timer.startedAt))
      : Math.max(0, base);
  }
  const planned = (timer.plannedMinutes || 25) * 60000;
  return Math.max(0, planned - remainingAt(timer, now));
}

export function recordFocus(ctx, minutes, complete, at) {
  const { state, timer } = ctx;
  const day = getLogicalDateKey(new Date(at), state.settings.resetHour);
  advanceDay(state, day, ctx.notices);
  const log = logFor(state, day);
  const was = qualifies(log);
  const tag = state.tags.find((t) => t.id === timer.tagId) || state.tags[0];
  const { totalXp, coins } = calculateFocusRewards(minutes, complete);
  log.focusMinutes += minutes;
  log.focusByTag[tag.id] = (log.focusByTag[tag.id] || 0) + minutes;
  log.focusSessions.push({
    id: ctx.id + "-focus",
    tagId: tag.id,
    tagName: tag.name,
    color: tag.color,
    minutes,
    isComplete: complete,
    xp: totalXp,
    coins,
    completedAt: new Date(at).toISOString(),
    ...(timer.deadlineId ? { deadlineId: timer.deadlineId } : {}),
  });
  award(state, day, tag.stat, totalXp, coins);
  updateQualification(state, day, was);
  ctx.timer = idleTimer(tag.id, timer.plannedMinutes, timer.mode, null);
  ctx.sound = "timer";
  notice(ctx, `Hoàn thành ${minutes} phút tập trung.`);
}

export const focusActions = {
  setTimerConfig(ctx, minutes) {
    if (ctx.timer.status === "idle" && validMinutes(minutes))
      ctx.timer = idleTimer(
        ctx.timer.tagId,
        minutes,
        ctx.timer.mode,
        ctx.timer.deadlineId,
      );
  },
  extendTimer(ctx) {
    const timer = ctx.timer;
    if (timer.mode !== "countdown" || !validMinutes(timer.plannedMinutes + 1))
      return;
    timer.plannedMinutes++;
    timer.remainingMs += 60000;
    if (timer.status === "running") timer.targetEndTime += 60000;
  },
  setTimerTag(ctx, id) {
    if (ctx.timer.status === "idle" && ctx.state.tags.some((t) => t.id === id))
      ctx.timer.tagId = id;
  },
  setTimerMode(ctx, mode) {
    if (ctx.timer.status !== "idle" || !validMode(mode)) return;
    ctx.timer = idleTimer(
      ctx.timer.tagId,
      ctx.timer.plannedMinutes,
      mode,
      ctx.timer.deadlineId,
    );
  },
  setTimerDeadline(ctx, deadlineId) {
    if (ctx.timer.status !== "idle") return;
    if (deadlineId === null || deadlineId === "") {
      ctx.timer.deadlineId = null;
      return;
    }
    if (
      ctx.state.deadlines?.some(
        (item) => item.id === deadlineId && !item.completed,
      )
    ) {
      ctx.timer.deadlineId = deadlineId;
    }
  },
  startTimer(ctx, minutes) {
    const t = ctx.timer;
    if (t.status === "running") return;
    if (t.mode === "stopwatch") {
      t.startedAt = ctx.now;
      t.status = "running";
      ctx.sound = "tick";
      return;
    }
    if (t.status === "idle" && minutes !== undefined) {
      if (!validMinutes(minutes))
        return warn(ctx, "Nhập số phút nguyên từ 1 đến 180.");
      Object.assign(t, idleTimer(t.tagId, minutes, t.mode, t.deadlineId));
    }
    t.targetEndTime = ctx.now + t.remainingMs;
    t.status = "running";
    ctx.sound = "tick";
  },
  pauseTimer(ctx) {
    if (ctx.timer.status !== "running") return;
    if (ctx.timer.mode === "stopwatch") {
      ctx.timer.elapsedMs = elapsedAt(ctx.timer, ctx.now);
      ctx.timer.startedAt = null;
      ctx.timer.status = "paused";
      ctx.sound = "tick";
      return;
    }
    ctx.timer.remainingMs = remainingAt(ctx.timer, ctx.now);
    Object.assign(ctx.timer, { status: "paused", targetEndTime: null });
    ctx.sound = "tick";
  },
  cancelTimer(ctx, abortReason) {
    if (ctx.timer.status !== "idle" && typeof abortReason === "string" && abortReason.trim()) {
      const tag = ctx.state.tags.find((item) => item.id === ctx.timer.tagId) || ctx.state.tags[0];
      logFor(ctx.state, ctx.day).abortedFocusSessions.push({
        id: ctx.id + "-abort",
        tagId: tag.id,
        tagName: tag.name,
        minutesElapsed: Math.floor(elapsedAt(ctx.timer, ctx.now) / 60000),
        plannedMinutes: ctx.timer.plannedMinutes,
        mode: ctx.timer.mode,
        reason: abortReason.trim(),
        abortedAt: ctx.iso,
      });
      notice(ctx, "Đã ghi nhận phá phiên tập trung.", "warning");
    }
    ctx.timer = idleTimer(
      ctx.timer.tagId,
      ctx.timer.plannedMinutes,
      ctx.timer.mode,
      ctx.timer.deadlineId,
    );
    ctx.sound = "tick";
  },
  completeTimerEarly(ctx) {
    if (ctx.timer.status === "idle") return;
    const isStopwatch = ctx.timer.mode === "stopwatch";
    const elapsedMinutes = Math.floor(elapsedAt(ctx.timer, ctx.now) / 60000);
    const minutes = isStopwatch
      ? Math.min(elapsedMinutes, MAX_STOPWATCH_MINUTES)
      : elapsedMinutes;
    if (minutes < MIN_EARLY_COMPLETE_MINUTES)
      return warn(ctx, "Chưa đủ 5 phút để lưu phiên tập trung.");
    recordFocus(ctx, minutes, isStopwatch, ctx.now);
  },
};
