import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Flag,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import {
  addDaysToKey,
  diffDaysBetweenKeys,
  getWeekdayShort,
  parseDateKey,
} from "../utils/dateUtils.js";
import { downloadScheduleIcs, getExportablePlans } from "../utils/icsExport.js";
import {
  getPlansForDate,
  isPlanCompletedOn,
  occursOnDate,
} from "../utils/scheduleUtils.js";
import {
  FIXED_AFTERNOON_SLOTS,
  FIXED_MORNING_SLOTS,
  FIXED_TIMETABLE_CLASS,
  FIXED_TIMETABLE_ROOMS,
  FIXED_TIMETABLE_WEEK,
  TIMETABLE_DAYS,
} from "../utils/timetable12A10.js";
import Modal from "./Modal.jsx";
import NeonCheckbox from "./NeonCheckbox.jsx";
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
  personal: { label: "Cá nhân" },
  study: { label: "Học tập" },
  work: { label: "Công việc" },
  health: { label: "Sức khỏe" },
  other: { label: "Khác" },
};

const REPEAT_OPTIONS = {
  none: "Không lặp",
  daily: "Hằng ngày",
  weekly: "Hằng tuần",
  monthly: "Hằng tháng",
};

const DEADLINE_PRIORITIES = {
  high: {
    label: "Cao",
    rank: 0,
    badge:
      "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  },
  medium: {
    label: "Trung bình",
    rank: 1,
    badge:
      "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  low: {
    label: "Thấp",
    rank: 2,
    badge:
      "border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
};

const inputStyle =
  "mt-1 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 focus:border-violet-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-violet-400";

function getWeekDays(anchorKey) {
  const dayIndex = (parseDateKey(anchorKey).getDay() + 6) % 7;
  const monday = addDaysToKey(anchorKey, -dayIndex);
  return WEEKDAY_SHORT.map((_, offset) => addDaysToKey(monday, offset));
}

function shiftMonthKey(monthKey, delta) {
  const [year, month] = monthKey.split("-").map(Number);
  const d = new Date(year, month - 1 + delta, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function getMonthGridDays(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const firstDay = new Date(year, month - 1, 1, 12);
  const leadingOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalCells = Math.ceil((leadingOffset + daysInMonth) / 7) * 7;
  return {
    year,
    month,
    cells: Array.from({ length: totalCells }, (_, idx) => {
      const dayNumber = idx - leadingOffset + 1;
      if (dayNumber < 1 || dayNumber > daysInMonth) return null;
      return `${year}-${String(month).padStart(2, "0")}-${String(dayNumber).padStart(2, "0")}`;
    }),
  };
}

function formatRelativeDay(dateKey, todayKey) {
  const diff = diffDaysBetweenKeys(todayKey, dateKey);
  if (diff === 0) return "Hôm nay";
  if (diff === 1) return "Ngày mai";
  if (diff === -1) return "Hôm qua";
  return fullDateFormat.format(parseDateKey(dateKey));
}

function findNextOccurrenceDate(plan, todayKey) {
  if (plan.repeat === "none") return plan.date >= todayKey ? plan.date : null;
  if (plan.date > todayKey) return plan.date;
  for (let offset = 0; offset <= 62; offset++) {
    const candidate = addDaysToKey(todayKey, offset);
    if (occursOnDate(plan, candidate)) return candidate;
  }
  return null;
}

const DEADLINE_PRIORITY_ORDER = ["low", "medium", "high"];

function disclosureChipClass(active, filled) {
  return `inline-flex min-h-8 items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
    active
      ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
      : filled
        ? "border-violet-500/60 bg-violet-500/10 text-violet-700 dark:border-violet-400/60 dark:text-violet-300"
        : "border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
  }`;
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
  todayKey = defaultDate,
  timetable,
  onSave,
  onClose,
}) {
  const isEditing = Boolean(initialPlan?.id);
  const [draft, setDraft] = useState(() =>
    initialPlan
      ? { repeat: "none", ...initialPlan }
      : {
          title: "",
          date: defaultDate,
          startTime: "",
          endTime: "",
          category: "personal",
          repeat: "none",
          location: "",
          note: "",
        },
  );
  const [showTime, setShowTime] = useState(() =>
    Boolean(isEditing && (initialPlan?.startTime || initialPlan?.endTime)),
  );
  const [showRepeat, setShowRepeat] = useState(() =>
    Boolean(isEditing && initialPlan?.repeat && initialPlan.repeat !== "none"),
  );
  const [showDetails, setShowDetails] = useState(() =>
    Boolean(isEditing && (initialPlan?.location || initialPlan?.note)),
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

  const tomorrowKey = addDaysToKey(todayKey, 1);
  const isTodaySelected = draft.date === todayKey;
  const isTomorrowSelected = draft.date === tomorrowKey;
  const hasTime = Boolean(draft.startTime || draft.endTime);
  const hasRepeat = Boolean(draft.repeat && draft.repeat !== "none");
  const hasDetails = Boolean(draft.location.trim() || draft.note.trim());

  const timeChipLabel = draft.startTime
    ? draft.endTime
      ? `${draft.startTime}–${draft.endTime}`
      : draft.startTime
    : draft.endTime
      ? `–${draft.endTime}`
      : "+ Giờ";
  const repeatChipLabel = hasRepeat
    ? REPEAT_OPTIONS[draft.repeat]
    : "+ Lặp lại";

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
      setShowTime(true);
      setError("Chọn giờ bắt đầu trước khi chọn giờ kết thúc.");
      return;
    }
    if (draft.startTime && draft.endTime && draft.startTime >= draft.endTime) {
      setShowTime(true);
      setError("Giờ kết thúc phải sau giờ bắt đầu.");
      return;
    }
    setPending(true);
    setError("");
    const saved = await onSave(initialPlan?.id ?? null, draft);
    setPending(false);
    if (saved) onClose();
  };

  const conflictBanner = conflicts.length > 0 && (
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
  );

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
                autoFocus
                className={inputStyle}
                name="title"
                placeholder="Tên kế hoạch..."
                value={draft.title}
                onChange={change}
                required
              />
            </label>

            <div className="space-y-1.5">
              <span className="block text-sm text-zinc-700 dark:text-zinc-300">
                Ngày
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={isTodaySelected}
                  onClick={() => {
                    setError("");
                    setDraft((prev) => ({ ...prev, date: todayKey }));
                  }}
                  className={`min-h-9 shrink-0 rounded-xl border px-3 text-xs font-bold transition-colors ${
                    isTodaySelected
                      ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                      : "border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                  }`}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  aria-pressed={isTomorrowSelected}
                  onClick={() => {
                    setError("");
                    setDraft((prev) => ({ ...prev, date: tomorrowKey }));
                  }}
                  className={`min-h-9 shrink-0 rounded-xl border px-3 text-xs font-bold transition-colors ${
                    isTomorrowSelected
                      ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                      : "border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                  }`}
                >
                  Ngày mai
                </button>
                <input
                  aria-label="Ngày"
                  className="min-h-9 min-w-[132px] flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:border-violet-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-violet-400"
                  type="date"
                  name="date"
                  value={draft.date}
                  onChange={change}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <span
                id="plan-category-label"
                className="block text-sm text-zinc-700 dark:text-zinc-300"
              >
                Phân loại
              </span>
              <div
                role="group"
                aria-labelledby="plan-category-label"
                className="flex flex-wrap gap-1.5"
              >
                {Object.entries(CATEGORIES).map(([key, meta]) => {
                  const active = draft.category === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setError("");
                        setDraft((prev) => ({ ...prev, category: key }));
                      }}
                      className={`min-h-8 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                          : "border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <button
                type="button"
                aria-expanded={showTime}
                onClick={() => setShowTime((prev) => !prev)}
                className={disclosureChipClass(showTime, hasTime)}
              >
                {hasTime && <Clock className="h-3 w-3" aria-hidden="true" />}
                <span className={hasTime ? "font-mono" : ""}>
                  {timeChipLabel}
                </span>
              </button>
              <button
                type="button"
                aria-expanded={showRepeat}
                onClick={() => setShowRepeat((prev) => !prev)}
                className={disclosureChipClass(showRepeat, hasRepeat)}
              >
                {hasRepeat && <Repeat className="h-3 w-3" aria-hidden="true" />}
                <span>{repeatChipLabel}</span>
              </button>
              <button
                type="button"
                aria-expanded={showDetails}
                onClick={() => setShowDetails((prev) => !prev)}
                className={disclosureChipClass(showDetails, hasDetails)}
              >
                <span>+ Địa điểm &amp; Ghi chú</span>
              </button>
            </div>

            {showTime && (
              <div className="space-y-2 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Khung giờ
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setDraft((prev) => ({
                        ...prev,
                        startTime: "",
                        endTime: "",
                      }));
                    }}
                    className="text-xs font-semibold text-rose-600 hover:underline dark:text-rose-300"
                  >
                    Xóa giờ
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="min-w-0 text-xs text-zinc-700 dark:text-zinc-300">
                    Bắt đầu
                    <input
                      className={`${inputStyle} font-mono`}
                      type="time"
                      name="startTime"
                      value={draft.startTime}
                      onChange={change}
                    />
                  </label>

                  <label className="min-w-0 text-xs text-zinc-700 dark:text-zinc-300">
                    Kết thúc
                    <input
                      className={`${inputStyle} font-mono`}
                      type="time"
                      name="endTime"
                      value={draft.endTime}
                      onChange={change}
                    />
                  </label>
                </div>
                {conflictBanner}
              </div>
            )}

            {!showTime && conflictBanner}

            {showRepeat && (
              <div
                role="group"
                aria-label="Lặp lại"
                className="flex flex-wrap gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60"
              >
                {Object.entries(REPEAT_OPTIONS).map(([key, label]) => {
                  const active = draft.repeat === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setError("");
                        setDraft((prev) => ({ ...prev, repeat: key }));
                      }}
                      className={`min-h-8 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                          : "border-zinc-300 bg-white text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}

            {showDetails && (
              <div className="space-y-2.5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
                <label className="block text-xs text-zinc-700 dark:text-zinc-300">
                  Địa điểm (tùy chọn)
                  <input
                    className={inputStyle}
                    name="location"
                    placeholder="Ví dụ: Phòng B204 hoặc Google Meet"
                    value={draft.location}
                    onChange={change}
                  />
                </label>

                <label className="block text-xs text-zinc-700 dark:text-zinc-300">
                  Ghi chú (tùy chọn)
                  <input
                    className={inputStyle}
                    name="note"
                    placeholder="Chuẩn bị tài liệu..."
                    value={draft.note}
                    onChange={change}
                  />
                </label>
              </div>
            )}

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

function DeadlineModal({ initialDeadline, defaultDate, onSave, onClose }) {
  const isEditing = Boolean(initialDeadline?.id);
  const nextStepKey = useRef(0);
  const [draft, setDraft] = useState(() =>
    initialDeadline
      ? { ...initialDeadline }
      : {
          title: "",
          dueDate: defaultDate,
          priority: "medium",
          subject: "",
          note: "",
        },
  );
  const [subtasks, setSubtasks] = useState(() =>
    (initialDeadline?.subtasks || []).map((step) => ({
      _key: `init-${++nextStepKey.current}`,
      id: step.id,
      text: step.text || "",
      done: Boolean(step.done),
    })),
  );
  const [showDetails, setShowDetails] = useState(() =>
    Boolean(isEditing && (initialDeadline?.subject || initialDeadline?.note)),
  );
  const [showSubtasks, setShowSubtasks] = useState(() =>
    Boolean(isEditing && (initialDeadline?.subtasks?.length || 0) > 0),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const hasDetails = Boolean(
    (draft.subject || "").trim() || (draft.note || "").trim(),
  );
  const filledSubtasksCount = subtasks.filter(
    (step) => step.text.trim().length > 0,
  ).length;
  const hasSubtasks = filledSubtasksCount > 0 || subtasks.length > 0;
  const subtasksChipLabel =
    filledSubtasksCount > 0
      ? `Các bước con (${filledSubtasksCount})`
      : "+ Các bước con";

  const change = ({ target }) => {
    setError("");
    setDraft((prev) => ({ ...prev, [target.name]: target.value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!draft.title.trim()) {
      setError("Nhập tiêu đề deadline.");
      return;
    }
    if (!draft.dueDate) {
      setError("Chọn hạn hoàn thành.");
      return;
    }
    setPending(true);
    setError("");
    const cleanedSubtasks = subtasks
      .map((step) => ({
        ...(step.id ? { id: step.id } : {}),
        text: step.text.trim(),
        done: Boolean(step.done),
      }))
      .filter((step) => step.text.length > 0);
    const saved = await onSave(initialDeadline?.id ?? null, {
      ...draft,
      subtasks: cleanedSubtasks,
    });
    setPending(false);
    if (saved) onClose();
  };

  return (
    <Modal
      label={isEditing ? "Sửa deadline" : "Thêm deadline"}
      onClose={onClose}
    >
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa deadline" : "Thêm deadline mới"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu deadline"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tiêu đề
              <input
                autoFocus
                className={inputStyle}
                name="title"
                placeholder="Ví dụ: Nộp báo cáo, Thi cuối kỳ..."
                value={draft.title}
                onChange={change}
                required
              />
            </label>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Hạn nộp
              <input
                className={`${inputStyle} font-mono`}
                type="date"
                name="dueDate"
                value={draft.dueDate}
                onChange={change}
                required
              />
            </label>

            <div className="space-y-1.5">
              <span
                id="deadline-priority-label"
                className="block text-sm text-zinc-700 dark:text-zinc-300"
              >
                Độ ưu tiên
              </span>
              <div
                role="group"
                aria-labelledby="deadline-priority-label"
                className="flex flex-wrap gap-1.5"
              >
                {DEADLINE_PRIORITY_ORDER.map((key) => {
                  const active = draft.priority === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setError("");
                        setDraft((prev) => ({ ...prev, priority: key }));
                      }}
                      className={`min-h-8 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                          : "border-zinc-300 bg-zinc-50 text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                      }`}
                    >
                      {DEADLINE_PRIORITIES[key].label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <button
                type="button"
                aria-expanded={showDetails}
                onClick={() => setShowDetails((prev) => !prev)}
                className={disclosureChipClass(showDetails, hasDetails)}
              >
                <span>+ Môn &amp; Ghi chú</span>
              </button>
              <button
                type="button"
                aria-expanded={showSubtasks}
                onClick={() => setShowSubtasks((prev) => !prev)}
                className={disclosureChipClass(showSubtasks, hasSubtasks)}
              >
                <span>{subtasksChipLabel}</span>
              </button>
            </div>

            {showDetails && (
              <div className="space-y-2.5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
                <label className="block text-xs text-zinc-700 dark:text-zinc-300">
                  Môn / Nhóm (tùy chọn)
                  <input
                    className={inputStyle}
                    name="subject"
                    placeholder="Toán, Dự án..."
                    value={draft.subject || ""}
                    onChange={change}
                  />
                </label>

                <label className="block text-xs text-zinc-700 dark:text-zinc-300">
                  Ghi chú (tùy chọn)
                  <input
                    className={inputStyle}
                    name="note"
                    placeholder="Yêu cầu chi tiết..."
                    value={draft.note || ""}
                    onChange={change}
                  />
                </label>
              </div>
            )}

            {showSubtasks && (
              <div className="space-y-2 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Các bước con (tùy chọn)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSubtasks((prev) => [
                        ...prev,
                        {
                          _key: `new-${++nextStepKey.current}`,
                          text: "",
                          done: false,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2 py-1 text-xs font-semibold text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:text-zinc-200"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    Thêm bước
                  </button>
                </div>
                {subtasks.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Bấm &ldquo;Thêm bước&rdquo; để chia nhỏ deadline.
                  </p>
                ) : (
                  subtasks.map((step, idx) => (
                    <div key={step._key} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Bước ${idx + 1}`}
                        placeholder={`Bước ${idx + 1} (VD: Đọc tài liệu)`}
                        value={step.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          setError("");
                          setSubtasks((prev) =>
                            prev.map((row) =>
                              row._key === step._key
                                ? { ...row, text: val }
                                : row,
                            ),
                          );
                        }}
                        className="w-full min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        aria-label={`Xóa bước ${idx + 1}`}
                        onClick={() =>
                          setSubtasks((prev) =>
                            prev.filter((row) => row._key !== step._key),
                          )
                        }
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-300 text-rose-600 dark:border-zinc-700 dark:text-rose-300"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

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
                {isEditing ? "Cập nhật" : "Lưu deadline"}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function PlanCard({
  plan,
  dateKey,
  onToggle,
  onEdit,
  onDelete,
  animationDelay,
}) {
  const category = CATEGORIES[plan.category] || CATEGORIES.other;
  const completed = isPlanCompletedOn(plan, dateKey);
  const timeText = plan.startTime
    ? plan.endTime
      ? `${plan.startTime} – ${plan.endTime}`
      : plan.startTime
    : "Cả ngày";
  const repeatLabel =
    plan.repeat && plan.repeat !== "none"
      ? REPEAT_OPTIONS[plan.repeat] || ""
      : "";

  return (
    <li
      className="u213-row flex items-start gap-3 rounded-2xl border p-3"
      style={
        animationDelay === undefined
          ? undefined
          : { animationDelay: `${animationDelay}s` }
      }
    >
      <NeonCheckbox
        variant="button"
        checked={completed}
        onChange={() => onToggle(plan.id, dateKey)}
        label={`Đánh dấu ${plan.title}`}
        className="mt-0.5"
      />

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
          {repeatLabel && (
            <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
              <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
              {repeatLabel}
            </span>
          )}
        </div>

        <p
          className={`break-words text-sm font-semibold ${
            completed ? "u213-muted line-through" : "u213-ink"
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

function formatFocusMinutes(minutes) {
  const safe = Math.max(0, Math.round(minutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}p`;
  if (m === 0) return `${h}g`;
  return `${h}g ${m}p`;
}

function SessionPeriodList({ label, room, subjects, slots }) {
  const hasAny = subjects.some(Boolean);
  if (!hasAny) {
    return (
      <p className="text-xs u213-muted">
        {label} ({room}): (Nghỉ)
      </p>
    );
  }
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold uppercase tracking-wide u213-muted">
        {label} · {room}
      </p>
      <ul className="space-y-1">
        {slots.map((slot, index) => {
          const subject = subjects[index];
          return (
            <li
              key={`${label}-t${slot.period}`}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs ${
                subject ? "u213-row" : "border border-dashed u213-divider opacity-75"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 font-mono text-[11px] font-bold u213-muted">
                  Tiết {slot.period}
                </span>
                <span className={subject ? "font-semibold u213-ink" : "italic u213-muted"}>
                  {subject || "(Nghỉ)"}
                </span>
              </span>
              <span className="font-mono text-[11px] u213-muted">
                {slot.startTime} – {slot.endTime}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FixedDayPeriods({ dayKey }) {
  const config = FIXED_TIMETABLE_WEEK[dayKey];
  const hasSchool = Boolean(
    config && (config.morning.length > 0 || config.afternoon.length > 0),
  );
  const extra = config?.extra || [];

  if (!config || (!hasSchool && extra.length === 0)) {
    return (
      <p className="text-xs u213-muted">
        Cuối tuần · Nghỉ học.
      </p>
    );
  }
  return (
    <div className="space-y-2.5">
      {hasSchool && (
        <>
          <SessionPeriodList
            label="Sáng"
            room={FIXED_TIMETABLE_ROOMS.morning}
            subjects={config.morning}
            slots={FIXED_MORNING_SLOTS}
          />
          <SessionPeriodList
            label="Chiều"
            room={FIXED_TIMETABLE_ROOMS.afternoon}
            subjects={config.afternoon}
            slots={FIXED_AFTERNOON_SLOTS}
          />
        </>
      )}
      {extra.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wide u213-muted">
            Học thêm
          </p>
          <ul className="space-y-1">
            {extra.map((item) => (
              <li
                key={item.id}
                className="u213-row flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 font-mono text-[11px] font-bold u213-muted">
                    {item.startTime >= "18:00" ? "Tối" : "Chiều"}
                  </span>
                  <span className="font-semibold u213-ink">{item.subject}</span>
                </span>
                <span className="font-mono text-[11px] u213-muted">
                  {item.startTime} – {item.endTime}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function ScheduleTab({
  subTabTarget,
  todayKey,
  plans = [],
  deadlines = [],
  timetable = {},
  dailyLogs = {},
  reminderLeadMinutes = 15,
  onSavePlan,
  onTogglePlan,
  onDeletePlan,
  onSaveDeadline,
  onToggleDeadline,
  onToggleDeadlineSubtask,
  onDeleteDeadline,
  onCreateSpacedReview,
}) {
  const [pickedDate, setPickedDate] = useState(null);
  const [calendarView, setCalendarView] = useState("week");
  const [timetableView, setTimetableView] = useState("day");
  const [pickedMonth, setPickedMonth] = useState(null);
  const [modalState, setModalState] = useState(null); // null | { plan: object | null }
  const [deadlineModalState, setDeadlineModalState] = useState(null); // null | { deadline: object | null }

  const selectedDate = pickedDate ?? todayKey;
  const activeMonthKey = pickedMonth ?? selectedDate.slice(0, 7);
  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);
  const monthGrid = useMemo(
    () => getMonthGridDays(activeMonthKey),
    [activeMonthKey],
  );
  const dateRangeStart = addDaysToKey(
    todayKey,
    Math.floor(diffDaysBetweenKeys(todayKey, selectedDate) / 7) * 7,
  );
  const planningDays = Array.from({ length: 7 }, (_, index) =>
    addDaysToKey(dateRangeStart, index),
  );

  function setSelectedDate(date) {
    setPickedDate(date === todayKey ? null : date);
    setPickedMonth(null);
  }

  const dayPlans = useMemo(
    () => getPlansForDate(plans, selectedDate),
    [plans, selectedDate],
  );

  const completedCount = dayPlans.filter((plan) =>
    isPlanCompletedOn(plan, selectedDate),
  ).length;

  const weekdayKey =
    TIMETABLE_DAYS[(parseDateKey(selectedDate).getDay() + 6) % 7];
  const todayWeekdayKey =
    TIMETABLE_DAYS[(parseDateKey(todayKey).getDay() + 6) % 7];

  const deadlineFocusMinutes = useMemo(() => {
    const totals = new Map();
    for (const log of Object.values(dailyLogs || {})) {
      for (const session of log?.focusSessions || []) {
        if (!session.deadlineId) continue;
        totals.set(
          session.deadlineId,
          (totals.get(session.deadlineId) ?? 0) + (session.minutes || 0),
        );
      }
    }
    return totals;
  }, [dailyLogs]);

  const upcomingGroups = useMemo(() => {
    const upcomingDates = new Set();
    for (const plan of plans) {
      const nextDate = findNextOccurrenceDate(plan, todayKey);
      if (nextDate) upcomingDates.add(nextDate);
    }
    const sortedDates = [...upcomingDates].sort((a, b) => a.localeCompare(b));
    return sortedDates
      .map((date) => ({
        date,
        items: getPlansForDate(plans, date),
      }))
      .filter((group) => group.items.length > 0);
  }, [plans, todayKey]);

  const sortedDeadlines = useMemo(() => {
    return [...deadlines].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      const rankA = DEADLINE_PRIORITIES[a.priority]?.rank ?? 1;
      const rankB = DEADLINE_PRIORITIES[b.priority]?.rank ?? 1;
      if (rankA !== rankB) return rankA - rankB;
      return a.title.localeCompare(b.title);
    });
  }, [deadlines]);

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
  const exportableCount = getExportablePlans(plans).length;

  const dayContent = (
    <>
      <section
        aria-label={
          calendarView === "month"
            ? "Chọn ngày trong tháng"
            : "Chọn ngày trong tuần"
        }
        className="space-y-3 u213-section"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {calendarView === "week" ? (
                <>
                  <button
                    type="button"
                    aria-label="Tuần trước"
                    onClick={() => setSelectedDate(addDaysToKey(selectedDate, -7))}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl u213-control"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Tuần sau"
                    onClick={() => setSelectedDate(addDaysToKey(selectedDate, 7))}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl u213-control"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label="Tháng trước"
                    onClick={() =>
                      setPickedMonth(shiftMonthKey(activeMonthKey, -1))
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl u213-control"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Tháng sau"
                    onClick={() =>
                      setPickedMonth(shiftMonthKey(activeMonthKey, 1))
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl u213-control"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
              {(selectedDate !== todayKey ||
                (calendarView === "month" &&
                  activeMonthKey !== todayKey.slice(0, 7))) && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayKey)}
                  className="u213-control rounded-xl px-2.5 py-1 text-xs font-semibold"
                >
                  Hôm nay
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Chế độ xem lịch"
              className="inline-flex shrink-0 rounded-xl border u213-divider p-0.5"
            >
              {[
                ["week", "Tuần"],
                ["month", "Tháng"],
              ].map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={calendarView === mode}
                  onClick={() => {
                    setPickedMonth(null);
                    setCalendarView(mode);
                  }}
                  className={`min-h-7 rounded-lg px-2.5 text-xs font-bold ${
                    calendarView === mode
                      ? "bg-violet-600 text-white dark:bg-violet-500"
                      : "u213-muted"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 text-xs u213-muted">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chọn ngày</span>
            </span>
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

        {calendarView === "week" ? (
          <div className="grid grid-cols-7 gap-1">
            {planningDays.map((dayKey, index) => {
              const dateObj = parseDateKey(dayKey);
              const isSelected = dayKey === selectedDate;
              const isToday = dayKey === todayKey;
              const count = getPlansForDate(plans, dayKey).length;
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
                  <span className="text-[11px]">{getWeekdayShort(dayKey)}</span>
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
        ) : (
          <div className="space-y-2">
            <p
              className="text-center text-sm font-bold u213-ink"
              aria-live="polite"
            >
              Tháng {monthGrid.month}, {monthGrid.year}
            </p>
            <div
              className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold u213-muted"
              aria-hidden="true"
            >
              {WEEKDAY_SHORT.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthGrid.cells.map((dayKey, idx) => {
                if (!dayKey) {
                  return <span key={`empty-${idx}`} aria-hidden="true" />;
                }
                const dateObj = parseDateKey(dayKey);
                const isSelected = dayKey === selectedDate;
                const isToday = dayKey === todayKey;
                const count = getPlansForDate(plans, dayKey).length;
                return (
                  <button
                    key={dayKey}
                    type="button"
                    onClick={() => setSelectedDate(dayKey)}
                    aria-pressed={isSelected}
                    aria-current={isToday ? "date" : undefined}
                    aria-label={`${fullDateFormat.format(dateObj)}${count ? `, ${count} kế hoạch` : ""}`}
                    className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-0.5 py-1 text-xs transition-colors ${
                      isSelected
                        ? "border-transparent bg-violet-600 font-bold text-white dark:bg-violet-400 dark:text-zinc-950"
                        : isToday
                          ? "border-violet-500/70 bg-violet-500/10 font-bold text-violet-700 dark:border-violet-400/70 dark:text-violet-300"
                          : "u213-row u213-ink border-transparent hover:border-violet-500/50"
                    }`}
                  >
                    <span className="font-mono leading-none">
                      {dateObj.getDate()}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-3.5 min-w-[14px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold leading-none ${
                        count === 0
                          ? "opacity-0"
                          : isSelected
                            ? "bg-white/25 text-white dark:bg-zinc-950/20 dark:text-zinc-950"
                            : "bg-violet-600 text-white dark:bg-violet-400 dark:text-zinc-950"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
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
                dateKey={selectedDate}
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

  const deadlinesContent = (
    <section
      aria-label="Danh sách bài tập và deadline"
      className="u213-section space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold u213-muted">
          {deadlines.filter((item) => !item.completed).length} việc chưa hoàn
          thành
        </p>
        <button
          type="button"
          onClick={() => setDeadlineModalState({ deadline: null })}
          className="u213-control inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Thêm deadline
        </button>
      </div>

      {sortedDeadlines.length ? (
        <ul className="space-y-2">
          {sortedDeadlines.map((item) => {
            const diff = diffDaysBetweenKeys(todayKey, item.dueDate);
            const priorityMeta =
              DEADLINE_PRIORITIES[item.priority] || DEADLINE_PRIORITIES.medium;
            const statusText = item.completed
              ? "Đã hoàn thành"
              : diff < 0
                ? `Quá hạn ${-diff} ngày`
                : diff === 0
                  ? "Hôm nay"
                  : `Còn ${diff} ngày`;

            return (
              <li
                key={item.id}
                className="u213-row flex items-start gap-3 rounded-2xl border p-3"
              >
                <NeonCheckbox
                  variant="button"
                  checked={item.completed}
                  onChange={() => onToggleDeadline?.(item.id)}
                  label={`Đánh dấu ${item.title}`}
                  className="mt-0.5"
                />

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityMeta.badge}`}
                    >
                      {priorityMeta.label}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        !item.completed && diff < 0
                          ? "text-rose-600 dark:text-rose-300"
                          : "u213-muted"
                      }`}
                    >
                      {shortDateFormat.format(parseDateKey(item.dueDate))} ·{" "}
                      {statusText}
                    </span>
                  </div>

                  <p
                    className={`break-words text-sm font-semibold ${
                      item.completed ? "u213-muted line-through" : "u213-ink"
                    }`}
                  >
                    {item.title}
                  </p>

                  {item.subject && (
                    <p className="text-xs font-medium u213-muted">
                      Môn/Nhóm: {item.subject}
                    </p>
                  )}

                  {item.note && (
                    <p className="break-words text-xs u213-muted">{item.note}</p>
                  )}

                  {(item.subtasks?.length || 0) > 0 && (() => {
                    const subtasks = item.subtasks;
                    const doneSubtasks = subtasks.filter((s) => s.done).length;
                    const subtaskPct = Math.round(
                      (100 * doneSubtasks) / subtasks.length,
                    );
                    return (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold u213-muted">
                          <span>Tiến độ bước</span>
                          <span className="font-mono">
                            {doneSubtasks}/{subtasks.length} bước
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-violet-500 transition-all dark:bg-violet-400"
                            style={{ width: `${subtaskPct}%` }}
                          />
                        </div>
                        <ul className="space-y-1">
                          {subtasks.map((step) => (
                            <li key={step.id}>
                              <label className="flex min-h-8 cursor-pointer items-center gap-2 text-xs">
                                <NeonCheckbox
                                  checked={step.done}
                                  onChange={() =>
                                    onToggleDeadlineSubtask?.(item.id, step.id)
                                  }
                                  label={`Đánh dấu bước ${step.text}`}
                                />
                                <span
                                  className={`min-w-0 break-words ${
                                    step.done
                                      ? "u213-muted line-through"
                                      : "u213-ink"
                                  }`}
                                >
                                  {step.text}
                                </span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {(deadlineFocusMinutes.get(item.id) || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700 dark:text-violet-300">
                        <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                        Đã học {formatFocusMinutes(deadlineFocusMinutes.get(item.id))}
                      </span>
                    )}
                    {!item.completed && onCreateSpacedReview && (
                      <button
                        type="button"
                        onClick={() =>
                          onCreateSpacedReview(item.title, todayKey, "study")
                        }
                        className="u213-control inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300"
                      >
                        <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                        Ôn 1-3-7-14
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Sửa ${item.title}`}
                    onClick={() => setDeadlineModalState({ deadline: item })}
                    className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-xl"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa ${item.title}`}
                    onClick={() => onDeleteDeadline?.(item.id)}
                    className="u213-control u213-delete inline-flex h-8 w-8 items-center justify-center rounded-xl"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed u213-divider p-6 text-center">
          <p className="text-sm u213-muted">Chưa có deadline nào.</p>
        </div>
      )}
    </section>
  );

  const timetableContent = (
    <section
      aria-labelledby="fixed-timetable-heading"
      className="space-y-3 u213-section"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 id="fixed-timetable-heading" className="text-sm font-bold u213-ink">
            Thời khóa biểu · {FIXED_TIMETABLE_CLASS}
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/12 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
            Cố định
          </span>
        </div>

        <div
          role="group"
          aria-label="Chế độ xem thời khóa biểu"
          className="inline-flex shrink-0 rounded-xl border u213-divider p-0.5"
        >
          {[
            ["day", "Theo ngày"],
            ["week", "Cả tuần"],
          ].map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={timetableView === mode}
              onClick={() => setTimetableView(mode)}
              className={`min-h-7 rounded-lg px-2.5 text-xs font-bold ${
                timetableView === mode
                  ? "bg-violet-600 text-white dark:bg-violet-500"
                  : "u213-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {timetableView === "day" ? (
        <>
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

          <div className="space-y-2 border-t u213-divider pt-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold u213-ink">
                {FIXED_TIMETABLE_WEEK[weekdayKey]?.label || WEEKDAY_SHORT[(parseDateKey(selectedDate).getDay() + 6) % 7]}
              </p>
              <span className="font-mono text-xs u213-muted">
                {shortDateFormat.format(parseDateKey(selectedDate))}
              </span>
            </div>
            <FixedDayPeriods dayKey={weekdayKey} />
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <div className="u213-row space-y-1 rounded-2xl border p-3 text-[11px] u213-muted">
            <p className="font-bold u213-ink">Khung giờ học cố định (45p/tiết)</p>
            <p>
              <strong className="u213-ink">Sáng ({FIXED_TIMETABLE_ROOMS.morning}):</strong>{" "}
              07:30 · Tiết 1→2 nghỉ 15p, còn lại nghỉ 10p
            </p>
            <p>
              <strong className="u213-ink">Chiều ({FIXED_TIMETABLE_ROOMS.afternoon}):</strong>{" "}
              13:30 · Tiết 2→3 nghỉ 15p, còn lại nghỉ 10p
            </p>
            <p>
              <strong className="u213-ink">Học thêm (90p/buổi):</strong>{" "}
              T2 20:00 IELTS · T5 14:15 Toán, 20:00 Vật Lý · T6 18:00 IELTS · T7 15:00 Lý, 18:00 Toán
            </p>
          </div>

          <div className="space-y-2.5">
            {TIMETABLE_DAYS.filter(
              (dayKey) => dayKey !== "sun" || (timetable[dayKey]?.length ?? 0) > 0,
            ).map((dayKey) => {
              const info = FIXED_TIMETABLE_WEEK[dayKey];
              const count = timetable[dayKey]?.length ?? 0;
              return (
                <article
                  key={dayKey}
                  className="space-y-2 rounded-2xl border u213-divider p-3"
                >
                  <div className="flex items-center justify-between gap-2 border-b u213-divider pb-1.5">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-xs font-bold u213-ink">{info.label}</h3>
                      {dayKey === todayWeekdayKey && (
                        <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                          Hôm nay
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] u213-muted">
                      {count} tiết
                    </span>
                  </div>
                  <FixedDayPeriods dayKey={dayKey} />
                </article>
              );
            })}
          </div>
        </div>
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
          onClick={() =>
            downloadScheduleIcs(plans, undefined, reminderLeadMinutes)
          }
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
                  key={`${plan.id}-${group.date}`}
                  animationDelay={0.1 + Math.min(index, 6) * 0.12}
                  plan={plan}
                  dateKey={group.date}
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
        key={subTabTarget?.request}
        initialTabKey={subTabTarget?.key}
        tabListLabel="Chế độ xem lịch trình"
        paused={Boolean(modalState || deadlineModalState)}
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
            key: "deadlines",
            label: "Deadline",
            icon: Flag,
            content: deadlinesContent,
          },
          {
            key: "upcoming",
            label: `Sắp tới (${upcomingCount})`,
            icon: FileText,
            content: upcomingContent,
          },
          {
            key: "timetable",
            label: "TKB",
            icon: BarChart3,
            content: timetableContent,
          },
        ]}
      />
      {modalState && (
        <PlanModal
          initialPlan={modalState.plan}
          defaultDate={selectedDate}
          todayKey={todayKey}
          timetable={timetable}
          onSave={onSavePlan}
          onClose={() => setModalState(null)}
        />
      )}
      {deadlineModalState && (
        <DeadlineModal
          initialDeadline={deadlineModalState.deadline}
          defaultDate={selectedDate}
          onSave={onSaveDeadline}
          onClose={() => setDeadlineModalState(null)}
        />
      )}
    </div>
  );
}
