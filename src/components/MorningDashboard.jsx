import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  CalendarRange,
  CheckCircle2,
  Clock,
  MapPin,
  Moon,
  Plus,
  Sun,
  Timer,
  X,
} from "lucide-react";
import { rainPeriods, useWeather } from "../hooks/useWeather.js";
import { formatDateKey } from "../utils/dateUtils.js";
import { getPlansForDate, isPlanCompletedOn } from "../utils/scheduleUtils.js";
import { TIMETABLE_DAYS } from "../utils/seedData.js";
import CountdownCard from "./CountdownCard.jsx";
import { QuickNotesCard, WellnessCard } from "./DailyTools.jsx";
import Modal from "./Modal.jsx";
import NeonCheckbox from "./NeonCheckbox.jsx";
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

const TRANSACTION_CATEGORIES = [
  { value: "transport", label: "Đi lại" },
  { value: "study", label: "Học tập" },
  { value: "entertainment", label: "Giải trí" },
  { value: "shopping", label: "Mua sắm" },
  { value: "bills", label: "Hóa đơn" },
  { value: "other", label: "Khác" },
];

const REPEAT_LABELS = {
  weekly: "Hằng tuần",
  monthly: "Hằng tháng",
};

function greeting(hour) {
  if (hour < 11) return "Chào buổi sáng";
  if (hour < 14) return "Chào buổi trưa";
  if (hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

function QuickTransactionModal({ onSave, onClose }) {
  const [type, setType] = useState("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("other");
  const [title, setTitle] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const numeric = Number(amount);
    if (!Number.isSafeInteger(numeric) || numeric <= 0 || !title.trim()) {
      setError("Nhập nội dung và số tiền nguyên dương.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave({
      type,
      amount: numeric,
      category,
      title: title.trim(),
    });
    setPending(false);
    if (ok) onClose();
  };

  const inputClass =
    "mt-1 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

  return (
    <Modal label="Ghi nhanh thu chi" onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Ghi nhanh thu / chi</h2>
          <button
            type="button"
            aria-label="Đóng ghi thu chi"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-950">
              <button
                type="button"
                aria-pressed={type === "expense"}
                onClick={() => setType("expense")}
                className={`min-h-9 rounded-lg text-xs font-bold ${
                  type === "expense"
                    ? "bg-white text-rose-600 shadow-sm dark:bg-zinc-800 dark:text-rose-300"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                Chi tiêu
              </button>
              <button
                type="button"
                aria-pressed={type === "income"}
                onClick={() => setType("income")}
                className={`min-h-9 rounded-lg text-xs font-bold ${
                  type === "income"
                    ? "bg-white text-emerald-600 shadow-sm dark:bg-zinc-800 dark:text-emerald-300"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                Thu nhập
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Số tiền (VNĐ)
                <input
                  className={`${inputClass} font-mono`}
                  type="number"
                  min="1"
                  step="1"
                  name="amount"
                  placeholder="35000"
                  value={amount}
                  onChange={(e) => {
                    setError("");
                    setAmount(e.target.value);
                  }}
                  required
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Danh mục
                <select
                  className={inputClass}
                  name="category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {TRANSACTION_CATEGORIES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Nội dung
              <input
                className={inputClass}
                name="title"
                placeholder="Gửi xe, tài liệu, đi chơi..."
                value={title}
                onChange={(e) => {
                  setError("");
                  setTitle(e.target.value);
                }}
                required
              />
            </label>

            {error && (
              <p
                role="alert"
                className="text-sm text-rose-600 dark:text-rose-300"
              >
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-10 items-center rounded-xl border border-zinc-300 px-3.5 text-sm font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="inline-flex min-h-10 items-center rounded-xl bg-violet-600 px-4 text-sm font-bold text-white hover:bg-violet-500 disabled:opacity-60 dark:bg-violet-500"
              >
                Lưu khoản
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function TodayPlansCard({ plans, todayKey, onTogglePlan, onOpenSchedule }) {
  const doneCount = plans.filter((plan) =>
    isPlanCompletedOn(plan, todayKey),
  ).length;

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
            const completed = isPlanCompletedOn(plan, todayKey);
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
                <NeonCheckbox
                  variant="button"
                  checked={completed}
                  onChange={() => onTogglePlan?.(plan.id, todayKey)}
                  label={`Đánh dấu ${plan.title}`}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p
                      className={`break-words text-sm font-semibold ${
                        completed
                          ? "text-zinc-500 line-through dark:text-zinc-400"
                          : "text-zinc-900 dark:text-zinc-100"
                      }`}
                    >
                      {plan.title}
                    </p>
                    {REPEAT_LABELS[plan.repeat] && (
                      <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                        {REPEAT_LABELS[plan.repeat]}
                      </span>
                    )}
                  </div>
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
  sleepingSince = null,
  todayKey,
  todayLog,
  lastExportedAt = null,
  hasPersonalData = false,
  onOpenSettings,
  onSaveReflection,
  dailyTools,
  onCheckIn,
  onStartSleep,
  onEndSleep,
  onAddTransaction,
  onOpenTrain,
  schedulePlans = [],
  deadlines = [],
  recurringChores = [],
  birthdays = [],
  onMarkChoreDone,
  onTogglePlan,
  onOpenSchedule,
  timetable,
  onSaveLesson,
  onDeleteLesson,
}) {
  const [now, setNow] = useState(() => new Date());
  const [checkingIn, setCheckingIn] = useState(false);
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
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
  const todayPlans = getPlansForDate(schedulePlans, activeTodayKey);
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
            <button
              type="button"
              onClick={checkIn}
              disabled={checkingIn}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-3.5 text-sm font-bold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 dark:bg-blue-300 dark:text-blue-950 dark:hover:bg-blue-200"
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" /> Điểm danh
              hôm nay
            </button>
          )}
        </div>
      </section>

      <section
        aria-label="Thao tác nhanh"
        className="grid grid-cols-3 gap-2"
      >
        <button
          type="button"
          onClick={() => (sleepingSince ? onEndSleep?.() : onStartSleep?.())}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border px-2 text-xs font-bold transition-colors ${
            sleepingSince
              ? "border-amber-500/50 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:border-amber-400/40 dark:text-amber-200"
              : "border-zinc-200 bg-white text-zinc-800 hover:border-indigo-400 dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-100"
          }`}
        >
          {sleepingSince ? (
            <>
              <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Thức dậy</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-300" aria-hidden="true" />
              <span>Đi ngủ</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsTxModalOpen(true)}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-zinc-200 bg-white px-2 text-xs font-bold text-zinc-800 transition-colors hover:border-emerald-400 dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-100"
        >
          <Plus className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
          <span>Chi tiêu</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenTrain?.()}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-zinc-200 bg-white px-2 text-xs font-bold text-zinc-800 transition-colors hover:border-violet-400 dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-100"
        >
          <Timer className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
          <span>Tập trung</span>
        </button>
      </section>

      <CountdownCard {...dailyTools.countdown} today={formatDateKey(now)} />
      <SmartHints
        now={now}
        todayKey={activeTodayKey}
        periods={periods}
        lessons={timetable[TIMETABLE_DAYS[(now.getDay() + 6) % 7]]}
        plans={todayPlans}
        timetable={timetable}
        birthdays={birthdays}
        recurringChores={recurringChores}
        deadlines={deadlines}
        onMarkChoreDone={onMarkChoreDone}
        checklist={todayLog.bedtimeChecklist}
        onSetStep={dailyTools.onSetBedtimeStep}
        lastExportedAt={lastExportedAt}
        hasPersonalData={hasPersonalData}
        onOpenSettings={onOpenSettings}
        reflection={todayLog.reflection}
        onSaveReflection={onSaveReflection}
      />
      <WellnessCard {...dailyTools.wellness} log={todayLog} />
      <QuickNotesCard {...dailyTools.notes} />
      <WeatherCard now={now} weather={weather} periods={periods} />
      <TodayPlansCard
        plans={todayPlans}
        todayKey={activeTodayKey}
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

      {isTxModalOpen && (
        <QuickTransactionModal
          onSave={onAddTransaction}
          onClose={() => setIsTxModalOpen(false)}
        />
      )}
    </>
  );
}
