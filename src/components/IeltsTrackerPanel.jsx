import { useMemo, useState } from "react";
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  GraduationCap,
  Pencil,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { diffDaysBetweenKeys, formatDisplayDate } from "../utils/dateUtils.js";
import {
  IELTS_SKILLS,
  computeIeltsStats,
  getIeltsMonthGrid,
} from "../utils/ieltsStats.js";
import Modal from "./Modal.jsx";

const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const BAND_OPTIONS = [4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9];
const IELTS_SKILL_MAP = new Map(IELTS_SKILLS.map((skill) => [skill.id, skill]));

function shiftMonthKey(monthKey, delta) {
  const [year, month] = monthKey.split("-").map(Number);
  const shifted = new Date(year, month - 1 + delta, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`;
}

export function toggleSkillSelection(current, skillId) {
  return current.includes(skillId)
    ? current.filter((id) => id !== skillId)
    : [...current, skillId];
}

export function IeltsSkillChips({
  selectedSkills,
  onToggle,
  disabled = false,
  variant = "u213",
}) {
  const inactiveClass =
    variant === "home"
      ? "border-zinc-300/80 bg-white text-zinc-700 hover:border-blue-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
      : "u213-control";
  const activeClass =
    variant === "home"
      ? "text-zinc-900 dark:text-zinc-100"
      : "u213-ink";

  return (
    <div
      role="group"
      aria-label="Kỹ năng IELTS"
      className="flex flex-wrap gap-1.5"
    >
      {IELTS_SKILLS.map((skill) => {
        const active = selectedSkills.includes(skill.id);
        return (
          <button
            key={skill.id}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onToggle(skill.id)}
            style={
              active
                ? {
                    borderColor: skill.color,
                    backgroundColor: `${skill.color}20`,
                  }
                : undefined
            }
            className={`inline-flex min-h-8 min-w-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
              active ? activeClass : inactiveClass
            }`}
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: skill.color }}
            />
            <span>{skill.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function IeltsGoalModal({
  initialWeeklyGoal,
  initialTargetBand,
  initialExamDate,
  onSave,
  onClose,
}) {
  const [weeklyGoal, setWeeklyGoal] = useState(String(initialWeeklyGoal));
  const [targetBand, setTargetBand] = useState(String(initialTargetBand));
  const [examDate, setExamDate] = useState(initialExamDate || "");
  const [pending, setPending] = useState(false);

  const bandOptions =
    initialTargetBand === 4 ? [4, ...BAND_OPTIONS] : BAND_OPTIONS;

  const submit = async (event) => {
    event.preventDefault();
    setPending(true);
    try {
      const ok = await onSave?.({
        ieltsWeeklyGoal: Number(weeklyGoal),
        ieltsTargetBand: Number(targetBand),
        ieltsExamDate: examDate ? examDate : null,
      });
      if (ok !== false) onClose();
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal label="Sửa mục tiêu IELTS" onClose={onClose} centered>
      <div className="w-full max-w-sm space-y-4 rounded-3xl border border-zinc-200 bg-white p-5 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">Mục tiêu IELTS</h2>
          <button
            type="button"
            aria-label="Đóng sửa mục tiêu IELTS"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset disabled={pending} className="space-y-3">
            <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Số ngày học mỗi tuần
              <select
                aria-label="Mục tiêu tuần IELTS"
                value={weeklyGoal}
                onChange={(e) => setWeeklyGoal(e.target.value)}
                className="mt-1 w-full rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((days) => (
                  <option key={days} value={String(days)}>
                    {days} ngày / tuần
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Band mục tiêu
              <select
                aria-label="Band mục tiêu IELTS"
                value={targetBand}
                onChange={(e) => setTargetBand(e.target.value)}
                className="mt-1 w-full rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {bandOptions.map((band) => (
                  <option key={band} value={String(band)}>
                    Band {band.toFixed(1)}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                Ngày thi dự kiến
                <input
                  type="date"
                  aria-label="Ngày thi IELTS"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="mt-1 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </label>
              {examDate && (
                <button
                  type="button"
                  onClick={() => setExamDate("")}
                  className="text-xs font-semibold text-rose-600 hover:underline dark:text-rose-300"
                >
                  Xóa ngày thi
                </button>
              )}
            </div>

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
                Lưu mục tiêu
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function IeltsDayEditor({
  activeDate,
  todayKey,
  selectedLog,
  onSelectToday,
  onSave,
  onDelete,
}) {
  const [skills, setSkills] = useState(() => selectedLog?.skills ?? []);
  const [note, setNote] = useState(() => selectedLog?.note ?? "");
  const [pending, setPending] = useState(false);

  const isToday = activeDate === todayKey;

  const submit = async (event) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      await onSave?.(activeDate, { skills, note });
    } finally {
      setPending(false);
    }
  };

  const remove = async () => {
    if (pending) return;
    setPending(true);
    try {
      await onDelete?.(activeDate);
    } finally {
      setPending(false);
    }
  };

  return (
    <section
      aria-labelledby="ielts-checkin-heading"
      className="u213-row min-w-0 space-y-2.5 rounded-2xl border p-3"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <h2 id="ielts-checkin-heading" className="text-xs font-bold u213-ink">
            {isToday
              ? `Hôm nay (${formatDisplayDate(activeDate, true)})`
              : `Ngày ${formatDisplayDate(activeDate, true)}`}
          </h2>
          {selectedLog?.source === "auto" && (
            <span className="rounded-full border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
              Tự động ghi nhận
            </span>
          )}
        </div>
        {!isToday && (
          <button
            type="button"
            onClick={onSelectToday}
            className="text-xs font-semibold text-violet-700 hover:underline dark:text-violet-300"
          >
            Về hôm nay
          </button>
        )}
      </div>

      <form onSubmit={submit} className="space-y-2.5">
        <IeltsSkillChips
          selectedSkills={skills}
          onToggle={(skillId) =>
            setSkills((prev) => toggleSkillSelection(prev, skillId))
          }
          disabled={pending}
        />

        <input
          type="text"
          aria-label="Ghi chú buổi học IELTS"
          placeholder="VD: 1 đề Reading + Task 1..."
          maxLength={240}
          disabled={pending}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="u213-control w-full min-w-0 rounded-xl px-3 py-2 text-xs"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={pending}
            className="u213-add min-h-9 flex-1 justify-center px-3 text-xs disabled:opacity-60"
          >
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {selectedLog ? "Cập nhật" : "Đánh dấu đã học"}
          </button>
          {selectedLog && (
            <button
              type="button"
              disabled={pending}
              onClick={remove}
              className="u213-control u213-delete inline-flex min-h-9 items-center gap-1 rounded-xl px-3 text-xs font-semibold disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Bỏ đánh dấu
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

/**
 * IELTS daily study tracker, monthly streak calendar, target editor, and 30-day skill balance.
 */
export default function IeltsTrackerPanel({
  dailyLogs = {},
  settings = {},
  todayKey,
  onSaveIeltsLog,
  onDeleteIeltsLog,
  onUpdateSettings,
}) {
  const weeklyGoalSetting = settings?.ieltsWeeklyGoal ?? 5;
  const targetBandSetting = settings?.ieltsTargetBand ?? 6.5;
  const examDateSetting = settings?.ieltsExamDate ?? null;

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [monthKey, setMonthKey] = useState(() => todayKey.slice(0, 7));
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  const activeDate = selectedDate > todayKey ? todayKey : selectedDate;
  const currentMonthKey = todayKey.slice(0, 7);
  const selectedLog = dailyLogs?.[activeDate]?.ielts ?? null;

  const stats = useMemo(
    () => computeIeltsStats(dailyLogs, todayKey, weeklyGoalSetting),
    [dailyLogs, todayKey, weeklyGoalSetting],
  );

  const monthGrid = useMemo(
    () => getIeltsMonthGrid(dailyLogs, monthKey),
    [dailyLogs, monthKey],
  );

  const weekProgressPct = Math.min(
    100,
    Math.round((100 * stats.thisWeekCount) / stats.weeklyGoal),
  );

  let examCountdownText = "Chưa đặt ngày thi";
  if (examDateSetting) {
    const daysLeft = diffDaysBetweenKeys(todayKey, examDateSetting);
    if (daysLeft > 0) examCountdownText = `Còn ${daysLeft} ngày`;
    else if (daysLeft === 0) examCountdownText = "Thi hôm nay";
    else examCountdownText = `Đã qua ${Math.abs(daysLeft)} ngày`;
  }

  const maxSkillCount = Math.max(
    1,
    ...IELTS_SKILLS.map((skill) => stats.skillCounts30d?.[skill.id] ?? 0),
  );

  const editorKey = `${activeDate}|${
    selectedLog
      ? `${selectedLog.source}|${selectedLog.skills.join(",")}|${selectedLog.note}`
      : "none"
  }`;

  return (
    <div className="space-y-3.5 u213-section">
      <section aria-label="Tổng quan mục tiêu IELTS" className="min-w-0 space-y-2">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold u213-ink">
            <GraduationCap
              className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300"
              aria-hidden="true"
            />
            <span className="truncate">Tiến độ IELTS</span>
          </span>
          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="u213-control inline-flex min-h-8 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
          >
            <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
            Sửa mục tiêu
          </button>
        </div>

        <div className="grid min-w-0 grid-cols-3 gap-2">
          <div className="u213-row min-w-0 rounded-2xl border p-2.5">
            <p className="flex items-center gap-1 text-[10px] font-bold u213-muted">
              <Flame
                className="h-3 w-3 shrink-0 text-amber-500"
                aria-hidden="true"
              />
              <span className="truncate">Chuỗi IELTS</span>
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold u213-ink">
              {stats.currentStreak} ngày
            </p>
            <p className="mt-0.5 truncate text-[10px] u213-muted">
              Kỷ lục {stats.longestStreak}
            </p>
          </div>

          <div className="u213-row min-w-0 rounded-2xl border p-2.5">
            <p className="truncate text-[10px] font-bold u213-muted">Tuần này</p>
            <p className="mt-1 font-mono text-sm font-extrabold u213-ink">
              {stats.thisWeekCount}/{stats.weeklyGoal} ngày
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className={`h-full rounded-full transition-all ${
                  stats.thisWeekCount >= stats.weeklyGoal
                    ? "bg-emerald-500"
                    : "bg-sky-500"
                }`}
                style={{ width: `${weekProgressPct}%` }}
              />
            </div>
          </div>

          <div className="u213-row min-w-0 rounded-2xl border p-2.5">
            <p className="flex items-center gap-1 text-[10px] font-bold u213-muted">
              <Target
                className="h-3 w-3 shrink-0 text-violet-500"
                aria-hidden="true"
              />
              <span className="truncate">Mục tiêu</span>
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold u213-ink">
              Band {Number(targetBandSetting).toFixed(1)}
            </p>
            <p className="mt-0.5 break-words text-[10px] u213-muted">
              {examCountdownText}
            </p>
          </div>
        </div>
      </section>

      <IeltsDayEditor
        key={editorKey}
        activeDate={activeDate}
        todayKey={todayKey}
        selectedLog={selectedLog}
        onSelectToday={() => {
          setSelectedDate(todayKey);
          setMonthKey(currentMonthKey);
        }}
        onSave={onSaveIeltsLog}
        onDelete={onDeleteIeltsLog}
      />

      <section
        aria-label="Lịch học IELTS theo tháng"
        className="min-w-0 space-y-2 border-t u213-divider pt-3"
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Calendar
              className="h-3.5 w-3.5 shrink-0 u213-muted"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold u213-ink">
                Tháng {String(monthGrid.month).padStart(2, "0")},{" "}
                {monthGrid.year}
              </p>
              <p className="text-[11px] u213-muted">
                {monthGrid.studiedCount} ngày đã học
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setMonthKey(currentMonthKey)}
              className="u213-control min-h-8 rounded-xl px-2 text-[11px] font-semibold"
            >
              Tháng này
            </button>
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-xl"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
              className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-xl"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          className="grid min-w-0 grid-cols-7 gap-1 text-center text-[11px] font-bold u213-muted"
          aria-hidden="true"
        >
          {WEEKDAY_LABELS.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>

        <div className="grid min-w-0 grid-cols-7 gap-1">
          {monthGrid.cells.map((cell, idx) => {
            if (!cell) {
              return <span key={`empty-${idx}`} aria-hidden="true" />;
            }
            const { dateKey, dayNumber, ielts } = cell;
            const isFuture = dateKey > todayKey;
            const isToday = dateKey === todayKey;
            const isSelected = dateKey === activeDate;
            const isStudied = Boolean(ielts);

            return (
              <button
                key={dateKey}
                type="button"
                disabled={isFuture}
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                aria-label={`${formatDisplayDate(dateKey)}${isStudied ? ", đã học IELTS" : ""}`}
                onClick={() => setSelectedDate(dateKey)}
                className={`flex min-h-[42px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-0.5 py-1 text-xs transition-colors ${
                  isStudied
                    ? isToday
                      ? "border-emerald-600 bg-emerald-500/20 font-extrabold text-emerald-900 dark:border-emerald-300 dark:bg-emerald-500/25 dark:text-emerald-100"
                      : "border-emerald-500/45 bg-emerald-500/15 font-bold text-emerald-900 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-100"
                    : isToday
                      ? "u213-row border-sky-500 font-extrabold u213-ink dark:border-sky-400"
                      : "u213-row border-transparent u213-ink hover:border-violet-500/45"
                } ${
                  isSelected
                    ? "ring-2 ring-violet-500 ring-offset-1 dark:ring-violet-400 dark:ring-offset-zinc-900"
                    : ""
                } ${isFuture ? "cursor-not-allowed opacity-40" : ""}`}
              >
                <span className="font-mono leading-none">{dayNumber}</span>
                <span
                  aria-hidden="true"
                  className="flex h-2 items-center justify-center gap-[1.5px]"
                >
                  {isStudied &&
                    (ielts.skills?.length > 0 ? (
                      ielts.skills.map((skillId) => {
                        const skill = IELTS_SKILL_MAP.get(skillId);
                        return (
                          <span
                            key={skillId}
                            className="h-1 w-1 rounded-full"
                            style={{ backgroundColor: skill?.color || "#10B981" }}
                          />
                        );
                      })
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                    ))}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section
        aria-label="Cân bằng kỹ năng IELTS 30 ngày"
        className="min-w-0 space-y-2 border-t u213-divider pt-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold u213-ink">
            Cân bằng kỹ năng 30 ngày
          </h3>
          <span className="font-mono text-[11px] u213-muted">
            {stats.last30DaysCount} ngày học
          </span>
        </div>

        <ul className="space-y-1.5">
          {IELTS_SKILLS.map((skill) => {
            const count = stats.skillCounts30d?.[skill.id] ?? 0;
            const pct =
              count > 0 ? Math.round((100 * count) / maxSkillCount) : 0;
            return (
              <li key={skill.id} className="min-w-0 space-y-1 text-xs">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 font-semibold u213-ink">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: skill.color }}
                    />
                    <span className="truncate">{skill.label}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] u213-muted">
                    {count} buổi
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: skill.color }}
                  />
                </div>
              </li>
            );
          })}
        </ul>

        {stats.neglectedSkills.length > 0 && (
          <p
            role="status"
            className="rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-400/35 dark:text-amber-200"
          >
            Lâu chưa luyện:{" "}
            <span className="font-semibold">
              {stats.neglectedSkills
                .map(
                  ({ label, daysSince }) =>
                    `${label} (${daysSince === null ? "chưa ghi" : `${daysSince} ngày`})`,
                )
                .join(", ")}
            </span>
          </p>
        )}
      </section>

      {goalModalOpen && (
        <IeltsGoalModal
          initialWeeklyGoal={weeklyGoalSetting}
          initialTargetBand={targetBandSetting}
          initialExamDate={examDateSetting}
          onSave={onUpdateSettings}
          onClose={() => setGoalModalOpen(false)}
        />
      )}
    </div>
  );
}
