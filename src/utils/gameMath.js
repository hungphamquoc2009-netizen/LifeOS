export const STAT_META = {
  INT: {
    key: "INT",
    label: "Trí tuệ",
    short: "INT",
    color: "#3B82F6",
    bgClass: "bg-blue-500/15",
    textClass: "text-blue-400",
    borderClass: "border-blue-500/30",
    barClass: "bg-[#3B82F6]",
  },
  STR: {
    key: "STR",
    label: "Thể lực",
    short: "STR",
    color: "#F97316",
    bgClass: "bg-orange-500/15",
    textClass: "text-orange-400",
    borderClass: "border-orange-500/30",
    barClass: "bg-[#F97316]",
  },
  DIS: {
    key: "DIS",
    label: "Kỷ luật",
    short: "DIS",
    color: "#A855F7",
    bgClass: "bg-purple-500/15",
    textClass: "text-purple-400",
    borderClass: "border-purple-500/30",
    barClass: "bg-[#A855F7]",
  },
};

export const DIFFICULTY_REWARDS = {
  easy: { xp: 15, coins: 10, label: "Dễ" },
  medium: { xp: 30, coins: 15, label: "Vừa" },
  hard: { xp: 50, coins: 25, label: "Khó" },
};

export const TASK_REWARDS = {
  default: { xp: 20, coins: 10, label: "Chuẩn" },
  easy: { xp: 15, coins: 10, label: "Dễ" },
  medium: { xp: 30, coins: 15, label: "Vừa" },
  hard: { xp: 50, coins: 25, label: "Khó" },
};

export const DAILY_REVIEW_REWARD = {
  stat: "DIS",
  xp: 15,
  coins: 10,
};
export const DAILY_CHECK_IN_REWARD = { stat: "DIS", xp: 10, coins: 5 };
export const DAILY_WATER_REWARD = { stat: "STR", xp: 10, coins: 5 };

export const STREAK_FREEZE_PRICE = 100;
export const MIN_EARLY_COMPLETE_MINUTES = 5;
export const STREAK_MIN_FOCUS_MINUTES = 15;

/**
 * Total cumulative XP required to reach level N (N >= 1).
 * Formula: floor(100 * (n - 1)^1.5)
 */
export function xpForLevel(n) {
  if (n <= 1) return 0;
  return Math.floor(100 * Math.pow(n - 1, 1.5));
}

/**
 * Derive level and progress directly from totalXp so undo/rollback is always exact.
 */
export function getLevelInfo(totalXp) {
  const safeXp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let level = 1;

  while (safeXp >= xpForLevel(level + 1)) {
    level += 1;
    if (level >= 999) break;
  }

  const currentLevelBase = xpForLevel(level);
  const nextLevelBase = xpForLevel(level + 1);
  const currentLevelXp = safeXp - currentLevelBase;
  const nextLevelXp = Math.max(1, nextLevelBase - currentLevelBase);
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((currentLevelXp / nextLevelXp) * 100))
  );

  return {
    level,
    totalXp: safeXp,
    currentLevelXp,
    nextLevelXp,
    progressPercent,
  };
}

/**
 * Calculate Focus session rewards.
 * 1 XP/minute + 20% bonus XP if completed in full; Coins = ceil(minutes * 0.5).
 */
export function calculateFocusRewards(minutes, isComplete = true) {
  const safeMinutes = Math.max(0, Math.floor(Number(minutes) || 0));
  if (safeMinutes === 0) {
    return { baseXp: 0, bonusXp: 0, totalXp: 0, coins: 0 };
  }
  const baseXp = safeMinutes;
  const bonusXp = isComplete ? Math.round(baseXp * 0.2) : 0;
  const totalXp = baseXp + bonusXp;
  const coins = Math.ceil(safeMinutes * 0.5);
  return { baseXp, bonusXp, totalXp, coins };
}

export function getHabitReward(difficulty = "medium") {
  return DIFFICULTY_REWARDS[difficulty] || DIFFICULTY_REWARDS.medium;
}

export function getTaskReward(difficulty = "default") {
  return TASK_REWARDS[difficulty] || TASK_REWARDS.default;
}
