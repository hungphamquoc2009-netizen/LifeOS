import { CalendarDays, Lock } from "lucide-react";
import {
  FIXED_TIMETABLE_CLASS,
  FIXED_TIMETABLE_ROOMS,
  FIXED_TIMETABLE_WEEK,
  TIMETABLE_DAYS,
  isExtraLesson,
} from "../utils/timetable12A10.js";

const sortLessons = (lessons) =>
  [...lessons].sort((a, b) => a.startTime.localeCompare(b.startTime));

const smallButton =
  "inline-flex min-h-9 shrink-0 items-center justify-center gap-1 rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-violet-400/60";

function extractPeriodLabel(lesson) {
  if (isExtraLesson(lesson)) {
    return lesson.startTime >= "18:00" ? "Tối" : "Chiều";
  }
  const noteMatch = lesson.note?.match(/Tiết\s+\d+/i);
  if (noteMatch) return noteMatch[0];
  const idMatch = lesson.id?.match(/-t(\d+)$/i);
  if (idMatch) return `Tiết ${idMatch[1]}`;
  return "";
}

function SessionBlock({ title, lessons, nextLesson, activeLesson }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {title}
      </p>
      <ul className="space-y-1.5">
        {lessons.map((lesson) => {
          const isNext = lesson === nextLesson;
          const periodLabel = extractPeriodLabel(lesson);
          return (
            <li
              key={lesson.id}
              className={`rounded-xl border px-3 py-2 ${
                isNext
                  ? "border-violet-500/40 bg-violet-50 dark:border-violet-400/40 dark:bg-violet-500/10"
                  : "border-transparent bg-zinc-100 dark:bg-zinc-800/60"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <div className="flex min-w-0 items-center gap-2">
                  {periodLabel && (
                    <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                      {periodLabel}
                    </span>
                  )}
                  <p className="min-w-0 break-words text-sm font-semibold">
                    {lesson.subject}
                  </p>
                </div>
                <p className="font-mono text-xs text-zinc-600 dark:text-zinc-300">
                  {lesson.startTime} – {lesson.endTime}
                </p>
              </div>
              {isNext && (
                <p className="mt-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
                  {activeLesson ? "Đang diễn ra" : "Sắp tới"}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function TimetableCard({
  now,
  time,
  timetable,
  onOpenFullTimetable,
}) {
  const clock =
    time ||
    `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const todayIndex = (now.getDay() + 6) % 7;
  const todayDayKey = TIMETABLE_DAYS[todayIndex];
  const todayLessons = sortLessons(timetable?.[todayDayKey] || []);
  const lastTodayEndTime = todayLessons.reduce(
    (latest, lesson) =>
      lesson?.endTime && lesson.endTime > latest ? lesson.endTime : latest,
    "",
  );
  const finishedTodaySchool =
    todayLessons.length > 0 &&
    Boolean(lastTodayEndTime) &&
    clock >= lastTodayEndTime;

  const displayDayIndex = finishedTodaySchool
    ? (todayIndex + 1) % 7
    : todayIndex;
  const displayDayKey = TIMETABLE_DAYS[displayDayIndex];
  const displayDayLabel = FIXED_TIMETABLE_WEEK[displayDayKey]?.label || "";
  const lessons = finishedTodaySchool
    ? sortLessons(timetable?.[displayDayKey] || [])
    : todayLessons;

  const active = finishedTodaySchool
    ? null
    : lessons.find(
        (lesson) => lesson.startTime <= clock && clock < lesson.endTime,
      );
  const next = finishedTodaySchool
    ? null
    : (active ?? lessons.find((lesson) => clock < lesson.startTime));

  const schoolLessons = lessons.filter((lesson) => !isExtraLesson(lesson));
  const morningLessons = schoolLessons.filter(
    (lesson) => lesson.startTime < "12:30",
  );
  const afternoonLessons = schoolLessons.filter(
    (lesson) => lesson.startTime >= "12:30",
  );
  const extraLessons = lessons.filter((lesson) => isExtraLesson(lesson));

  const headingText = finishedTodaySchool
    ? lessons.length
      ? `Thời khóa biểu ngày mai · ${displayDayLabel}`
      : `Thời khóa biểu ngày mai · ${displayDayLabel} (Nghỉ)`
    : lessons.length
      ? "Thời khóa biểu hôm nay"
      : "Thời khóa biểu hôm nay · Nghỉ học";

  return (
    <section
      className={`rounded-3xl border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 ${
        lessons.length ? "p-4" : "px-4 py-2.5"
      }`}
      aria-labelledby="timetable-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="timetable-heading"
          className="flex min-w-0 items-center gap-2 text-[13px] font-bold min-[380px]:text-sm"
        >
          <CalendarDays
            className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">{headingText}</span>
        </h2>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-lg bg-violet-500/10 px-2 py-1 text-[11px] font-bold text-violet-700 dark:text-violet-300">
            <Lock className="h-3 w-3" aria-hidden="true" />
            {FIXED_TIMETABLE_CLASS}
          </span>
          {onOpenFullTimetable && (
            <button
              type="button"
              className={smallButton}
              onClick={onOpenFullTimetable}
            >
              Cả tuần
            </button>
          )}
        </div>
      </div>

      {finishedTodaySchool && (
        <p className="mt-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          Đã học xong hôm nay (hết tiết lúc {lastTodayEndTime})
          {lessons.length
            ? " · Đang hiện lịch ngày mai"
            : " · Ngày mai nghỉ học"}
        </p>
      )}

      {lessons.length > 0 && (
        <div className="mt-3 space-y-3">
          {morningLessons.length > 0 && (
            <SessionBlock
              title={`Sáng · ${FIXED_TIMETABLE_ROOMS.morning}`}
              lessons={morningLessons}
              nextLesson={next}
              activeLesson={active}
            />
          )}
          {afternoonLessons.length > 0 ? (
            <SessionBlock
              title={`Chiều · ${FIXED_TIMETABLE_ROOMS.afternoon}`}
              lessons={afternoonLessons}
              nextLesson={next}
              activeLesson={active}
            />
          ) : (
            schoolLessons.length > 0 && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Chiều ({FIXED_TIMETABLE_ROOMS.afternoon}): Nghỉ
              </p>
            )
          )}
          {extraLessons.length > 0 && (
            <SessionBlock
              title="Học thêm"
              lessons={extraLessons}
              nextLesson={next}
              activeLesson={active}
            />
          )}
        </div>
      )}
    </section>
  );
}
