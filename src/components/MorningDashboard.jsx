import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  CalendarPlus,
  CalendarRange,
  Clock,
  CloudRain,
  CloudSun,
  GraduationCap,
  MapPin,
  Moon,
  Plus,
  Sun,
  Timer,
  X,
  Zap,
} from "lucide-react";
import {
  formatRainPeriods,
  rainPeriods,
  useWeather,
} from "../hooks/useWeather.js";
import { formatDateKey } from "../utils/dateUtils.js";
import {
  getWeatherMiniSummary,
  isLessonImminentOrActive,
} from "../utils/homePriority.js";
import { getPlansForDate, isPlanCompletedOn } from "../utils/scheduleUtils.js";
import { TIMETABLE_DAYS } from "../utils/seedData.js";
import CheckInStreak from "./CheckInStreak.jsx";
import CountdownCard from "./CountdownCard.jsx";
import { QuickNotesCard } from "./DailyTools.jsx";
import HomeEnergySlider from "./HomeEnergySlider.jsx";
import {
  IeltsSkillChips,
  toggleSkillSelection,
} from "./IeltsTrackerPanel.jsx";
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

const PLAN_CATEGORIES = [
  { value: "study", label: "Học tập" },
  { value: "work", label: "Công việc" },
  { value: "personal", label: "Cá nhân" },
  { value: "health", label: "Sức khỏe" },
  { value: "other", label: "Khác" },
];

const REPEAT_LABELS = {
  daily: "Hằng ngày",
  weekly: "Hằng tuần",
  monthly: "Hằng tháng",
};

const QUICK_AMOUNT_DELTAS = [
  { value: 10000, label: "+10k" },
  { value: 20000, label: "+20k" },
  { value: 50000, label: "+50k" },
  { value: 100000, label: "+100k" },
];

const modalInputClass =
  "mt-1 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

function greeting(hour) {
  if (hour < 11) return "Chào buổi sáng";
  if (hour < 14) return "Chào buổi trưa";
  if (hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

function QuickModalFrame({ label, title, closeLabel, onClose, children }) {
  return (
    <Modal label={label} onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </Modal>
  );
}

function QuickTransactionModal({ onSave, onClose }) {
  const [type, setType] = useState("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("other");
  const [title, setTitle] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const addQuickAmount = (delta) => {
    const current = Number(amount);
    const base =
      Number.isFinite(current) && current > 0 ? Math.trunc(current) : 0;
    setError("");
    setAmount(String(base + delta));
  };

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

  return (
    <QuickModalFrame
      label="Ghi nhanh thu chi"
      title="Ghi nhanh thu / chi"
      closeLabel="Đóng ghi thu chi"
      onClose={onClose}
    >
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

          <label className="block text-sm text-zinc-700 dark:text-zinc-300">
            Số tiền (VNĐ)
            <input
              className={`${modalInputClass} font-mono`}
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

          <div
            role="group"
            aria-label="Cộng nhanh số tiền"
            className="grid grid-cols-4 gap-1.5"
          >
            {QUICK_AMOUNT_DELTAS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => addQuickAmount(value)}
                className="min-h-9 rounded-xl border border-zinc-300 bg-zinc-50 font-mono text-xs font-semibold text-zinc-700 transition-colors hover:border-violet-500/60 active:scale-95 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-violet-400/60"
              >
                {label}
              </button>
            ))}
          </div>

          <label className="block text-sm text-zinc-700 dark:text-zinc-300">
            Danh mục
            <select
              className={modalInputClass}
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

          <label className="block text-sm text-zinc-700 dark:text-zinc-300">
            Nội dung
            <input
              className={modalInputClass}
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
            <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
    </QuickModalFrame>
  );
}

function QuickPlanModal({ defaultDate, onSave, onClose }) {
  const [title, setTitle] = useState("");
  const [startTime, setStartTime] = useState("");
  const [category, setCategory] = useState("personal");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (!title.trim()) {
      setError("Nhập tiêu đề kế hoạch.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave?.(null, {
      title: title.trim(),
      date: defaultDate,
      startTime,
      category,
    });
    setPending(false);
    if (ok) onClose();
  };

  return (
    <QuickModalFrame
      label="Thêm kế hoạch nhanh"
      title="Thêm kế hoạch hôm nay"
      closeLabel="Đóng thêm kế hoạch"
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-3">
        <fieldset className="space-y-3" disabled={pending}>
          <label className="block text-sm text-zinc-700 dark:text-zinc-300">
            Tiêu đề
            <input
              className={modalInputClass}
              name="title"
              placeholder="Ví dụ: Ôn bài, Họp nhóm, Khám sức khỏe..."
              value={title}
              onChange={(event) => {
                setError("");
                setTitle(event.target.value);
              }}
              required
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
              Giờ bắt đầu (tùy chọn)
              <input
                className={`${modalInputClass} font-mono`}
                type="time"
                name="startTime"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
            </label>

            <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
              Phân loại
              <select
                className={modalInputClass}
                name="category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {PLAN_CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
              Lưu kế hoạch
            </button>
          </div>
        </fieldset>
      </form>
    </QuickModalFrame>
  );
}

function TodayPlansCard({
  plans,
  todayKey,
  onTogglePlan,
  onQuickAddPlan,
  onOpenSchedule,
}) {
  const doneCount = plans.filter((plan) =>
    isPlanCompletedOn(plan, todayKey),
  ).length;

  return (
    <section
      className="rounded-3xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-sm dark:border-white/10 dark:bg-[#141418] dark:text-zinc-100"
      aria-labelledby="today-plans-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="today-plans-heading"
          className="flex min-w-0 items-center gap-2 text-sm font-bold"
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
        <div className="flex shrink-0 items-center gap-1.5">
          {onQuickAddPlan && (
            <button
              type="button"
              onClick={onQuickAddPlan}
              aria-label="Thêm kế hoạch hôm nay"
              title="Thêm kế hoạch hôm nay"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-300 text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-violet-400/60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSchedule}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-violet-400/60"
          >
            Mở Kế hoạch
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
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
                    {plan.carriedDays > 0 && (
                      <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                        Trễ +{plan.carriedDays} ngày
                      </span>
                    )}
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

function HomeIeltsQuickPanel({
  dateKey,
  ieltsLog,
  onSave,
  onDelete,
  onOpenIelts,
  onDone,
}) {
  const [skills, setSkills] = useState(() => ieltsLog?.skills ?? []);
  const [note, setNote] = useState(() => ieltsLog?.note ?? "");
  const [pending, setPending] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      const ok = await onSave?.(dateKey, { skills, note });
      if (ok !== false) onDone?.();
    } finally {
      setPending(false);
    }
  };

  const remove = async () => {
    if (pending) return;
    setPending(true);
    try {
      const ok = await onDelete?.(dateKey);
      if (ok !== false) onDone?.();
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      id="home-ielts-panel"
      className="mt-2.5 space-y-2.5 rounded-2xl border border-blue-300/60 bg-white/85 p-3 text-zinc-900 dark:border-blue-300/20 dark:bg-zinc-950/60 dark:text-zinc-100"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold">Học IELTS hôm nay</p>
        {onOpenIelts && (
          <button
            type="button"
            onClick={onOpenIelts}
            className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300"
          >
            Lịch IELTS
          </button>
        )}
      </div>

      <form onSubmit={submit} className="space-y-2">
        <IeltsSkillChips
          selectedSkills={skills}
          onToggle={(id) =>
            setSkills((prev) => toggleSkillSelection(prev, id))
          }
          disabled={pending}
          variant="home"
        />

        <input
          type="text"
          aria-label="Ghi chú IELTS hôm nay"
          placeholder="Ghi chú ngắn (tùy chọn)..."
          maxLength={240}
          disabled={pending}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full min-w-0 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-8 flex-1 items-center justify-center rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60 dark:bg-blue-500"
          >
            Lưu
          </button>
          {ieltsLog && onDelete && (
            <button
              type="button"
              disabled={pending}
              onClick={remove}
              className="inline-flex min-h-8 items-center rounded-xl border border-rose-500/40 px-3 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 disabled:opacity-60 dark:text-rose-300"
            >
              Bỏ tick
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

export default function MorningDashboard({
  name,
  sleepingSince = null,
  todayKey,
  todayLog,
  dailyLogs,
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
  onOpenIelts,
  onSaveIeltsLog,
  onDeleteIeltsLog,
  schedulePlans = [],
  deadlines = [],
  recurringChores = [],
  birthdays = [],
  onMarkChoreDone,
  onTogglePlan,
  onSavePlan,
  onOpenSchedule,
  onOpenTimetable,
  timetable,
}) {
  const [now, setNow] = useState(() => new Date());
  const [checkingIn, setCheckingIn] = useState(false);
  const [activePanel, setActivePanel] = useState(null);
  const energyOpen = activePanel === "energy";
  const ieltsOpen = activePanel === "ielts";
  const toggleQuickPanel = (panel) =>
    setActivePanel((current) => (current === panel ? null : panel));
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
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
  const todayLessons = timetable?.[TIMETABLE_DAYS[(now.getDay() + 6) % 7]] || [];
  const rainWindows = formatRainPeriods(periods, weather.timeZone);
  const cachedTemp = weather.data?.current?.temperature_2m;
  const weatherSummary = weather.hasTodayForecast
    ? getWeatherMiniSummary(weather.data, rainWindows)
    : Number.isFinite(cachedTemp)
      ? `${Math.round(cachedTemp)}°C · Dữ liệu lưu cũ`
      : null;
  const prioritizeTimetable = isLessonImminentOrActive(todayLessons, now, 30);

  const checkIn = async () => {
    setCheckingIn(true);
    try {
      return await onCheckIn();
    } finally {
      setCheckingIn(false);
    }
  };

  const todayPlansCard = (
    <TodayPlansCard
      key="today-plans"
      plans={todayPlans}
      todayKey={activeTodayKey}
      onTogglePlan={onTogglePlan}
      onQuickAddPlan={onSavePlan ? () => setIsPlanModalOpen(true) : undefined}
      onOpenSchedule={onOpenSchedule}
    />
  );

  const timetableCard = (
    <TimetableCard
      key="timetable"
      now={now}
      time={time}
      timetable={timetable}
      onOpenFullTimetable={onOpenTimetable}
    />
  );

  const quickActionClass =
    "flex min-h-12 min-[420px]:min-h-11 flex-col items-center justify-center gap-1 rounded-2xl border px-1.5 py-1.5 text-[11px] font-bold leading-tight shadow-sm transition-all active:scale-[0.98] min-[420px]:flex-row min-[420px]:gap-1.5 min-[420px]:text-xs";
  const quickActionSurfaceClass =
    "border-zinc-200 bg-white text-zinc-800 dark:border-white/10 dark:bg-[#141418] dark:text-zinc-100";
  const savedEnergy = todayLog?.reflection?.energy;
  const todayIelts = todayLog?.ielts ?? null;
  const ieltsSkillCount = todayIelts?.skills?.length ?? 0;
  const ieltsPillLabel = todayIelts
    ? ieltsSkillCount > 0
      ? `IELTS ✓ (${ieltsSkillCount})`
      : "IELTS ✓"
    : "Tick IELTS";
  const ieltsPanelKey = `${activeTodayKey}|${
    todayIelts
      ? `${todayIelts.source}|${todayIelts.skills.join(",")}|${todayIelts.note}`
      : "none"
  }`;

  return (
    <>
      <section
        className="overflow-hidden rounded-3xl border border-indigo-200/80 bg-gradient-to-br from-[#eef0ff] via-[#f4f3ff] to-[#ebf7ff] px-4 py-3 text-zinc-900 shadow-sm min-[400px]:py-3.5 dark:border-violet-400/20 dark:from-[#1b1a2e] dark:via-[#161826] dark:to-[#131e2b] dark:text-[#FAFAFA]"
        aria-labelledby="greeting-name"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-blue-700 min-[400px]:text-sm dark:text-blue-200">
              {greeting(now.getHours())},
            </p>
            <h1
              id="greeting-name"
              className="break-words text-xl font-extrabold tracking-tight min-[400px]:text-2xl"
            >
              {name}
            </h1>
          </div>
          <time
            dateTime={time}
            className="shrink-0 rounded-xl border border-blue-300/60 bg-white/75 px-2.5 py-1 font-mono text-base font-semibold text-blue-900 min-[400px]:text-xl dark:border-blue-300/20 dark:bg-zinc-950/40 dark:text-blue-100"
          >
            {time}
          </time>
        </div>
        <p className="mt-1 text-xs text-zinc-700 first-letter:uppercase min-[400px]:text-sm dark:text-zinc-300">
          {dateFormat.format(now)}
        </p>
        {(weatherSummary || onSaveReflection || onSaveIeltsLog) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {weatherSummary && (
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById("weather-card")
                    ?.scrollIntoView?.({ behavior: "smooth" })
                }
                className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-blue-300/60 bg-white/80 px-2.5 py-1 text-xs font-semibold text-blue-900 transition-colors hover:bg-white dark:border-blue-300/20 dark:bg-zinc-950/45 dark:text-blue-100 dark:hover:bg-zinc-950/70"
              >
                {periods.length > 0 ? (
                  <CloudRain
                    className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-300"
                    aria-hidden="true"
                  />
                ) : (
                  <CloudSun
                    className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-300"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{weatherSummary}</span>
                <ArrowDown className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                <span className="sr-only"> — xem chi tiết thời tiết</span>
              </button>
            )}
            {onSaveReflection && (
              <button
                type="button"
                aria-expanded={energyOpen}
                aria-controls="home-energy-panel"
                onClick={() => toggleQuickPanel("energy")}
                className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-blue-300/60 bg-white/80 px-2.5 py-1 text-xs font-semibold text-blue-900 transition-colors hover:bg-white dark:border-blue-300/20 dark:bg-zinc-950/45 dark:text-blue-100 dark:hover:bg-zinc-950/70"
              >
                <Zap
                  className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-300"
                  aria-hidden="true"
                />
                <span>
                  {Number.isFinite(savedEnergy)
                    ? `Năng lượng: ${savedEnergy}/5`
                    : "Ghi năng lượng"}
                </span>
              </button>
            )}
            {onSaveIeltsLog && (
              <button
                type="button"
                aria-expanded={ieltsOpen}
                aria-controls="home-ielts-panel"
                onClick={() => toggleQuickPanel("ielts")}
                className={`inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  todayIelts
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25 dark:border-emerald-400/40 dark:bg-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-500/30"
                    : "border-blue-300/60 bg-white/80 text-blue-900 hover:bg-white dark:border-blue-300/20 dark:bg-zinc-950/45 dark:text-blue-100 dark:hover:bg-zinc-950/70"
                }`}
              >
                <GraduationCap
                  className={`h-3.5 w-3.5 shrink-0 ${
                    todayIelts
                      ? "text-emerald-600 dark:text-emerald-300"
                      : "text-sky-600 dark:text-sky-300"
                  }`}
                  aria-hidden="true"
                />
                <span>{ieltsPillLabel}</span>
              </button>
            )}
          </div>
        )}
        {energyOpen && onSaveReflection && (
          <div id="home-energy-panel">
            <HomeEnergySlider
              key={activeTodayKey}
              reflection={todayLog.reflection}
              onSave={onSaveReflection}
            />
          </div>
        )}
        {ieltsOpen && onSaveIeltsLog && (
          <HomeIeltsQuickPanel
            key={ieltsPanelKey}
            dateKey={activeTodayKey}
            ieltsLog={todayIelts}
            onSave={onSaveIeltsLog}
            onDelete={onDeleteIeltsLog}
            onOpenIelts={onOpenIelts}
            onDone={() => setActivePanel((current) => (current === "ielts" ? null : current))}
          />
        )}
      </section>

      <section
        aria-label="Thao tác nhanh"
        className="grid grid-cols-2 min-[360px]:grid-cols-4 gap-2"
      >
        <button
          type="button"
          onClick={() => (sleepingSince ? onEndSleep?.() : onStartSleep?.())}
          className={`${quickActionClass} ${
            sleepingSince
              ? "border-amber-500/50 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:border-amber-400/40 dark:text-amber-200"
              : `${quickActionSurfaceClass} hover:border-indigo-400`
          }`}
        >
          {sleepingSince ? (
            <>
              <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Thức dậy</span>
            </>
          ) : (
            <>
              <Moon
                className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-300"
                aria-hidden="true"
              />
              <span>Đi ngủ</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsTxModalOpen(true)}
          className={`${quickActionClass} ${quickActionSurfaceClass} hover:border-emerald-400`}
        >
          <Plus
            className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300"
            aria-hidden="true"
          />
          <span>
            <span className="sr-only">Thêm </span>Chi tiêu
          </span>
        </button>

        <button
          type="button"
          onClick={() => setIsPlanModalOpen(true)}
          className={`${quickActionClass} ${quickActionSurfaceClass} hover:border-sky-400`}
        >
          <CalendarPlus
            className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300"
            aria-hidden="true"
          />
          <span>
            <span className="sr-only">Thêm </span>Kế hoạch
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenTrain?.()}
          className={`${quickActionClass} ${quickActionSurfaceClass} hover:border-violet-400`}
        >
          <Timer
            className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300"
            aria-hidden="true"
          />
          <span>Tập trung</span>
        </button>
      </section>

      {prioritizeTimetable
        ? [timetableCard, todayPlansCard]
        : [todayPlansCard, timetableCard]}

      <SmartHints
        now={now}
        todayKey={activeTodayKey}
        periods={periods}
        lessons={todayLessons}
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

      <CheckInStreak
        todayKey={activeTodayKey}
        dailyLogs={dailyLogs}
        checkedInAt={checkedInAt}
        checkingIn={checkingIn}
        onCheckIn={checkIn}
      />

      <QuickNotesCard {...dailyTools.notes} />

      <CountdownCard {...dailyTools.countdown} today={formatDateKey(now)} />
      <WeatherCard now={now} weather={weather} periods={periods} />

      {isTxModalOpen && (
        <QuickTransactionModal
          onSave={onAddTransaction}
          onClose={() => setIsTxModalOpen(false)}
        />
      )}
      {isPlanModalOpen && (
        <QuickPlanModal
          defaultDate={activeTodayKey}
          onSave={onSavePlan}
          onClose={() => setIsPlanModalOpen(false)}
        />
      )}
    </>
  );
}
