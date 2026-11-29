// Lucian UX/UI Prompt #030 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#030
import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  addDaysToKey,
  diffDaysBetweenKeys,
  formatDateKey,
  formatDisplayDate,
  parseDateKey,
} from "../utils/dateUtils.js";
import "./CountdownCalendar.css";

const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export default function CountdownCalendar({ today, value, onChange }) {
  const [cursor, setCursor] = useState(value);
  const [preview, setPreview] = useState(null);
  const [direction, setDirection] = useState(0);
  const focusNext = useRef(false);
  const activeDay = useRef(null);
  const month = parseDateKey(cursor);
  month.setDate(1);
  const monthKey = formatDateKey(month);
  const offset = month.getDay();
  const count = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const endpoint = preview ?? value;
  const [start, end] = [today, endpoint].sort();
  const remaining = diffDaysBetweenKeys(today, value);

  useLayoutEffect(() => {
    if (focusNext.current) {
      focusNext.current = false;
      activeDay.current?.focus({ preventScroll: true });
    }
  }, [cursor]);

  const move = (step) => {
    const date = new Date(month);
    date.setMonth(date.getMonth() + step);
    setDirection(step);
    setPreview(null);
    setCursor(formatDateKey(date));
  };

  return (
    <div
      className="milestone-calendar"
      role="group"
      aria-label="Chọn ngày đến hạn"
    >
      <div className="milestone-calendar-pills">
        <div>
          Hôm nay <strong>{formatDisplayDate(today)}</strong>
        </div>
        <div>
          Ngày đến hạn <strong>{formatDisplayDate(value)}</strong>
        </div>
      </div>
      <div className="milestone-calendar-top">
        <strong aria-live="polite">
          Tháng {month.getMonth() + 1}, {month.getFullYear()}
        </strong>
        <div>
          <button
            type="button"
            aria-label="Tháng trước"
            onClick={() => move(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label="Tháng sau" onClick={() => move(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="milestone-calendar-week" aria-hidden="true">
        {["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div
        className="milestone-calendar-view"
        onPointerLeave={() => setPreview(null)}
      >
        <div
          key={monthKey}
          className="milestone-calendar-grid"
          style={{ "--calendar-entry": `${direction * 100}%` }}
        >
          {Array.from({ length: 42 }, (_, index) => {
            const day = index - offset + 1;
            if (day < 1 || day > count) return <span key={index} />;
            const date = addDaysToKey(monthKey, day - 1);
            return (
              <span
                key={index}
                className="milestone-calendar-cell"
                data-range={
                  start < end && date >= start && date <= end
                    ? date === start
                      ? "start"
                      : date === end
                        ? "end"
                        : "middle"
                    : undefined
                }
              >
                <button
                  type="button"
                  ref={date === cursor ? activeDay : null}
                  tabIndex={date === cursor ? 0 : -1}
                  aria-label={formatDisplayDate(date)}
                  aria-current={date === today ? "date" : undefined}
                  aria-pressed={date === value}
                  data-endpoint={date === today || date === endpoint}
                  onPointerEnter={() => setPreview(date)}
                  onClick={() => {
                    setCursor(date);
                    setPreview(null);
                    onChange(date);
                  }}
                  onKeyDown={(event) => {
                    const step = steps[event.key];
                    if (!step) return;
                    event.preventDefault();
                    const next = addDaysToKey(date, step);
                    focusNext.current = true;
                    setDirection(Math.sign(step));
                    setPreview(null);
                    setCursor(next);
                  }}
                >
                  {day}
                </button>
              </span>
            );
          })}
        </div>
      </div>
      <p className="milestone-calendar-summary" aria-live="polite">
        {remaining === 0
          ? "Đến hạn hôm nay"
          : remaining > 0
            ? `Còn ${remaining} ngày`
            : `Đã qua ${-remaining} ngày`}
      </p>
    </div>
  );
}
