export const DEFAULT_TAGS = [
  { id: "tag-math", name: "Toán", stat: "INT", color: "#3B82F6" },
  { id: "tag-physics", name: "Vật Lý", stat: "INT", color: "#06B6D4" },
  { id: "tag-english", name: "Tiếng Anh", stat: "INT", color: "#6366F1" },
  { id: "tag-coding", name: "Lập trình", stat: "INT", color: "#10B981" },
];

export const DEFAULT_HABITS = [
  {
    id: "habit-walk",
    title: "Đạp xe & đi bộ công viên",
    stat: "STR",
    difficulty: "medium",
    isMinimumViable: true,
    icon: "Bike",
  },
  {
    id: "habit-workout",
    title: "Tập xà đơn & chống đẩy",
    stat: "STR",
    difficulty: "medium",
    isMinimumViable: false,
    icon: "Dumbbell",
  },
  {
    id: "habit-deepwork",
    title: "Học sâu 1 giờ không chạm điện thoại",
    stat: "DIS",
    difficulty: "hard",
    isMinimumViable: false,
    icon: "Flame",
  },
  {
    id: "habit-reading",
    title: "Ôn từ vựng / Đọc sách 15 phút",
    stat: "INT",
    difficulty: "easy",
    isMinimumViable: true,
    icon: "BookOpen",
  },
];

export const DEFAULT_REWARDS = [
  {
    id: "reward-game",
    title: "30 phút chơi game",
    cost: 30,
    icon: "Gamepad2",
  },
  {
    id: "reward-movie",
    title: "Xem 1 tập phim",
    cost: 40,
    icon: "Film",
  },
  {
    id: "reward-snack",
    title: "Bữa ăn vặt tự thưởng",
    cost: 50,
    icon: "Coffee",
  },
];

export function createEmptyDailyLog() {
  return {
    focusMinutes: 0,
    focusByTag: {},
    focusSessions: [],
    habitAwards: {},
    taskAwards: {},
    completedHabitIds: [],
    completedTaskIds: [],
    review: null,
    xpEarned: 0,
    coinsEarned: 0,
  };
}

export function createInitialState(todayKey) {
  return {
    version: 1,
    profile: {
      name: "Adventurer",
      totalXp: 0,
      coins: 0,
      streakFreezes: 0,
      currentStreak: 0,
      longestStreak: 0,
      lastQualifiedDate: null,
      lastEvaluatedDate: todayKey,
    },
    stats: {
      INT: 0,
      STR: 0,
      DIS: 0,
    },
    settings: {
      resetHour: 4,
      soundEnabled: true,
      minimumViableMode: false,
    },
    tags: DEFAULT_TAGS,
    habits: DEFAULT_HABITS,
    tasks: [],
    rewards: DEFAULT_REWARDS,
    redemptions: [],
    dailyLogs: {
      [todayKey]: createEmptyDailyLog(),
    },
  };
}
