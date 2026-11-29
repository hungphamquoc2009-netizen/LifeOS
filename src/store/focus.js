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
export function idleTimer(tagId, plannedMinutes = 25) {
  return {
    status: "idle",
    tagId,
    plannedMinutes,
    remainingMs: plannedMinutes * 60000,
    targetEndTime: null,
  };
}
export function normalizeTimer(raw, tags) {
  const tagId = tags.find((t) => t.id === raw?.tagId)?.id || tags[0].id;
  const timer = idleTimer(
    tagId,
    validMinutes(raw?.plannedMinutes) ? raw.plannedMinutes : 25,
  );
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
  return timer.status === "running"
    ? Math.max(0, timer.targetEndTime - now)
    : timer.remainingMs;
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
  });
  award(state, day, tag.stat, totalXp, coins);
  updateQualification(state, day, was);
  ctx.timer = idleTimer(tag.id, timer.plannedMinutes);
  ctx.sound = "timer";
  notice(
    ctx,
    `Hoàn thành ${minutes} phút Focus. +${totalXp} XP, +${coins} Xu.`,
  );
}

export const focusActions = {
  setTimerConfig(ctx, minutes) {
    if (ctx.timer.status === "idle" && validMinutes(minutes))
      ctx.timer = idleTimer(ctx.timer.tagId, minutes);
  },
  setTimerTag(ctx, id) {
    if (ctx.timer.status === "idle" && ctx.state.tags.some((t) => t.id === id))
      ctx.timer.tagId = id;
  },
  startTimer(ctx, minutes) {
    const t = ctx.timer;
    if (t.status === "running") return;
    if (t.status === "idle" && minutes !== undefined) {
      if (!validMinutes(minutes))
        return warn(ctx, "Nhập số phút nguyên từ 1 đến 180.");
      Object.assign(t, idleTimer(t.tagId, minutes));
    }
    t.targetEndTime = ctx.now + t.remainingMs;
    t.status = "running";
    ctx.sound = "tick";
  },
  pauseTimer(ctx) {
    if (ctx.timer.status !== "running") return;
    ctx.timer.remainingMs = remainingAt(ctx.timer, ctx.now);
    Object.assign(ctx.timer, { status: "paused", targetEndTime: null });
    ctx.sound = "tick";
  },
  cancelTimer(ctx) {
    ctx.timer = idleTimer(ctx.timer.tagId, ctx.timer.plannedMinutes);
    ctx.sound = "tick";
  },
  completeTimerEarly(ctx) {
    if (ctx.timer.status === "idle") return;
    const minutes = Math.floor(
      ctx.timer.plannedMinutes - remainingAt(ctx.timer, ctx.now) / 60000,
    );
    if (minutes < MIN_EARLY_COMPLETE_MINUTES)
      return warn(ctx, "Chưa đủ 5 phút để nhận thưởng.");
    recordFocus(ctx, minutes, false, ctx.now);
  },
};
