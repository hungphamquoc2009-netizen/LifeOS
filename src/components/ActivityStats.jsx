import { useEffect, useMemo, useRef } from "react";
import { CalendarDays } from "lucide-react";
import {
  formatDisplayDate,
  getLastNDaysKeys,
  getWeekdayShort,
} from "../utils/dateUtils.js";

const card = "rounded-2xl border border-zinc-800 bg-zinc-900 p-4";
function activity(log) {
  if (!log) return 0;
  return (
    log.focusMinutes +
    log.completedHabitIds.length * 15 +
    log.completedTaskIds.length * 5 +
    (log.review ? 1 : 0)
  );
}
function dayParts(log) {
  const counts = { ...log?.focusByTag };
  const classified = Object.values(counts).reduce((sum, m) => sum + m, 0);
  if (log?.focusMinutes > classified)
    counts.other = log.focusMinutes - classified;
  return Object.entries(counts).filter(([, minutes]) => minutes > 0);
}
export default function ActivityStats({
  todayKey,
  dailyLogs,
  tags,
  selected,
  onSelectDay,
}) {
  const grid = useRef(null);
  const days = useMemo(() => getLastNDaysKeys(112, todayKey), [todayKey]);
  const week = days.slice(-7);
  const max = Math.max(
    1,
    ...week.map((key) => dailyLogs[key]?.focusMinutes || 0),
  );
  const labels = Object.fromEntries(tags.map((t) => [t.id, t]));
  for (const key of week) {
    for (const s of dailyLogs[key]?.focusSessions || []) {
      labels[s.tagId] ??= {
        name: s.tagName || "Nhãn đã xóa",
        color: s.color || "#a1a1aa",
      };
    }
  }
  const meta = (id) =>
    labels[id] || {
      name: id === "other" ? "Khác" : "Nhãn đã xóa",
      color: "#a1a1aa",
    };
  const used = [
    ...new Set(
      week.flatMap((key) => dayParts(dailyLogs[key]).map(([id]) => id)),
    ),
  ];
  useEffect(() => {
    if (grid.current) grid.current.scrollLeft = grid.current.scrollWidth;
  }, [todayKey]);
  return (
    <>
      <section className={card}>
        <h2 className="flex items-center gap-2 font-bold">
          <CalendarDays size={18} />
          Hoạt động 16 tuần
        </h2>
        <div
          ref={grid}
          className="mt-4 flex gap-1 overflow-x-auto py-1"
          aria-label="Lịch hoạt động"
        >
          {Array.from({ length: 16 }, (_, weekIndex) => (
            <div className="flex flex-col gap-1" key={weekIndex}>
              {days.slice(weekIndex * 7, weekIndex * 7 + 7).map((key) => {
                const score = activity(dailyLogs[key]);
                const fill =
                  score >= 60
                    ? "bg-emerald-300 text-black"
                    : score >= 30
                      ? "bg-emerald-500 text-black"
                      : score > 0
                        ? "bg-emerald-800 text-white"
                        : "bg-zinc-800 text-zinc-300";
                return (
                  <button
                    key={key}
                    onClick={() => onSelectDay(key)}
                    aria-label={
                      formatDisplayDate(key) +
                      (score ? ", có hoạt động" : ", chưa có hoạt động")
                    }
                    className={`h-10 w-10 shrink-0 rounded-lg text-xs tabular-nums ${fill}`}
                  >
                    {key.slice(-2)}
                    {score > 0 && <span aria-hidden="true">·</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <label className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-300">
          Xem ngày khác
          <input
            type="date"
            max={todayKey}
            value={selected || ""}
            onChange={(e) => onSelectDay(e.target.value || null)}
            className="rounded-lg bg-zinc-800 p-2"
          />
        </label>
      </section>
      <section className={card}>
        <h2 className="font-bold">Focus 7 ngày qua</h2>
        <div className="mt-4 grid grid-cols-7 gap-2">
          {week.map((key) => {
            const parts = dayParts(dailyLogs[key]);
            const total = dailyLogs[key]?.focusMinutes || 0;
            const description = parts
              .map(([id, m]) => meta(id).name + " " + m + " phút")
              .join(", ");
            return (
              <button
                key={key}
                onClick={() => onSelectDay(key)}
                title={description}
                aria-label={
                  formatDisplayDate(key) +
                  ", " +
                  total +
                  " phút. " +
                  description
                }
                className="flex min-w-0 flex-col items-center gap-2 rounded-md text-xs text-zinc-300"
              >
                <span>{total}p</span>
                <span className="flex h-28 w-full flex-col justify-end overflow-hidden rounded bg-zinc-800">
                  {parts.map(([id, m]) => (
                    <span
                      key={id}
                      style={{
                        height: (100 * m) / max + "%",
                        background: meta(id).color,
                      }}
                    />
                  ))}
                </span>
                <span>{getWeekdayShort(key)}</span>
              </button>
            );
          })}
        </div>
        {used.length ? (
          <ul className="mt-4 flex flex-wrap gap-3 text-xs">
            {used.map((id) => (
              <li className="flex items-center gap-1" key={id}>
                <span
                  className="h-3 w-3 rounded-sm"
                  style={{ background: meta(id).color }}
                />
                {meta(id).name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-zinc-400">
            Chưa có phiên Focus trong tuần.
          </p>
        )}
      </section>
    </>
  );
}
