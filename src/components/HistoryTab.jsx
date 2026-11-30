import { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpDown,
  BarChart3,
  BookOpenCheck,
  Calendar,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  Download,
  History,
  Lock,
  Search,
  ShieldAlert,
  Sparkles,
  Timer,
  Wallet,
  X,
} from "lucide-react";
import {
  HISTORY_CATEGORIES,
  buildDailySnapshots,
  buildHistoryTimeline,
  computeFilteredMetrics,
  computeHistorySummary,
  downloadHistoryCsv,
  filterHistoryTimeline,
  formatHistoryDayHeading,
  formatHistoryDuration,
  formatMoney,
  groupHistoryByDate,
} from "../utils/historyTimeline.js";
import { BEDTIME_STEPS } from "../utils/seedData.js";
import { HistoryEntryCard, HistoryEntryDetail } from "./HistoryEntry.jsx";
import ScheduleFeatureTabs from "./ScheduleFeatureTabs.jsx";

const PAGE_SIZE = 25;
const BEDTIME_STEPS_COUNT = Object.keys(BEDTIME_STEPS).length;

const RANGE_OPTIONS = [
  { key: "all", label: "Tất cả" },
  { key: 7, label: "7 ngày" },
  { key: 30, label: "30 ngày" },
];

function normalizeAbortReasonItem(item) {
  if (typeof item === "string") return { reason: item, count: null };
  if (Array.isArray(item)) {
    return { reason: String(item[0] ?? ""), count: Number(item[1]) || 0 };
  }
  if (item && typeof item === "object") {
    return {
      reason: item.reason ?? item.label ?? item.name ?? "",
      count: item.count ?? item.total ?? null,
    };
  }
  return { reason: "", count: null };
}

function BreakdownRow({ label, color = "#8b5cf6", valueText, pct }) {
  return (
    <li className="space-y-1 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 font-semibold u213-ink">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          <span className="truncate">{label}</span>
        </span>
        <span className="shrink-0 font-mono text-[11px] u213-muted">
          {valueText} ({pct}%)
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
        <div
          className="h-full rounded-full"
          style={{
            width: `${Math.min(100, pct)}%`,
            backgroundColor: color,
          }}
        />
      </div>
    </li>
  );
}

/**
 * Full LifeOS History ("Lịch sử") tab displaying a detailed searchable timeline,
 * per-day activity snapshots, and cross-domain lifetime summaries.
 */
export default function HistoryTab({
  state,
  todayKey,
  vaultLocked = false,
  onNavigate,
}) {
  const [category, setCategory] = useState("all");
  const [rangeDays, setRangeDays] = useState("all");
  const [specificDate, setSpecificDate] = useState("");
  const [query, setQuery] = useState("");
  const [sortOrder, setSortOrder] = useState("desc");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [dailyFilterDate, setDailyFilterDate] = useState("");
  const [expandedDay, setExpandedDay] = useState("");
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [subTabRequest, setSubTabRequest] = useState({
    key: "timeline",
    count: 0,
  });

  const activeCategory =
    vaultLocked && (category === "finance" || category === "notes")
      ? "all"
      : category;

  const visibleCategories = useMemo(
    () =>
      vaultLocked
        ? HISTORY_CATEGORIES.filter(
            (cat) => cat.key !== "finance" && cat.key !== "notes",
          )
        : HISTORY_CATEGORIES,
    [vaultLocked],
  );

  const allEntries = useMemo(
    () => buildHistoryTimeline(state, { hideVault: vaultLocked }),
    [state, vaultLocked],
  );
  const summary = useMemo(
    () => computeHistorySummary(allEntries, state, { hideVault: vaultLocked }),
    [allEntries, state, vaultLocked],
  );
  const dailySnapshots = useMemo(
    () =>
      buildDailySnapshots(state, allEntries, {
        hideVault: vaultLocked,
        todayKey,
      }),
    [state, allEntries, vaultLocked, todayKey],
  );

  const baseFilteredEntries = useMemo(
    () =>
      filterHistoryTimeline(allEntries, {
        category: "all",
        query,
        rangeDays,
        todayKey,
        specificDate,
        sortOrder,
      }),
    [allEntries, query, rangeDays, todayKey, specificDate, sortOrder],
  );
  const categoryCounts = useMemo(() => {
    const counts = {};
    for (const entry of baseFilteredEntries) {
      counts[entry.category] = (counts[entry.category] || 0) + 1;
    }
    return counts;
  }, [baseFilteredEntries]);
  const filteredEntries = useMemo(
    () =>
      activeCategory === "all"
        ? baseFilteredEntries
        : baseFilteredEntries.filter((entry) => entry.category === activeCategory),
    [baseFilteredEntries, activeCategory],
  );
  const filteredMetrics = useMemo(
    () => computeFilteredMetrics(filteredEntries),
    [filteredEntries],
  );
  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleLimit),
    [filteredEntries, visibleLimit],
  );
  const groupedDays = useMemo(
    () => groupHistoryByDate(visibleEntries),
    [visibleEntries],
  );
  const remainingCount = Math.max(
    0,
    filteredEntries.length - visibleEntries.length,
  );

  const visibleDailySnapshots = useMemo(
    () =>
      dailyFilterDate
        ? dailySnapshots.filter((snap) => snap.dateKey === dailyFilterDate)
        : dailySnapshots,
    [dailySnapshots, dailyFilterDate],
  );

  const hasActiveFilter =
    activeCategory !== "all" ||
    rangeDays !== "all" ||
    Boolean(specificDate) ||
    Boolean(query.trim());

  const resetFilters = () => {
    setCategory("all");
    setRangeDays("all");
    setSpecificDate("");
    setQuery("");
    setSortOrder("desc");
    setVisibleLimit(PAGE_SIZE);
  };

  const jumpToTimelineWith = ({ nextCategory = "all", nextDate = "" } = {}) => {
    setCategory(nextCategory);
    setSpecificDate(nextDate);
    setRangeDays("all");
    setQuery("");
    setVisibleLimit(PAGE_SIZE);
    setSubTabRequest((prev) => ({ key: "timeline", count: prev.count + 1 }));
  };

  const summaryCards = [
    {
      key: "focus",
      label: "Tập trung",
      Icon: Timer,
      primary: formatHistoryDuration(summary.focusMinutes),
      secondary: `${summary.focusSessions} phiên · ${summary.countsByCategory.focus} ghi nhận`,
    },
    {
      key: "body",
      label: "Ngủ & Tập",
      Icon: Activity,
      primary: `${summary.workoutCount} buổi tập`,
      secondary:
        summary.avgSleepMinutes > 0
          ? `Ngủ TB ${formatHistoryDuration(summary.avgSleepMinutes)} (${summary.sleepDays} đêm)`
          : `${summary.countsByCategory.body} ghi nhận`,
    },
    {
      key: "plan",
      label: "Kế hoạch",
      Icon: CalendarRange,
      primary: `${summary.countsByCategory.plan} hoàn thành`,
      secondary: "Lịch trình & Deadline đã xong",
    },
    {
      key: "exam",
      label: "Luyện đề",
      Icon: BookOpenCheck,
      primary: `${summary.examCount} đề`,
      secondary:
        summary.examCount > 0 ? `Trung bình ${summary.avgExam10}/10` : "Chưa có đề",
    },
    ...(vaultLocked
      ? []
      : [
          {
            key: "finance",
            label: "Tài chính",
            Icon: Wallet,
            primary: `${summary.countsByCategory.finance} mục`,
            secondary: `Chi ${formatMoney(summary.expenseTotal)} · ${summary.settledDebtsCount} tất toán`,
          },
        ]),
    {
      key: "daily",
      label: "Hằng ngày",
      Icon: Sparkles,
      primary: `${summary.checkInDays} điểm danh`,
      secondary: `${summary.reflectionCount} điểm sáng · chuỗi ${summary.streakCurrent}`,
    },
  ];

  const timelineContent = (
    <div className="space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 u213-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label="Tìm trong lịch sử"
          placeholder="Tìm theo tên, môn học, ghi chú, lỗi sai, địa điểm..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleLimit(PAGE_SIZE);
          }}
          className="u213-control w-full rounded-xl py-2 pl-8 pr-8 text-xs"
        />
        {query && (
          <button
            type="button"
            aria-label="Xóa từ khóa tìm lịch sử"
            onClick={() => {
              setQuery("");
              setVisibleLimit(PAGE_SIZE);
            }}
            className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg u213-muted hover:u213-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Khoảng thời gian lịch sử"
            className="flex flex-wrap items-center gap-1"
          >
            {RANGE_OPTIONS.map((opt) => {
              const active = !specificDate && rangeDays === opt.key;
              return (
                <button
                  key={String(opt.key)}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSpecificDate("");
                    setRangeDays(opt.key);
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  className={`min-h-8 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                      : "u213-control"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Đổi thứ tự sắp xếp"
              onClick={() =>
                setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))
              }
              className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
            >
              <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
              {sortOrder === "desc" ? "Mới nhất" : "Cũ nhất"}
            </button>
            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={() => downloadHistoryCsv(filteredEntries)}
              className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-45"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              CSV
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs u213-muted">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Chọn ngày cụ thể</span>
          </span>
          <div className="flex items-center gap-1">
            <input
              type="date"
              aria-label="Lọc theo ngày"
              value={specificDate}
              onChange={(e) => {
                setSpecificDate(e.target.value);
                setVisibleLimit(PAGE_SIZE);
              }}
              className="u213-control min-w-0 rounded-lg px-2 py-1 font-mono text-xs"
            />
            {specificDate && (
              <button
                type="button"
                aria-label="Bỏ lọc ngày"
                onClick={() => {
                  setSpecificDate("");
                  setVisibleLimit(PAGE_SIZE);
                }}
                className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-lg"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        role="group"
        aria-label="Nhóm lịch sử"
        className="flex flex-wrap gap-1.5"
      >
        {visibleCategories.map((cat) => {
          const active = activeCategory === cat.key;
          const count =
            cat.key === "all"
              ? baseFilteredEntries.length
              : categoryCounts[cat.key] || 0;
          return (
            <button
              key={cat.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setCategory(cat.key);
                setVisibleLimit(PAGE_SIZE);
              }}
              className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                active
                  ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                  : "u213-control"
              }`}
            >
              <span>{cat.label}</span>
              {count > 0 && (
                <span
                  className={`font-mono text-[10px] ${
                    active ? "opacity-90" : "u213-muted"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {filteredEntries.length > 0 && (
        <div
          aria-label="Tóm tắt kết quả lọc"
          className="u213-row flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-3 py-2 text-[11px]"
        >
          <span className="font-bold u213-ink">
            {filteredMetrics.count} mục · {filteredMetrics.daysCount} ngày
          </span>
          {filteredMetrics.focusMinutes > 0 && (
            <span className="u213-muted">
              Tập trung:{" "}
              <strong className="font-mono u213-ink">
                {formatHistoryDuration(filteredMetrics.focusMinutes)}
              </strong>
            </span>
          )}
          {filteredMetrics.sleepDays > 0 && filteredMetrics.avgSleepMinutes > 0 && (
            <span className="u213-muted">
              Ngủ TB:{" "}
              <strong className="font-mono u213-ink">
                {formatHistoryDuration(filteredMetrics.avgSleepMinutes)}
              </strong>
            </span>
          )}
          {filteredMetrics.workoutCount > 0 && (
            <span className="u213-muted">
              Vận động:{" "}
              <strong className="font-mono u213-ink">
                {filteredMetrics.workoutCount} buổi
              </strong>
            </span>
          )}
          {!vaultLocked && filteredMetrics.incomeTotal > 0 && (
            <span className="font-mono text-emerald-700 dark:text-emerald-300">
              Thu +{formatMoney(filteredMetrics.incomeTotal)}
            </span>
          )}
          {!vaultLocked && filteredMetrics.expenseTotal > 0 && (
            <span className="font-mono text-rose-600 dark:text-rose-300">
              Chi -{formatMoney(filteredMetrics.expenseTotal)}
            </span>
          )}
          {filteredMetrics.examCount > 0 && (
            <span className="u213-muted">
              Đề TB:{" "}
              <strong className="font-mono u213-ink">
                {filteredMetrics.avgExam10}/10
              </strong>
            </span>
          )}
        </div>
      )}

      <section
        aria-label="Danh sách lịch sử hoạt động"
        className="space-y-3 pt-1"
      >
        {groupedDays.length ? (
          groupedDays.map((group) => (
            <div key={group.dateKey} className="space-y-1.5">
              <div className="flex items-center justify-between border-b u213-divider pb-1">
                <h2 className="text-xs font-bold u213-ink">
                  {formatHistoryDayHeading(group.dateKey, todayKey)}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setDailyFilterDate(group.dateKey);
                    setExpandedDay(group.dateKey);
                    setSubTabRequest((prev) => ({
                      key: "daily",
                      count: prev.count + 1,
                    }));
                  }}
                  className="font-mono text-[11px] font-semibold text-violet-700 hover:underline dark:text-violet-300"
                >
                  Chi tiết ngày
                </button>
              </div>
              <ul className="space-y-2">
                {group.items.map((entry) => (
                  <HistoryEntryCard
                    key={entry.id}
                    entry={entry}
                    onOpen={setSelectedEntry}
                  />
                ))}
              </ul>
            </div>
          ))
        ) : (
          <div className="space-y-2 rounded-2xl border border-dashed u213-divider p-5 text-center">
            <p className="text-sm u213-muted">
              {hasActiveFilter
                ? "Không có lịch sử khớp bộ lọc hiện tại."
                : "Chưa có dữ liệu lịch sử nào được ghi nhận."}
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="u213-control inline-flex min-h-8 items-center rounded-xl px-3 text-xs font-semibold"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        )}

        {remainingCount > 0 && (
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
            className="u213-control w-full rounded-xl py-2 text-xs font-bold"
          >
            Xem thêm (còn {remainingCount} mục)
          </button>
        )}
      </section>
    </div>
  );

  const dailyContent = (
    <section aria-label="Nhật ký chi tiết theo ngày" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold u213-muted">
          {visibleDailySnapshots.length} ngày có ghi nhận
        </span>
        <div className="flex items-center gap-1">
          <input
            type="date"
            aria-label="Chọn ngày xem nhật ký"
            value={dailyFilterDate}
            onChange={(e) => {
              setDailyFilterDate(e.target.value);
              if (e.target.value) setExpandedDay(e.target.value);
            }}
            className="u213-control min-w-0 rounded-lg px-2 py-1 font-mono text-xs"
          />
          {dailyFilterDate && (
            <button
              type="button"
              onClick={() => setDailyFilterDate("")}
              className="u213-control rounded-lg px-2 py-1 text-xs font-semibold"
            >
              Xem tất cả
            </button>
          )}
        </div>
      </div>

      {visibleDailySnapshots.length ? (
        <div className="space-y-2.5">
          {visibleDailySnapshots.map((snap) => (
            <article
              key={snap.dateKey}
              className="u213-row space-y-2.5 rounded-2xl border p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b u213-divider pb-2">
                <div>
                  <h2 className="text-sm font-bold u213-ink">
                    {formatHistoryDayHeading(snap.dateKey, todayKey)}
                  </h2>
                  <p className="text-[11px] u213-muted">
                    {snap.totalRecords} bản ghi trong ngày
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {snap.discipline && (() => {
                    const discStatus =
                      snap.discipline.status ||
                      (snap.discipline.passed
                        ? "passed"
                        : snap.dateKey === todayKey
                          ? "in_progress"
                          : "missed");
                    const discTone =
                      discStatus === "passed"
                        ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                        : discStatus === "in_progress"
                          ? "border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300"
                          : "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300";
                    const discLabel =
                      discStatus === "passed"
                        ? "Đạt"
                        : discStatus === "in_progress"
                          ? "Đang tích lũy"
                          : "Chưa đạt";
                    return (
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${discTone}`}
                      >
                        Kỷ luật {snap.discipline.score}/100 · {discLabel}
                      </span>
                    );
                  })()}
                  {snap.abortCount > 0 && (
                    <span className="rounded-full border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300">
                      {snap.abortCount} phá phiên
                    </span>
                  )}
                  {snap.checkedIn && (
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      Điểm danh{snap.checkInTime ? ` ${snap.checkInTime}` : ""}
                    </span>
                  )}
                  {snap.energy !== null && (
                    <span className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      Năng lượng {snap.energy}/5
                    </span>
                  )}
                  {snap.mood !== null && (
                    <span className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      Tâm trạng {snap.mood}/10
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border u213-divider p-2">
                  <p className="text-[10px] font-bold u213-muted">Tập trung</p>
                  <p className="mt-0.5 font-mono font-bold u213-ink">
                    {snap.focusMinutes > 0
                      ? formatHistoryDuration(snap.focusMinutes)
                      : "0 phút"}
                  </p>
                  {snap.focusSessionsCount > 0 && (
                    <p className="text-[11px] u213-muted">
                      {snap.focusSessionsCount} phiên
                    </p>
                  )}
                </div>

                <div className="rounded-xl border u213-divider p-2">
                  <p className="text-[10px] font-bold u213-muted">Ngủ &amp; Tập</p>
                  <p className="mt-0.5 font-mono font-bold u213-ink">
                    {snap.sleepMinutes > 0
                      ? formatHistoryDuration(snap.sleepMinutes)
                      : "Chưa ghi ngủ"}
                  </p>
                  <p className="truncate text-[11px] u213-muted">
                    {snap.sleepWindow && snap.workouts.length > 0
                      ? `${snap.sleepWindow} · ${snap.workouts.length} buổi tập`
                      : snap.sleepWindow || `${snap.workouts.length} buổi tập`}
                  </p>
                </div>

                {!vaultLocked && (
                  <div className="rounded-xl border u213-divider p-2">
                    <p className="text-[10px] font-bold u213-muted">Tài chính</p>
                    <p className="mt-0.5 font-mono font-bold u213-ink">
                      {snap.expenseTotal > 0
                        ? `Chi -${formatMoney(snap.expenseTotal)}`
                        : "Chi 0₫"}
                    </p>
                    {snap.incomeTotal > 0 && (
                      <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                        Thu +{formatMoney(snap.incomeTotal)}
                      </p>
                    )}
                  </div>
                )}

                <div
                  className={`rounded-xl border u213-divider p-2 ${
                    vaultLocked ? "col-span-2" : ""
                  }`}
                >
                  <p className="text-[10px] font-bold u213-muted">
                    Hoàn thành &amp; Thói quen
                  </p>
                  <p className="mt-0.5 font-mono font-bold u213-ink">
                    {snap.plansDoneCount} lịch/deadline
                    {snap.examsCount > 0 ? ` · ${snap.examsCount} đề` : ""}
                  </p>
                  <p className="text-[11px] u213-muted">
                    Vi chất {snap.supplementsCount}/2 · Trước ngủ {snap.bedtimeCount}/{BEDTIME_STEPS_COUNT}
                    {snap.waterCups > 0 ? ` · Nước ${snap.waterCups} cốc` : ""}
                  </p>
                </div>
              </div>

              {snap.focusByTag.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {snap.focusByTag.map((item) => (
                    <span
                      key={`${snap.dateKey}-${item.id}`}
                      className="inline-flex items-center gap-1 rounded-full border u213-divider px-2 py-0.5 text-[11px]"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="u213-ink">{item.name}</span>
                      <span className="font-mono u213-muted">
                        {item.minutes}p
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {snap.workouts.length > 0 && (
                <p className="text-xs u213-muted">
                  Vận động:{" "}
                  <span className="font-semibold u213-ink">
                    {snap.workouts
                      .map((w) => `${w.name} (${w.value} ${w.unit})`)
                      .join(", ")}
                  </span>
                </p>
              )}

              {snap.exams.length > 0 && (
                <p className="text-xs u213-muted">
                  Luyện đề:{" "}
                  <span className="font-semibold u213-ink">
                    {snap.exams
                      .map((ex) => `${ex.title} (${ex.metricLabel})`)
                      .join(", ")}
                  </span>
                </p>
              )}

              {snap.completedHabits.length > 0 && (
                <p className="text-xs u213-muted">
                  Thói quen xong:{" "}
                  <span className="font-semibold u213-ink">
                    {snap.completedHabits.join(", ")}
                  </span>
                </p>
              )}

              {snap.completedTasks.length > 0 && (
                <p className="text-xs u213-muted">
                  Nhiệm vụ xong:{" "}
                  <span className="font-semibold u213-ink">
                    {snap.completedTasks.join(", ")}
                  </span>
                </p>
              )}

              {(snap.highlight || snap.improvement) && (
                <div className="space-y-1 rounded-xl border u213-divider px-2.5 py-1.5 text-xs">
                  {snap.highlight && (
                    <p className="break-words italic u213-ink">
                      &ldquo;{snap.highlight}&rdquo;
                    </p>
                  )}
                  {snap.improvement && (
                    <p className="whitespace-pre-wrap break-words u213-muted">
                      Cần cải thiện:{" "}
                      <span className="u213-ink">{snap.improvement}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-between gap-2">
                {snap.entries.length > 0 && (
                  <button
                    type="button"
                    aria-expanded={expandedDay === snap.dateKey}
                    aria-controls={`history-day-entries-${snap.dateKey}`}
                    onClick={() => setExpandedDay((day) => day === snap.dateKey ? "" : snap.dateKey)}
                    className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
                  >
                    {expandedDay === snap.dateKey ? "Thu gọn" : `Xem ${snap.totalRecords} mục`}
                    <ChevronDown
                      className={`h-3.5 w-3.5 ${expandedDay === snap.dateKey ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    jumpToTimelineWith({ nextDate: snap.dateKey })
                  }
                  className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
                >
                  Xem dòng thời gian ngày này
                </button>
              </div>
              {snap.entries.length > 0 && (
                <ul
                  id={`history-day-entries-${snap.dateKey}`}
                  hidden={expandedDay !== snap.dateKey}
                  className="space-y-2"
                >
                  {expandedDay === snap.dateKey && snap.entries.map((entry) => (
                    <HistoryEntryCard key={entry.id} entry={entry} onOpen={setSelectedEntry} />
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed u213-divider p-5 text-center">
          <p className="text-sm u213-muted">
            Chưa có hoạt động nào được ghi nhận cho ngày đã chọn.
          </p>
        </div>
      )}
    </section>
  );

  const topAbortReasons = (summary.discipline?.topAbortReasons || [])
    .map(normalizeAbortReasonItem)
    .filter((item) => Boolean(item.reason));

  const overviewContent = (
    <section aria-label="Tổng hợp tất cả lịch sử" className="space-y-3">
      {summary.discipline && (
        <div className="u213-row space-y-2 rounded-2xl border p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-bold u213-ink">
              <ShieldAlert
                className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-300"
                aria-hidden="true"
              />
              Kỷ luật &amp; Chấp hành
            </p>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                summary.discipline.avgScore >= 70
                  ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  : "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300"
              }`}
            >
              TB {summary.discipline.avgScore}/100
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border u213-divider p-2">
              <p className="text-[10px] font-bold u213-muted">Điểm TB</p>
              <p className="mt-0.5 font-mono font-extrabold u213-ink">
                {summary.discipline.avgScore}/100
              </p>
            </div>
            <div className="rounded-xl border u213-divider p-2">
              <p className="text-[10px] font-bold u213-muted">Đạt chuẩn</p>
              <p className="mt-0.5 font-mono font-extrabold u213-ink">
                {summary.discipline.passedDays}/{summary.discipline.evaluatedDays}{" "}
                ngày
              </p>
            </div>
            <div className="rounded-xl border u213-divider p-2">
              <p className="text-[10px] font-bold u213-muted">Phá phiên</p>
              <p className="mt-0.5 font-mono font-extrabold text-rose-600 dark:text-rose-300">
                {summary.discipline.totalAborts} lần
              </p>
            </div>
          </div>
          {topAbortReasons.length > 0 && (
            <div className="space-y-1 border-t u213-divider pt-2">
              <p className="text-[11px] font-bold u213-muted">
                Lý do phá phiên nhiều nhất
              </p>
              <ul className="space-y-1">
                {topAbortReasons.map((item, index) => (
                  <li
                    key={`${item.reason}-${index}`}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate font-semibold u213-ink">
                      {item.reason}
                    </span>
                    {item.count !== null && (
                      <span className="shrink-0 font-mono text-[11px] font-bold text-rose-600 dark:text-rose-300">
                        {item.count} lần
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {summaryCards.map(({ key, label, Icon, primary, secondary }, index) => (
          <button
            key={key}
            type="button"
            onClick={() => jumpToTimelineWith({ nextCategory: key })}
            className={`u213-row flex min-w-0 flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-colors hover:border-violet-500/60 ${
              summaryCards.length % 2 === 1 && index === summaryCards.length - 1
                ? "col-span-2"
                : ""
            }`}
          >
            <span className="flex items-center gap-1.5 text-[11px] font-bold u213-muted">
              <Icon
                className="h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-300"
                aria-hidden="true"
              />
              {label}
            </span>
            <span className="font-mono text-base font-extrabold u213-ink">
              {primary}
            </span>
            <span className="w-full break-words text-[11px] u213-muted">
              {secondary}
            </span>
          </button>
        ))}
      </div>

      {summary.topFocusTags.length > 0 && (
        <div className="u213-row space-y-2 rounded-2xl border p-3">
          <p className="text-xs font-bold u213-ink">
            Phân bổ tập trung theo nhãn
          </p>
          <ul className="space-y-1.5">
            {summary.topFocusTags.map((tag) => {
              const pct =
                summary.focusMinutes > 0
                  ? Math.round((tag.minutes / summary.focusMinutes) * 100)
                  : 0;
              return (
                <BreakdownRow
                  key={tag.id}
                  label={tag.name}
                  color={tag.color}
                  valueText={formatHistoryDuration(tag.minutes)}
                  pct={pct}
                />
              );
            })}
          </ul>
        </div>
      )}

      {!vaultLocked && summary.topExpenseCategories.length > 0 && (
        <div className="u213-row space-y-2 rounded-2xl border p-3">
          <p className="text-xs font-bold u213-ink">
            Phân bổ chi tiêu theo danh mục
          </p>
          <ul className="space-y-1.5">
            {summary.topExpenseCategories.map((item) => (
              <BreakdownRow
                key={item.category}
                label={item.label}
                color="#f43f5e"
                valueText={formatMoney(item.amount)}
                pct={item.percent}
              />
            ))}
          </ul>
        </div>
      )}

      {summary.examStatsBySubject.length > 0 && (
        <div className="u213-row space-y-1.5 rounded-2xl border p-3">
          <p className="text-xs font-bold u213-ink">Thống kê luyện đề theo môn</p>
          <ul className="space-y-1 text-xs">
            {summary.examStatsBySubject.map((item) => (
              <li
                key={item.subject}
                className="flex items-center justify-between gap-2"
              >
                <span className="font-semibold u213-ink">{item.subject}</span>
                <span className="font-mono u213-muted">
                  {item.count} đề · TB{" "}
                  <strong className="u213-ink">{item.avg10}/10</strong>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="u213-row space-y-1.5 rounded-2xl border p-3 text-xs">
        <p className="font-bold u213-ink">
          {vaultLocked ? "Tiến trình tích lũy" : "Tài chính & Tiến trình tích lũy"}
        </p>
        {!vaultLocked && (
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-emerald-700 dark:text-emerald-300">
              Tổng thu: <strong className="font-mono">+{formatMoney(summary.incomeTotal)}</strong>
            </span>
            <span className="text-rose-600 dark:text-rose-300">
              Tổng chi: <strong className="font-mono">-{formatMoney(summary.expenseTotal)}</strong>
            </span>
            <span className="u213-muted">
              Chênh lệch:{" "}
              <strong
                className={`font-mono ${
                  summary.netBalance >= 0
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-rose-600 dark:text-rose-300"
                }`}
              >
                {summary.netBalance >= 0 ? "+" : "-"}
                {formatMoney(Math.abs(summary.netBalance))}
              </strong>
            </span>
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2 u213-muted">
          <span>
            Chuỗi kỷ lục:{" "}
            <strong className="font-mono u213-ink">{summary.streakLongest} ngày</strong>
          </span>
          {!vaultLocked && summary.countsByCategory.notes > 0 && (
            <button
              type="button"
              onClick={() => jumpToTimelineWith({ nextCategory: "notes" })}
              className="font-semibold text-violet-700 hover:underline dark:text-violet-300"
            >
              Kho ghi chú ({summary.countsByCategory.notes} mục)
            </button>
          )}
        </div>
      </div>
    </section>
  );

  return (
    <div className="px-4 pb-6 pt-4">
      <ScheduleFeatureTabs
        key={subTabRequest.count}
        initialTabKey={subTabRequest.key}
        tabListLabel="Chế độ xem Lịch sử"
        heading={
          <div className="flex w-full flex-col items-center gap-1.5">
            <h1 className="u213-title">Lịch sử</h1>
            <p className="text-xs font-medium u213-muted">
              {allEntries.length} bản ghi · {summary.activeDays} ngày hoạt động
            </p>
            {vaultLocked && (
              <div
                role="region"
                aria-label="Ví và Kho đang khóa PIN"
                className="mt-1 flex w-full items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-left text-xs text-amber-900 dark:text-amber-200"
              >
                <p className="flex min-w-0 items-center gap-1.5 font-medium leading-snug">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Ví &amp; Kho đang khóa PIN — giao dịch, vay mượn và ghi chú riêng đang được ẩn.
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate?.("vault")}
                  className="inline-flex min-h-8 shrink-0 items-center rounded-xl border border-amber-500/45 bg-white px-2.5 text-xs font-bold text-amber-900 hover:bg-amber-50 dark:bg-zinc-900 dark:text-amber-200"
                >
                  Mở Ví &amp; Kho
                </button>
              </div>
            )}
          </div>
        }
        tabs={[
          {
            key: "timeline",
            label: "Nhật ký",
            icon: History,
            content: timelineContent,
          },
          {
            key: "daily",
            label: "Theo ngày",
            icon: CalendarDays,
            content: dailyContent,
          },
          {
            key: "overview",
            label: "Tổng hợp",
            icon: BarChart3,
            content: overviewContent,
          },
        ]}
      />
      {selectedEntry && (
        <HistoryEntryDetail
          entry={selectedEntry}
          onClose={() => setSelectedEntry(null)}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}
