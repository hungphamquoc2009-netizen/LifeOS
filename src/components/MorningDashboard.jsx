import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  CalendarRange,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
} from "lucide-react";
import { rainPeriods, useWeather } from "../hooks/useWeather.js";
import { formatDateKey } from "../utils/dateUtils.js";
import { TIMETABLE_DAYS } from "../utils/seedData.js";
import CountdownCard from "./CountdownCard.jsx";
import { QuickNotesCard, WellnessCard } from "./DailyTools.jsx";
import SmartHints from "./SmartHints.jsx";
import TimetableCard from "./TimetableCard.jsx";
import WeatherCard from "./WeatherCard.jsx";

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function greeting(hour) {
  if (hour < 11) return "Chào buổi sáng";
  if (hour < 14) return "Chào buổi trưa";
  if (hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

function sortPlansByTime(plans) {
  return [...plans].sort((a, b) => {
    if (a.startTime && b.startTime) {
      return a.startTime.localeCompare(b.startTime);
    }
    if (a.startTime) return -1;
    if (b.startTime) return 1;
    return a.title.localeCompare(b.title);
  });
}

function TodayPlansCard({ plans, onTogglePlan, onOpenSchedule }) {
  const doneCount = plans.filter((plan) => plan.completed).length;

  return (
    <section
      className="rounded-3xl border border-zinc-200 bg-white p-4 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
      aria-labelledby="today-plans-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="today-plans-heading"
          className="flex items-center gap-2 text-sm font-bold"
        >
          <CalendarRange
            className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300"
            aria-hidden="true"
          />{" "}
          Kế hoạch hôm nay
          {plans.length > 0 && (
            <span className="rounded-full bg-violet-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-violet-700 dark:text-violet-300">
              {doneCount}/{plans.length}
            </span>
          )}
        </h2>
        <button
          type="button"
          onClick={onOpenSchedule}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-violet-400/60"
        >
          Mở Kế hoạch
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {plans.length ? (
        <ul className="mt-3 space-y-2">
          {plans.map((plan) => {
            const timeText = plan.startTime
              ? plan.endTime
                ? `${plan.startTime} – ${plan.endTime}`
                : plan.startTime
              : "Cả ngày";
            return (
              <li
                key={plan.id}
                className="flex items-start gap-2.5 rounded-xl bg-zinc-100 px-3 py-2.5 dark:bg-zinc-800/60"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={plan.completed}
                  aria-label={`Đánh dấu ${plan.title}`}
                  onClick={() => onTogglePlan?.(plan.id)}
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    plan.completed
                      ? "border-emerald-500 bg-emerald-500 text-white dark:text-zinc-950"
                      : "border-zinc-400 bg-white text-transparent hover:border-violet-500 dark:border-zinc-600 dark:bg-zinc-950 dark:hover:border-violet-400"
                  }`}
                >
                  <Check className="h-3 w-3" strokeWidth={3} />
                </button>
                <div className="min-w-0 flex-1">
                  <p
                    className={`break-words text-sm font-semibold ${
                      plan.completed
                        ? "text-zinc-500 line-through dark:text-zinc-400"
                        : "text-zinc-900 dark:text-zinc-100"
                    }`}
                  >
                    {plan.title}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {timeText}
                    </span>
                    {plan.location && (
                      <span className="inline-flex items-center gap-1 break-words">
                        <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {plan.location}
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 rounded-xl bg-zinc-100 px-3 py-2.5 text-sm text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">
          Chưa có kế hoạch nào hôm nay.
        </p>
      )}
    </section>
  );
}

export default function MorningDashboard({
  name,
  todayKey,
  todayLog,
  dailyTools,
  onCheckIn,
  schedulePlans = [],
  onTogglePlan,
  onOpenSchedule,
  timetable,
  onSaveLesson,
  onDeleteLesson,
}) {
  const [now, setNow] = useState(() => new Date());
  const [checkingIn, setCheckingIn] = useState(false);
  const weather = useWeather(now);
  const periods = weather.hasTodayForecast
    ? rainPeriods(weather.data, now)
    : [];
  const { checkedInAt } = todayLog;
  useEffect(() => {
    let timeout;
    const tick = () => {
      clearTimeout(timeout);
      const current = new Date();
      setNow(current);
      timeout = setTimeout(tick, 60000 - (+current % 60000));
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const time = timeFormat.format(now);
  const activeTodayKey = todayKey || formatDateKey(now);
  const todayPlans = sortPlansByTime(
    schedulePlans.filter((plan) => plan.date === activeTodayKey),
  );
  const checkIn = async () => {
    setCheckingIn(true);
    try {
      await onCheckIn();
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <>
      <section
        className="overflow-hidden rounded-3xl border border-blue-200 bg-gradient-to-br from-[#e9f1ff] via-[#eff4ff] to-[#f2ecff] p-4 text-zinc-900 shadow-lg min-[400px]:p-5 dark:border-blue-400/25 dark:from-[#18243b] dark:via-[#171c2b] dark:to-[#1e192c] dark:text-[#FAFAFA]"
        aria-labelledby="greeting-name"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold text-blue-700 dark:text-blue-200">
              {greeting(now.getHours())},
            </p>
            <h1
              id="greeting-name"
              className="break-words text-2xl font-extrabold tracking-tight min-[400px]:text-3xl"
            >
              {name}
            </h1>
          </div>
          <time
            dateTime={time}
            className="shrink-0 rounded-xl border border-blue-300/60 bg-white/75 px-2.5 py-1.5 font-mono text-lg font-semibold text-blue-900 min-[400px]:text-2xl dark:border-blue-300/20 dark:bg-zinc-950/40 dark:text-blue-100"
          >
            {time}
          </time>
        </div>
        <p className="mt-2 text-sm text-zinc-700 first-letter:uppercase dark:text-zinc-300">
          {dateFormat.format(now)}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-blue-300/40 pt-3 dark:border-blue-200/15">
          {checkedInAt ? (
            <p
              role="status"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 text-sm font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-300"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Đã điểm danh lúc{" "}
                <time className="font-mono" dateTime={checkedInAt}>
                  {timeFormat.format(new Date(checkedInAt))}
                </time>
              </span>
            </p>
          ) : (
            <>
              <button
                type="button"
                onClick={checkIn}
                disabled={checkingIn}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-3.5 text-sm font-bold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 dark:bg-blue-300 dark:text-blue-950 dark:hover:bg-blue-200"
              >
                <CalendarCheck className="h-4 w-4" aria-hidden="true" /> Điểm
                danh hôm nay
              </button>
            </>
          )}
        </div>
      </section>
      <CountdownCard {...dailyTools.countdown} today={formatDateKey(now)} />
      <SmartHints
        now={now}
        periods={periods}
        lessons={timetable[TIMETABLE_DAYS[(now.getDay() + 6) % 7]]}
        plans={todayPlans}
        checklist={todayLog.bedtimeChecklist}
        onSetStep={dailyTools.onSetBedtimeStep}
      />
      <WellnessCard {...dailyTools.wellness} log={todayLog} />
      <QuickNotesCard {...dailyTools.notes} />
      <WeatherCard now={now} weather={weather} periods={periods} />
      <TodayPlansCard
        plans={todayPlans}
        onTogglePlan={onTogglePlan}
        onOpenSchedule={onOpenSchedule}
      />
      <TimetableCard
        now={now}
        time={time}
        timetable={timetable}
        onSave={onSaveLesson}
        onDelete={onDeleteLesson}
      />
    </>
  );
}
