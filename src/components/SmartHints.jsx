import { useEffect, useState } from "react";
import {
  Cake,
  Check,
  ChevronDown,
  CloudRain,
  Download,
  Flag,
  GraduationCap,
  Moon,
  Repeat,
  Sparkles,
} from "lucide-react";
import { formatDateKey } from "../utils/dateUtils.js";
import {
  daysUntilBirthday,
  getChoreStatus,
  isPlanCompletedOn,
} from "../utils/scheduleUtils.js";
import { BEDTIME_STEPS, TIMETABLE_DAYS } from "../utils/seedData.js";
import { isExtraLesson } from "../utils/timetable12A10.js";
import NeonCheckbox from "./NeonCheckbox.jsx";

const BACKUP_REMINDER_MS = 14 * 86400000;
const ENERGY_LEVELS = [1, 2, 3, 4, 5];

function lessonTime(now, time) {
  const [hour, minute] = time.split(":").map(Number);
  return new Date(now).setHours(hour, minute, 0, 0);
}

function overlapsRain(now, startTime, endTime, periods) {
  const startMs = lessonTime(now, startTime);
  const endMs = endTime ? lessonTime(now, endTime) : startMs + 3600000;
  return periods.some(
    ({ start, end }) =>
      Math.max(+now, start, startMs) < Math.min(end, endMs),
  );
}

export default function SmartHints({
  now,
  todayKey,
  periods,
  lessons = [],
  plans = [],
  timetable = {},
  birthdays = [],
  recurringChores = [],
  deadlines = [],
  onMarkChoreDone,
  checklist,
  onSetStep,
  lastExportedAt = null,
  hasPersonalData = false,
  onOpenSettings,
  reflection = null,
  onSaveReflection,
}) {
  const [energy, setEnergy] = useState(() => reflection?.energy ?? 4);
  const [highlight, setHighlight] = useState(() => reflection?.highlight ?? "");
  const [savingReflection, setSavingReflection] = useState(false);

  useEffect(() => {
    setEnergy(reflection?.energy ?? 4);
    setHighlight(reflection?.highlight ?? "");
  }, [reflection?.energy, reflection?.highlight, reflection?.savedAt]);

  const calendarTodayKey = formatDateKey(now);
  const activeTodayKey = todayKey || calendarTodayKey;

  const sortedSchoolLessons = lessons
    .filter((lesson) => !isExtraLesson(lesson) && lesson?.startTime)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const firstMorningLesson = sortedSchoolLessons.find(
    (lesson) => lesson.startTime < "12:30",
  );
  const firstAfternoonLesson = sortedSchoolLessons.find(
    (lesson) => lesson.startTime >= "12:30",
  );
  const goToClassLessons = [
    firstMorningLesson,
    firstAfternoonLesson,
    ...lessons.filter((lesson) => isExtraLesson(lesson) && lesson?.startTime),
  ].filter(Boolean);
  const upcomingClassReminders = goToClassLessons
    .map((lesson) => {
      const startMs = lessonTime(now, lesson.startTime);
      const diffMs = startMs - +now;
      if (!(diffMs > 0 && diffMs <= 30 * 60000)) return null;
      return {
        ...lesson,
        minutesLeft: Math.max(1, Math.round(diffMs / 60000)),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const rainyLesson = lessons
    .filter((lesson) =>
      overlapsRain(now, lesson.startTime, lesson.endTime, periods),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];

  const rainyPlans = plans
    .filter(
      (plan) =>
        !isPlanCompletedOn(plan, activeTodayKey) &&
        Boolean(plan.startTime) &&
        overlapsRain(now, plan.startTime, plan.endTime, periods),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const upcomingBirthdays = birthdays
    .map((entry) => ({
      ...entry,
      days: daysUntilBirthday(entry, calendarTodayKey),
    }))
    .filter((entry) => entry.days !== null && entry.days <= 3)
    .sort((a, b) => a.days - b.days);

  const dueChores = recurringChores
    .map((chore) => ({
      ...chore,
      status: getChoreStatus(chore, calendarTodayKey),
    }))
    .filter((chore) => chore.status.isDue)
    .sort((a, b) => a.status.daysRemaining - b.status.daysRemaining);

  const urgentDeadlines = deadlines
    .filter((item) => !item.completed && item.dueDate <= activeTodayKey)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const lastExportMs = lastExportedAt ? Date.parse(lastExportedAt) : NaN;
  const needsBackupReminder =
    hasPersonalData &&
    (!Number.isFinite(lastExportMs) || +now - lastExportMs >= BACKUP_REMINDER_MS);

  const bedtime = now.getHours() >= 22;
  const [bedtimeOpen, setBedtimeOpen] = useState(bedtime);
  const [prevBedtime, setPrevBedtime] = useState(bedtime);
  if (bedtime !== prevBedtime) {
    setPrevBedtime(bedtime);
    setBedtimeOpen(bedtime);
  }
  const tomorrowDayKey = TIMETABLE_DAYS[now.getDay() % 7];
  const tomorrowLessons = [...(timetable?.[tomorrowDayKey] || [])].sort(
    (a, b) => a.startTime.localeCompare(b.startTime),
  );

  const submitReflection = async (event) => {
    event.preventDefault();
    if (!onSaveReflection) return;
    setSavingReflection(true);
    try {
      await onSaveReflection({ energy, highlight });
    } finally {
      setSavingReflection(false);
    }
  };

  if (
    upcomingClassReminders.length === 0 &&
    !rainyLesson &&
    rainyPlans.length === 0 &&
    upcomingBirthdays.length === 0 &&
    dueChores.length === 0 &&
    urgentDeadlines.length === 0 &&
    !needsBackupReminder &&
    !bedtime
  ) {
    return null;
  }

  return (
    <aside
      aria-label="Nhắc việc"
      className="space-y-2 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 dark:border-[#27272A] dark:bg-[#18181B]"
    >
      {upcomingClassReminders.map((lesson) => (
        <p
          key={`class-${lesson.id}`}
          className="flex gap-2 text-xs leading-relaxed text-violet-700 dark:text-violet-200"
        >
          <GraduationCap size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            Sắp tới giờ đi học: <strong>{lesson.subject}</strong> lúc{" "}
            <span className="font-mono">
              {lesson.startTime}–{lesson.endTime}
            </span>{" "}
            (còn {lesson.minutesLeft} phút).
          </span>
        </p>
      ))}

      {rainyLesson && (
        <p className="flex gap-2 text-xs leading-relaxed text-sky-700 dark:text-sky-200">
          <CloudRain size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            Có thể mưa vào giờ học <strong>{rainyLesson.subject}</strong> lúc{" "}
            <span className="font-mono">{rainyLesson.startTime}</span>. Nhớ mang
            áo mưa nếu ra ngoài.
          </span>
        </p>
      )}

      {rainyPlans.map((plan) => (
        <p
          key={plan.id}
          className="flex gap-2 text-xs leading-relaxed text-sky-700 dark:text-sky-200"
        >
          <CloudRain size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            Có thể mưa vào kế hoạch <strong>{plan.title}</strong> lúc{" "}
            <span className="font-mono">{plan.startTime}</span>
            {plan.location ? ` tại ${plan.location}` : ""}. Nhớ chuẩn bị áo mưa
            nếu ra ngoài.
          </span>
        </p>
      ))}

      {upcomingBirthdays.map((entry) => (
        <p
          key={entry.id}
          className="flex items-center gap-2 text-xs leading-relaxed text-pink-700 dark:text-pink-200"
        >
          <Cake size={15} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">
            {entry.days === 0
              ? `Hôm nay là sinh nhật ${entry.name}!`
              : `Sắp tới sinh nhật ${entry.name} (còn ${entry.days} ngày)`}
          </span>
        </p>
      ))}

      {urgentDeadlines.map((item) => (
        <p
          key={item.id}
          className="flex items-center gap-2 text-xs leading-relaxed text-rose-700 dark:text-rose-200"
        >
          <Flag size={15} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">
            {item.dueDate < activeTodayKey
              ? `Deadline quá hạn: ${item.title}`
              : `Deadline hôm nay: ${item.title}`}
          </span>
        </p>
      ))}

      {dueChores.map((chore) => (
        <div
          key={chore.id}
          className="flex items-center justify-between gap-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
        >
          <p className="flex min-w-0 items-center gap-2">
            <Repeat size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">
              {chore.status.daysRemaining < 0
                ? `${chore.title} (quá hạn ${-chore.status.daysRemaining} ngày)`
                : `${chore.title} (đến hạn hôm nay)`}
            </span>
          </p>
          {onMarkChoreDone && (
            <button
              type="button"
              aria-label={`Đánh dấu xong ${chore.title}`}
              onClick={() => onMarkChoreDone(chore.id)}
              className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 text-[11px] font-bold text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
            >
              <Check size={12} aria-hidden="true" />
              Xong
            </button>
          )}
        </div>
      ))}

      {needsBackupReminder && (
        <div className="flex items-center justify-between gap-2 text-xs leading-relaxed text-indigo-700 dark:text-indigo-200">
          <p className="flex min-w-0 items-center gap-2">
            <Download size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">
              {lastExportedAt
                ? "Đã hơn 14 ngày chưa sao lưu JSON."
                : "Nên xuất file sao lưu JSON định kỳ."}
            </span>
          </p>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex min-h-8 shrink-0 items-center rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-200"
            >
              Sao lưu
            </button>
          )}
        </div>
      )}

      {bedtime && (
        <details
          className="group"
          open={bedtimeOpen}
          onToggle={(event) => setBedtimeOpen(event.currentTarget.open)}
        >
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-violet-700 dark:text-violet-200 [&::-webkit-details-marker]:hidden">
            <Moon size={16} className="shrink-0" aria-hidden="true" />
            <span>Chuẩn bị đi ngủ</span>
            <ChevronDown
              size={15}
              className="ml-auto shrink-0 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-1 space-y-2">
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              {tomorrowLessons.length
                ? `TKB ngày mai: ${tomorrowLessons
                    .map((lesson) => lesson.subject)
                    .join(", ")}`
                : "Ngày mai không có tiết học cố định."}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {Object.entries(BEDTIME_STEPS).map(([step, label]) => (
                <label
                  key={step}
                  className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs text-zinc-800 dark:text-zinc-200"
                >
                  <NeonCheckbox
                    checked={checklist[step]}
                    onChange={(checked) => onSetStep(step, checked)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            {onSaveReflection && (
              <form
                onSubmit={submitReflection}
                className="space-y-2 rounded-xl border border-violet-500/25 bg-zinc-50 p-2.5 dark:bg-zinc-900/60"
              >
                <p className="flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-200">
                  <Sparkles size={13} aria-hidden="true" />
                  Phản chiếu 15 giây
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
                    Năng lượng:
                  </span>
                  {ENERGY_LEVELS.map((level) => (
                    <button
                      key={level}
                      type="button"
                      aria-label={`Mức năng lượng ${level}`}
                      aria-pressed={energy === level}
                      onClick={() => setEnergy(level)}
                      className={`h-7 w-7 rounded-lg font-mono text-xs font-bold ${
                        energy === level
                          ? "bg-violet-600 text-white dark:bg-violet-500"
                          : "border border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    aria-label="Điểm sáng hôm nay"
                    placeholder="Điểm sáng hôm nay..."
                    value={highlight}
                    onChange={(event) => setHighlight(event.target.value)}
                    maxLength={140}
                    className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <button
                    type="submit"
                    disabled={savingReflection}
                    className="inline-flex min-h-8 shrink-0 items-center rounded-xl bg-violet-600 px-3 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-60 dark:bg-violet-500"
                  >
                    Lưu
                  </button>
                </div>
              </form>
            )}
          </div>
        </details>
      )}
    </aside>
  );
}
