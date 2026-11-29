import { getLogicalDateKey } from "../utils/dateUtils.js";
import {
  DAILY_REVIEW_REWARD,
  getLevelInfo,
  STREAK_FREEZE_PRICE,
} from "../utils/gameMath.js";
import { advanceDay, award, logFor } from "./progress.js";
import { idleTimer, recordFocus, focusActions } from "./focus.js";
import { normalizeBackup } from "./schema.js";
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
    Object.assign(ctx.state.settings, changes);
  },
  toggleMinimumViableMode(ctx) {
    ctx.state.settings.minimumViableMode =
      !ctx.state.settings.minimumViableMode;
    ctx.sound = "tick";
  },
  importData(ctx, data) {
    ctx.state = normalizeBackup(data, ctx.day);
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
  const prevLevel = getLevelInfo(snapshot.state.profile.totalXp).level;
  const newLevel = getLevelInfo(ctx.state.profile.totalXp).level;
  if (!replacing && newLevel > prevLevel) ctx.levelUp = { prevLevel, newLevel };
  return ctx;
}
