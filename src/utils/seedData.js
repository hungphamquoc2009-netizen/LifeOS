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

export const TIMETABLE_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const SUPPLEMENT_SLOTS = ["noon", "evening"];
export const BEDTIME_STEPS = {
  phone: "Cất điện thoại",
  bag: "Soạn đồ cho ngày mai",
  alarm: "Đặt báo thức",
};

const sampleLessons = [
  [
    ["Toán", "07:30", "08:15"],
    ["Ngữ văn", "08:25", "09:10"],
  ],
  [
    ["Tiếng Anh", "07:30", "08:15"],
    ["Vật lý", "08:25", "09:10"],
  ],
  [
    ["Hóa học", "07:30", "08:15"],
    ["Toán", "08:25", "09:10"],
  ],
  [
    ["Ngữ văn", "07:30", "08:15"],
    ["Tin học", "09:20", "10:05"],
  ],
  [
    ["Sinh học", "07:30", "08:15"],
    ["Tiếng Anh", "08:25", "09:10"],
  ],
  [["Thể dục", "08:00", "08:45"]],
  [],
];

function createDefaultTimetable() {
  return Object.fromEntries(
    TIMETABLE_DAYS.map((day, index) => [
      day,
      sampleLessons[index].map(
        ([subject, startTime, endTime], lessonIndex) => ({
          id: `sample-${day}-${lessonIndex + 1}`,
          subject,
          startTime,
          endTime,
          note: "",
        }),
      ),
    ]),
  );
}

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
    checkedInAt: null,
    sleepMinutes: 0,
    sleepStartAt: null,
    sleepEndAt: null,
    workouts: [],
    waterCups: 0,
    waterRewarded: false,
    supplements: { noon: false, evening: false },
    bedtimeChecklist: { phone: false, bag: false, alarm: false },
    reflection: null,
    xpEarned: 0,
    coinsEarned: 0,
  };
}

export const DEFAULT_THEME = "light";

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
      sleepingSince: null,
    },
    stats: {
      INT: 0,
      STR: 0,
      DIS: 0,
    },
    settings: {
      theme: DEFAULT_THEME,
      resetHour: 4,
      soundEnabled: true,
      notificationsEnabled: false,
      reminderLeadMinutes: 15,
      minimumViableMode: false,
      waterGoal: 8,
      weeklyBudget: 500000,
      budgetPeriodDays: 7,
      budgetConfigured: false,
      lastExportedAt: null,
      vaultPinHash: null,
    },
    tags: DEFAULT_TAGS,
    habits: DEFAULT_HABITS,
    tasks: [],
    rewards: DEFAULT_REWARDS,
    redemptions: [],
    countdowns: [],
    quickNotes: [],
    schedulePlans: [],
    deadlines: [],
    transactions: [],
    debts: [],
    savingsGoals: [],
    recurringChores: [],
    birthdays: [],
    vaultNotes: [],
    examLogs: [],
    prepLists: [],
    timetable: createDefaultTimetable(),
    dailyLogs: {
      [todayKey]: createEmptyDailyLog(),
    },
  };
}
