import { useState } from "react";
import { CalendarDays, Pencil, Plus, Trash2, X } from "lucide-react";
import { TIMETABLE_DAYS } from "../utils/seedData.js";
import Modal from "./Modal.jsx";

const dayLabels = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const sortLessons = (lessons) =>
  [...lessons].sort((a, b) => a.startTime.localeCompare(b.startTime));
const blankLesson = { subject: "", startTime: "", endTime: "", note: "" };
const inputStyle =
  "mt-1 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";
const smallButton =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-violet-400/60";

function TimetableEditor({ initialDay, timetable, onSave, onDelete, onClose }) {
  const [day, setDay] = useState(initialDay);
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const save = async (event) => {
    event.preventDefault();
    if (!draft.subject.trim() || draft.startTime >= draft.endTime) {
      setError("Nhập tên môn và chọn giờ kết thúc sau giờ bắt đầu.");
      return;
    }
    setPending(true);
    setError("");
    const saved = await onSave(day, draft.id, draft);
    if (saved) setDraft(null);
    setPending(false);
  };
  const remove = async (id) => {
    setPending(true);
    if ((await onDelete(day, id)) && draft?.id === id) setDraft(null);
    setPending(false);
  };
  const change = ({ target }) => {
    setError("");
    setDraft((previous) => ({ ...previous, [target.name]: target.value }));
  };

  return (
    <Modal label="Sửa lịch học" onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Sửa lịch học</h2>
          <button
            type="button"
            aria-label="Đóng lịch học"
            className={smallButton}
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1 text-sm text-zinc-700 dark:text-zinc-300">
            Chọn thứ
            <select
              className={inputStyle}
              value={day}
              disabled={pending}
              onChange={(event) => {
                setDay(event.target.value);
                setDraft(null);
                setError("");
              }}
            >
              {TIMETABLE_DAYS.map((key, index) => (
                <option key={key} value={key}>
                  {dayLabels[index]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={smallButton}
            disabled={pending}
            onClick={() => {
              setDraft(blankLesson);
              setError("");
            }}
          >
            <Plus className="h-4 w-4" /> Thêm môn
          </button>
        </div>
        {draft && (
          <form
            className="space-y-3 rounded-2xl border border-violet-500/30 p-3"
            onSubmit={save}
          >
            <fieldset className="space-y-3" disabled={pending}>
              <label className="block text-sm text-zinc-700 dark:text-zinc-300">
                Tên môn
                <input
                  className={inputStyle}
                  name="subject"
                  value={draft.subject}
                  onChange={change}
                  required
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                  Bắt đầu
                  <input
                    className={`${inputStyle} font-mono`}
                    type="time"
                    name="startTime"
                    value={draft.startTime}
                    onChange={change}
                    required
                  />
                </label>
                <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                  Kết thúc
                  <input
                    className={`${inputStyle} font-mono`}
                    type="time"
                    name="endTime"
                    value={draft.endTime}
                    onChange={change}
                    required
                  />
                </label>
              </div>
              <label className="block text-sm text-zinc-700 dark:text-zinc-300">
                Ghi chú
                <input
                  className={inputStyle}
                  name="note"
                  value={draft.note}
                  onChange={change}
                />
              </label>
              {error && (
                <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className={smallButton}
                  onClick={() => setDraft(null)}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-600"
                >
                  Lưu môn
                </button>
              </div>
            </fieldset>
          </form>
        )}
        {timetable[day].length ? (
          <ul className="space-y-2">
            {sortLessons(timetable[day]).map((lesson) => (
              <li
                key={lesson.id}
                className="flex items-center gap-2 rounded-xl bg-zinc-100 p-2 dark:bg-zinc-800/70"
              >
                <div className="min-w-0 flex-1 break-words pl-1">
                  <p className="text-sm font-semibold">{lesson.subject}</p>
                  <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                    {lesson.startTime} – {lesson.endTime}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Sửa ${lesson.subject}`}
                  className={smallButton}
                  disabled={pending}
                  onClick={() => {
                    setDraft(lesson);
                    setError("");
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Xóa ${lesson.subject}`}
                  className={`${smallButton} text-rose-600 dark:text-rose-300`}
                  disabled={pending}
                  onClick={() => remove(lesson.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Chưa có môn học.
          </p>
        )}
      </div>
    </Modal>
  );
}

export default function TimetableCard({
  now,
  time,
  timetable,
  onSave,
  onDelete,
}) {
  const [editing, setEditing] = useState(false);
  const day = TIMETABLE_DAYS[(now.getDay() + 6) % 7];
  const lessons = sortLessons(timetable[day]);
  const active = lessons.find(
    (lesson) => lesson.startTime <= time && time < lesson.endTime,
  );
  const next = active ?? lessons.find((lesson) => time < lesson.startTime);

  return (
    <section
      className={`rounded-3xl border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 ${
        lessons.length ? "p-4" : "px-4 py-2.5"
      }`}
      aria-labelledby="timetable-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="timetable-heading"
          className="flex min-w-0 items-center gap-2 text-[13px] font-bold min-[380px]:text-sm"
        >
          <CalendarDays
            className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">
            {lessons.length
              ? "Thời khóa biểu hôm nay"
              : "Thời khóa biểu hôm nay · Nghỉ học"}
          </span>
        </h2>
        <button
          type="button"
          className={smallButton}
          onClick={() => setEditing(true)}
        >
          Sửa lịch
        </button>
      </div>
      {lessons.length > 0 && (
        <ul className="mt-3 space-y-2">
          {lessons.map((lesson) => (
            <li
              key={lesson.id}
              className={`rounded-xl border px-3 py-2.5 ${
                lesson === next
                  ? "border-violet-500/40 bg-violet-50 dark:border-violet-400/40 dark:bg-violet-500/10"
                  : "border-transparent bg-zinc-100 dark:bg-zinc-800/60"
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <p className="min-w-0 break-words text-sm font-semibold">
                  {lesson.subject}
                </p>
                <p className="font-mono text-xs text-zinc-600 dark:text-zinc-300">
                  {lesson.startTime} – {lesson.endTime}
                </p>
              </div>
              {lesson === next && (
                <p className="mt-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
                  {active ? "Đang diễn ra" : "Sắp tới"}
                </p>
              )}
              {lesson.note && (
                <p className="mt-1 break-words text-xs text-zinc-600 dark:text-zinc-400">
                  {lesson.note}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <TimetableEditor
          initialDay={day}
          timetable={timetable}
          onSave={onSave}
          onDelete={onDelete}
          onClose={() => setEditing(false)}
        />
      )}
    </section>
  );
}
