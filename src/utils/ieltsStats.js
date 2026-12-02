import { diffDaysBetweenKeys, parseDateKey } from "./dateUtils.js";
import { isDateKey } from "./scheduleUtils.js";

export const IELTS_SKILLS = [
  { id: "listening", label: "Listening", short: "L", color: "#3B82F6" },
  { id: "reading", label: "Reading", short: "R", color: "#10B981" },
  { id: "writing", label: "Writing", short: "W", color: "#F59E0B" },
  { id: "speaking", label: "Speaking", short: "S", color: "#EC4899" },
  { id: "vocab", label: "Từ vựng", short: "V", color: "#8B5CF6" },
];

export const IELTS_SKILL_IDS = IELTS_SKILLS.map((skill) => skill.id);

const SKILL_KEYWORD_PATTERNS = [
  ["listening", "listening|nghe"],
  ["reading", "reading|doc|đọc"],
  ["writing", String.raw`writing|task\s+[12]|viet|viết`],
  ["speaking", "speaking|noi|nói"],
  ["vocab", "vocab|tu vung|từ vựng"],
];

export function inferIeltsSkillFromText(text) {
  const words = String(text ?? "").toLowerCase().normalize("NFC");
  for (const [id, keywords] of SKILL_KEYWORD_PATTERNS) {
    if (
      new RegExp(
        String.raw`(?<![\p{L}\p{N}])(?:${keywords})(?![\p{L}\p{N}])`,
        "u",
      ).test(words)
    ) {
      return id;
    }
  }
  return null;
}

export function computeIeltsStats(dailyLogs = {}, todayKey, weeklyGoal = 5) {
  const studiedDays = Object.keys(dailyLogs)
    .filter((day) => day <= todayKey && isDateKey(day) && dailyLogs[day]?.ielts)
    .sort();
  const weekday = isDateKey(todayKey) ? (parseDateKey(todayKey).getDay() + 6) % 7 : 0;
  const skillCounts30d = Object.fromEntries(IELTS_SKILL_IDS.map((id) => [id, 0]));
  const lastPracticeAge = new Map();
  let previousAge = Infinity;
  let streak = 0;
  let longestStreak = 0;
  let thisWeekCount = 0;
  let last7DaysCount = 0;
  let last30DaysCount = 0;
  for (const day of studiedDays) {
    const age = diffDaysBetweenKeys(day, todayKey);
    streak = previousAge === age + 1 ? streak + 1 : 1;
    longestStreak = Math.max(longestStreak, streak);
    previousAge = age;
    if (age <= weekday) thisWeekCount++;
    if (age < 7) last7DaysCount++;
    if (age < 30) last30DaysCount++;
    const skills = dailyLogs[day].ielts.skills ?? [];
    for (const id of IELTS_SKILL_IDS) {
      if (!skills.includes(id)) continue;
      lastPracticeAge.set(id, age);
      if (age < 30) skillCounts30d[id]++;
    }
  }
  const neglectedSkills = studiedDays.length < 3 ? [] : IELTS_SKILLS
    .map(({ id, label }) => ({ id, label, daysSince: lastPracticeAge.get(id) ?? null }))
    .filter(({ daysSince }) => daysSince === null || daysSince >= 4)
    .sort((a, b) => (b.daysSince ?? Infinity) - (a.daysSince ?? Infinity));
  return {
    studiedToday: previousAge === 0,
    currentStreak: previousAge <= 1 ? streak : 0,
    longestStreak,
    totalDays: studiedDays.length,
    thisWeekCount,
    weeklyGoal: Number.isFinite(weeklyGoal) ? Math.min(7, Math.max(1, Math.round(weeklyGoal))) : 5,
    last7DaysCount,
    last30DaysCount,
    skillCounts30d,
    neglectedSkills,
  };
}

export function getIeltsMonthGrid(dailyLogs = {}, monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells = Array((firstWeekday + 6) % 7).fill(null);
  let studiedCount = 0;
  for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber++) {
    const dateKey = monthKey + "-" + String(dayNumber).padStart(2, "0");
    const ielts = dailyLogs[dateKey]?.ielts ?? null;
    cells.push({ dateKey, dayNumber, ielts });
    if (ielts) studiedCount++;
  }
  while (cells.length % 7) cells.push(null);
  return { year, month, studiedCount, cells };
}
