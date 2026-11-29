import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  addDaysToKey,
  diffDaysBetweenKeys,
  parseDateKey,
} from "../utils/dateUtils.js";
import {
  downloadScheduleIcs,
  getExportableSchedulePlans,
} from "../utils/icsExport.js";
import { TIMETABLE_DAYS } from "../utils/seedData.js";
import Modal from "./Modal.jsx";
import ScheduleFeatureTabs from "./ScheduleFeatureTabs.jsx";

const WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const fullDateFormat = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const shortDateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
});

const CATEGORIES = {
  study: {
    label: "Học tập",
  },
  work: {
    label: "Công việc",
  },
  personal: {
    label: "Cá nhân",
  },
  health: {
    label: "Sức khỏe",
  },
  other: {
    label: "Khác",
  },
};

const inputStyle =
  "mt-1 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 focus:border-violet-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-violet-400";

function getWeekDays(anchorKey) {
  const dayIndex = (parseDateKey(anchorKey).getDay() + 6) % 7;
  const monday = addDaysToKey(anchorKey, -dayIndex);
  return WEEKDAY_SHORT.map((_, offset) => addDaysToKey(monday, offset));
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

function formatRelativeDay(dateKey, todayKey) {
  const diff = diffDaysBetweenKeys(todayKey, dateKey);
  if (diff === 0) return "Hôm nay";
  if (diff === 1) return "Ngày mai";
  if (diff === -1) return "Hôm qua";
  return fullDateFormat.format(parseDateKey(dateKey));
}

function findTimetableConflicts(timetable, dateKey, startTime, endTime) {
  if (!dateKey || !startTime) return [];
  const weekdayKey = TIMETABLE_DAYS[(parseDateKey(dateKey).getDay() + 6) % 7];
  const lessons = timetable?.[weekdayKey] || [];
  if (!endTime) {
    return lessons.filter(
      (lesson) => lesson.startTime <= startTime && startTime < lesson.endTime,
    );
  }
  if (startTime >= endTime) return [];
  return lessons.filter(
    (lesson) => startTime < lesson.endTime && lesson.startTime < endTime,
  );
}

function PlanModal({
  initialPlan,
  defaultDate,
  timetable,
  onSave,
  onClose,
}) {
  const isEditing = Boolean(initialPlan?.id);
  const [draft, setDraft] = useState(() =>
    initialPlan
      ? { ...initialPlan }
      : {
          title: "",
          date: defaultDate,
          startTime: "",
          endTime: "",
          category: "personal",
          location: "",
          note: "",
        },
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const conflicts = useMemo(
    () =>
      findTimetableConflicts(
        timetable,
        draft.date,
        draft.startTime,
        draft.endTime,
      ),
    [timetable, draft.date, draft.startTime, draft.endTime],
  );

  const change = ({ target }) => {
    setError("");
    setDraft((prev) => ({ ...prev, [target.name]: target.value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!draft.title.trim()) {
      setError("Nhập tiêu đề kế hoạch.");
      return;
    }
    if (draft.endTime && !draft.startTime) {
      setError("Chọn giờ bắt đầu trước khi chọn giờ kết thúc.");
      return;
    }
    if (draft.startTime && draft.endTime && draft.startTime >= draft.endTime) {
      setError("Giờ kết thúc phải sau giờ bắt đầu.");
      return;
    }
    setPending(true);
    setError("");
    const saved = await onSave(initialPlan?.id ?? null, draft);
    setPending(false);
    if (saved) onClose();
  };

  return (
    <Modal
      label={isEditing ? "Sửa kế hoạch" : "Thêm kế hoạch"}
      onClose={onClose}
    >
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa kế hoạch" : "Thêm kế hoạch mới"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu kế hoạch"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 hover:border-violet-500/60 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-violet-400/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tiêu đề
              <input
                className={inputStyle}
                name="title"
                placeholder="Ví dụ: Họp nhóm, Ôn thi, Khám sức khỏe..."
                value={draft.title}
                onChange={change}
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Ngày
                <input
                  className={`${inputStyle} font-mono`}
                  type="date"
                  name="date"
                  value={draft.date}
                  onChange={change}
                  required
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Phân loại
                <select
                  className={inputStyle}
                  name="category"
                  value={draft.category}
                  onChange={change}
                >
                  {Object.entries(CATEGORIES).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Bắt đầu (tùy chọn)
                <input
                  className={`${inputStyle} font-mono`}
                  type="time"
                  name="startTime"
                  value={draft.startTime}
                  onChange={change}
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Kết thúc (tùy chọn)
                <input
                  className={`${inputStyle} font-mono`}
                  type="time"
                  name="endTime"
                  value={draft.endTime}
                  onChange={change}
                />
              </label>
            </div>

            {conflicts.length > 0 && (
              <p
                role="status"
                className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
              >
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Trùng giờ tiết học cố định:{" "}
                  <strong>
                    {conflicts
                      .map(
                        (lesson) =>
                          `${lesson.subject} (${lesson.startTime}–${lesson.endTime})`,
                      )
                      .join(", ")}
                  </strong>
                  . Bạn vẫn có thể lưu nếu muốn.
                </span>
              </p>
            )}

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Địa điểm (tùy chọn)
              <input
                className={inputStyle}
                name="location"
                placeholder="Ví dụ: Phòng B204 hoặc Google Meet"
                value={draft.location}
                onChange={change}
              />
            </label>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Ghi chú (tùy chọn)
              <input
                className={inputStyle}
                name="note"
                placeholder="Chuẩn bị tài liệu..."
                value={draft.note}
                onChange={change}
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
                className="inline-flex min-h-10 items-center rounded-xl border border-zinc-300 px-3.5 text-sm font-semibold text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="inline-flex min-h-10 items-center rounded-xl bg-violet-600 px-4 text-sm font-bold text-white hover:bg-violet-500 disabled:opacity-60 dark:bg-violet-500 dark:hover:bg-violet-600"
              >
                {isEditing ? "Cập nhật" : "Lưu kế hoạch"}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function PlanCard({ plan, onToggle, onEdit, onDelete, animationDelay }) {
  const category = CATEGORIES[plan.category] || CATEGORIES.other;
  const timeText = plan.startTime
    ? plan.endTime
      ? `${plan.startTime} – ${plan.endTime}`
      : plan.startTime
    : "Cả ngày";

  return (
    <li
      className="u213-row flex items-start gap-3 rounded-2xl border p-3"
      style={
        animationDelay === undefined
          ? undefined
          : { animationDelay: `${animationDelay}s` }
      }
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={plan.completed}
        aria-label={`Đánh dấu ${plan.title}`}
        onClick={() => onToggle(plan.id)}
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
          plan.completed ? "u213-checked" : "u213-control"
        }`}
      >
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-mono text-xs u213-muted">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {timeText}
          </span>
          <span
            className="u213-category rounded-full border px-2 py-0.5 text-[11px] font-semibold"
            data-category={plan.category}
          >
            {category.label}
          </span>
        </div>

        <p
          className={`break-words text-sm font-semibold ${
            plan.completed ? "u213-muted line-through" : "u213-ink"
          }`}
        >
          {plan.title}
        </p>

        {plan.location && (
          <p className="flex items-center gap-1 text-xs u213-muted">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="break-words">{plan.location}</span>
          </p>
        )}

        {plan.note && (
          <p className="break-words text-xs u213-muted">{plan.note}</p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={`Sửa ${plan.title}`}
          onClick={() => onEdit(plan)}
          className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-xl"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label={`Xóa ${plan.title}`}
          onClick={() => onDelete(plan.id)}
          className="u213-control u213-delete inline-flex h-8 w-8 items-center justify-center rounded-xl"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

function LessonTotal({ total }) {
  const countRef = useRef(null);

  useEffect(() => {
    const count = countRef.current;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let frame;
    const start = performance.now();

    function update(now) {
      const progress = motion?.matches ? 1 : Math.min(1, (now - start) / 1100);
      count.textContent = Math.round(total * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(update);
    }

    update(start);
    return () => cancelAnimationFrame(frame);
  }, [total]);

  return (
    <strong>
      <span ref={countRef} aria-hidden="true">
        {total}
      </span>
      <span className="sr-only">{total}</span>
    </strong>
  );
}

export default function ScheduleTab({
  todayKey,
  plans = [],
  timetable = {},
  onSavePlan,
  onTogglePlan,
  onDeletePlan,
}) {
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [modalState, setModalState] = useState(null); // null | { plan: object | null }

  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);

  const plansByDate = useMemo(() => {
    const map = new Map();
    for (const plan of plans) {
      if (!map.has(plan.date)) map.set(plan.date, []);
      map.get(plan.date).push(plan);
    }
    return map;
  }, [plans]);

  const dayPlans = useMemo(
    () => sortPlansByTime(plansByDate.get(selectedDate) || []),
    [plansByDate, selectedDate],
  );

  const completedCount = dayPlans.filter((plan) => plan.completed).length;

  const weekdayKey =
    TIMETABLE_DAYS[(parseDateKey(selectedDate).getDay() + 6) % 7];
  const dayLessons = useMemo(
    () =>
      [...(timetable[weekdayKey] || [])].sort((a, b) =>
        a.startTime.localeCompare(b.startTime),
      ),
    [timetable, weekdayKey],
  );

  const upcomingGroups = useMemo(() => {
    const dates = [...plansByDate.keys()]
      .filter((date) => date >= todayKey)
      .sort((a, b) => a.localeCompare(b));
    return dates.map((date) => ({
      date,
      items: sortPlansByTime(plansByDate.get(date) || []),
    }));
  }, [plansByDate, todayKey]);

  const weekLessonCounts = TIMETABLE_DAYS.map(
    (day) => timetable[day]?.length ?? 0,
  );
  const maxLessonCount = Math.max(1, ...weekLessonCounts);
  const weekLessonTotal = weekLessonCounts.reduce(
    (sum, count) => sum + count,
    0,
  );
  const upcomingCount = upcomingGroups.reduce(
    (sum, group) => sum + group.items.length,
    0,
  );
  const exportableCount = getExportableSchedulePlans(plans).length;

  const dayContent = (
    <>
      <section
        aria-label="Chọn ngày trong tuần"
        className="space-y-3 u213-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Tuần trước"
              onClick={() => setSelectedDate((prev) => addDaysToKey(prev, -7))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl u213-control"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Tuần sau"
              onClick={() => setSelectedDate((prev) => addDaysToKey(prev, 7))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl u213-control"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            {selectedDate !== todayKey && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="u213-control rounded-xl px-2.5 py-1 text-xs font-semibold"
              >
                Hôm nay
              </button>
            )}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs u213-muted">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <input
              type="date"
              aria-label="Chọn ngày cụ thể"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="u213-control min-w-0 rounded-lg px-2 py-1 font-mono text-xs"
            />
          </label>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {weekDays.map((dayKey, index) => {
            const dateObj = parseDateKey(dayKey);
            const isSelected = dayKey === selectedDate;
            const isToday = dayKey === todayKey;
            const count = plansByDate.get(dayKey)?.length ?? 0;
            return (
              <button
                key={dayKey}
                type="button"
                onClick={() => setSelectedDate(dayKey)}
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                aria-label={`${fullDateFormat.format(dateObj)}${count ? `, ${count} kế hoạch` : ""}`}
                className="u213-day"
              >
                <span className="text-[11px]">{WEEKDAY_SHORT[index]}</span>
                <span className="font-mono text-sm">{dateObj.getDate()}</span>
                {count > 0 && (
                  <span
                    className="u213-event"
                    aria-hidden="true"
                    style={{ animationDelay: `${0.15 + index * 0.09}s` }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section
        aria-labelledby="selected-day-heading"
        className="space-y-3 u213-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="selected-day-heading"
              className="text-base font-bold u213-ink first-letter:uppercase"
            >
              {formatRelativeDay(selectedDate, todayKey)}
            </h2>
            <p className="text-xs u213-muted">
              {shortDateFormat.format(parseDateKey(selectedDate))} ·{" "}
              {dayPlans.length
                ? `${completedCount}/${dayPlans.length} hoàn thành`
                : "Chưa có kế hoạch"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalState({ plan: null })}
            className="inline-flex h-9 items-center gap-1 u213-control rounded-xl px-2.5 text-xs font-semibold"
          >
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm
          </button>
        </div>

        {dayPlans.length ? (
          <ul className="space-y-2">
            {dayPlans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                onToggle={onTogglePlan}
                onEdit={(item) => setModalState({ plan: item })}
                onDelete={onDeletePlan}
              />
            ))}
          </ul>
        ) : (
          <div className="rounded-2xl border border-dashed u213-divider p-4 text-center">
            <p className="text-sm u213-muted">
              Chưa có kế hoạch nào cho ngày này.
            </p>
          </div>
        )}
      </section>
    </>
  );

  const timetableContent = (
    <section
      aria-labelledby="fixed-timetable-heading"
      className="space-y-2.5 u213-section"
    >
      <div className="flex items-center justify-between">
        <h2 id="fixed-timetable-heading" className="text-sm font-bold u213-ink">
          Thời khóa biểu cố định
        </h2>
        <span className="font-mono text-xs u213-muted">
          {WEEKDAY_SHORT[(parseDateKey(selectedDate).getDay() + 6) % 7]}
        </span>
      </div>

      <div className="u213-summary">
        <LessonTotal total={weekLessonTotal} />
        <span>tiết học trong tuần</span>
      </div>
      <div
        className="u213-chart"
        role="group"
        aria-label="Số tiết học theo ngày"
      >
        {weekDays.map((date, index) => (
          <button
            key={date}
            type="button"
            className="u213-chart-day"
            aria-label={`${fullDateFormat.format(parseDateKey(date))}, ${weekLessonCounts[index]} tiết học`}
            aria-pressed={date === selectedDate}
            onClick={() => setSelectedDate(date)}
          >
            <span className="u213-bar-track" aria-hidden="true">
              <span
                className="u213-bar"
                style={{
                  height: `${(100 * weekLessonCounts[index]) / maxLessonCount}%`,
                  animationDelay: `${0.08 + index * 0.06}s`,
                }}
              />
            </span>
            <span>{WEEKDAY_SHORT[index]}</span>
          </button>
        ))}
      </div>

      {dayLessons.length ? (
        <ul className="space-y-1.5">
          {dayLessons.map((lesson) => (
            <li
              key={lesson.id}
              className="flex flex-wrap items-center justify-between gap-2 u213-row rounded-xl px-3 py-2 text-xs"
            >
              <span className="font-semibold u213-ink">{lesson.subject}</span>
              <span className="font-mono u213-muted">
                {lesson.startTime} – {lesson.endTime}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs u213-muted">
          Không có tiết học cố định trong ngày này.
        </p>
      )}
    </section>
  );

  const upcomingContent = (
    <section
      aria-label="Danh sách kế hoạch sắp tới"
      className="u213-section u213-upcoming space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold u213-muted">
          {upcomingCount} kế hoạch từ hôm nay
        </p>
        <button
          type="button"
          disabled={exportableCount === 0}
          onClick={() => downloadScheduleIcs(plans)}
          className="u213-control inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-45"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Xuất lịch (.ics)
        </button>
      </div>
      {upcomingGroups.length ? (
        upcomingGroups.map((group) => (
          <div key={group.date} className="space-y-2">
            <div className="flex items-center justify-between border-b u213-divider pb-1">
              <h2 className="text-sm font-bold u213-ink first-letter:uppercase">
                {formatRelativeDay(group.date, todayKey)}
              </h2>
              <span className="font-mono text-xs u213-muted">
                {shortDateFormat.format(parseDateKey(group.date))}
              </span>
            </div>
            <ul className="space-y-2">
              {group.items.map((plan, index) => (
                <PlanCard
                  key={plan.id}
                  animationDelay={0.1 + Math.min(index, 6) * 0.12}
                  plan={plan}
                  onToggle={onTogglePlan}
                  onEdit={(item) => setModalState({ plan: item })}
                  onDelete={onDeletePlan}
                />
              ))}
            </ul>
          </div>
        ))
      ) : (
        <div className="rounded-2xl border border-dashed u213-divider p-6 text-center">
          <p className="text-sm u213-muted">Chưa có kế hoạch sắp tới nào.</p>
        </div>
      )}
    </section>
  );

  return (
    <div className="px-4 pb-6 pt-4">
      <ScheduleFeatureTabs
        heading={
          <>
            <h1 className="u213-title">Kế hoạch &amp; Lịch trình</h1>
            <button
              type="button"
              onClick={() => setModalState({ plan: null })}
              className="u213-add"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Thêm kế hoạch
            </button>
          </>
        }
        tabs={[
          {
            key: "day",
            label: "Theo ngày",
            icon: Calendar,
            content: dayContent,
          },
          {
            key: "upcoming",
            label: `Sắp tới (${upcomingCount})`,
            icon: FileText,
            content: upcomingContent,
          },
          {
            key: "timetable",
            label: "Thời khóa biểu",
            icon: BarChart3,
            content: timetableContent,
          },
        ]}
      />
      {modalState && (
        <PlanModal
          initialPlan={modalState.plan}
          defaultDate={selectedDate}
          timetable={timetable}
          onSave={onSavePlan}
          onClose={() => setModalState(null)}
        />
      )}
    </div>
  );
}
