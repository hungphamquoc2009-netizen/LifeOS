import { getHabitReward, getTaskReward } from "../utils/gameMath.js";
import { logFor, award, qualifies, updateQualification } from "./progress.js";
import { notice, warn } from "./feedback.js";

export function toggleQuest(ctx, type, id, expected) {
  const { state, day } = ctx;
  const habit = type === "toggleHabit";
  const item = (habit ? state.habits : state.tasks).find((i) => i.id === id);
  if (!item) return;
  const key = habit ? "completedHabitIds" : "completedTaskIds";
  const todayLog = logFor(state, day);
  const done = habit ? todayLog[key].includes(id) : item.completed;
  if (expected !== undefined && done === expected) return;
  const originalDay =
    done && !habit
      ? (state.dailyLogs[item.completedDateKey]?.completedTaskIds.includes(
          id,
        ) &&
          item.completedDateKey) ||
        Object.keys(state.dailyLogs).find((d) =>
          state.dailyLogs[d][key].includes(id),
        ) ||
        day
      : day;
  const log = logFor(state, originalDay);
  const receipts = habit ? log.habitAwards : log.taskAwards;
  const reward = (habit ? getHabitReward : getTaskReward)(item.difficulty);
  const receipt = receipts[id] || {
    day: originalDay,
    title: item.title,
    stat: item.stat,
    xp: reward.xp,
    coins: reward.coins,
  };
  if (done && receipt.unverifiedLegacy) {
    return warn(
      ctx,
      "Bản cũ thiếu chi tiết thưởng của lần hoàn thành này. Đã giữ nguyên XP, Xu và trạng thái thói quen.",
    );
  }
  if (done && state.profile.coins < receipt.coins)
    return warn(
      ctx,
      `Cần ${receipt.coins} Xu để hoàn tác. Một phần Xu đã được sử dụng.`,
    );
  if (
    done &&
    (state.profile.totalXp < receipt.xp ||
      state.stats[receipt.stat] < receipt.xp ||
      log.xpEarned < receipt.xp ||
      log.coinsEarned < receipt.coins)
  ) {
    return warn(
      ctx,
      "Số liệu cũ không đủ để hoàn tác phần thưởng này chính xác.",
    );
  }
  const was = qualifies(log);
  const sign = done ? -1 : 1;
  if (done) delete receipts[id];
  else receipts[id] = receipt;
  log[key] = done ? log[key].filter((x) => x !== id) : [...log[key], id];
  if (!habit)
    Object.assign(item, {
      completed: !done,
      completedAt: done ? null : ctx.iso,
      completedDateKey: done ? null : day,
    });
  award(
    state,
    originalDay,
    receipt.stat,
    sign * receipt.xp,
    sign * receipt.coins,
  );
  if (habit) updateQualification(state, day, was);
  ctx.sound = done ? "tick" : "success";
  if (!done) {
    ctx.vibrate = true;
    notice(ctx, `+${reward.xp} ${item.stat} XP, +${reward.coins} Xu`);
  }
}
