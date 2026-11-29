// Lucian UX/UI Prompt #379 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#379
import { useEffect, useId, useRef, useState } from "react";
import {
  addDaysToKey,
  formatDisplayDate,
  getWeekdayShort,
  parseDateKey,
} from "../utils/dateUtils.js";
import "./CheckInStreak.css";

const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const CENTER = 60;
const BASE = 138;
const SPARK_COUNT = 7;
const PROFILE = [
  [0.05, 0.6],
  [0.19, 0.96],
  [0.37, 1],
  [0.55, 0.8],
  [0.71, 0.52],
  [0.85, 0.26],
];
const LAYERS = [
  {
    id: "outer",
    width: 40,
    height: 126,
    phase: 0,
    sway: 1,
    stops: [
      [0, "#FF7A1A"],
      [0.55, "#F5462A"],
      [1, "#D9262B"],
    ],
  },
  {
    id: "inner",
    width: 28,
    height: 88,
    phase: 1.7,
    sway: 0.8,
    stops: [
      [0, "#FFC24A"],
      [1, "#FF8A1F"],
    ],
  },
  {
    id: "core",
    width: 15,
    height: 48,
    phase: 3.1,
    sway: 0.55,
    stops: [
      [0, "#FFFBEA"],
      [1, "#FFE27A"],
    ],
  },
];

function flamePath(layer, time, flare) {
  const { phase, sway } = layer;
  const width = layer.width * (1 + flare * 0.08);
  const height = layer.height * (1 + flare * 0.2);
  const wind =
    (Math.sin(time * 1.7 + phase) * 0.6 +
      Math.sin(time * 2.9 + phase * 2) * 0.4) *
    height *
    0.13 *
    sway;
  const right = [];
  const left = [];
  for (const [fraction, radius] of PROFILE) {
    const center = CENTER + wind * fraction ** 1.5;
    const y = BASE - fraction * height;
    const x = radius * width;
    right.push([
      center +
        x +
        Math.sin(time * 6.1 + fraction * 7 + phase) * width * 0.07 * fraction,
      y,
    ]);
    left.push([
      center -
        x -
        Math.sin(time * 5.3 + fraction * 6 + phase + 2) *
          width *
          0.07 *
          fraction,
      y,
    ]);
  }
  const tip = [
    CENTER + wind + Math.sin(time * 4.3 + phase) * width * 0.12,
    BASE - height * (1 + Math.sin(time * 5.2 + phase) * 0.035),
  ];
  const points = [[CENTER, BASE], ...right, tip, tip, ...left.reverse()];
  const at = (index) => points[(index + points.length) % points.length];
  let path = `M${CENTER} ${BASE}`;
  points.forEach(([x, y], index) => {
    const [ax, ay] = at(index - 1);
    const [cx, cy] = at(index + 1);
    const [ex, ey] = at(index + 2);
    const curve = [
      x + (cx - ax) / 6,
      y + (cy - ay) / 6,
      cx - (ex - x) / 6,
      cy - (ey - y) / 6,
      cx,
      cy,
    ];
    path += ` C${curve.map((value) => value.toFixed(1)).join(" ")}`;
  });
  return path + "Z";
}

const STILL_PATHS = LAYERS.map((layer) => flamePath(layer, 0, 0));

function StreakFlame({ weekCount, todayKey, checkedInAt }) {
  const id = useId();
  const svgRef = useRef(null);
  const previous = useRef({ todayKey, checkedInAt: null });

  useEffect(() => {
    const svg = svgRef.current;
    const paths = svg.querySelectorAll("path");
    const sparks = [...svg.querySelectorAll("circle")].map((element) => ({
      element,
      start: -1,
    }));
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let flare =
      previous.current.todayKey === todayKey &&
      !previous.current.checkedInAt &&
      checkedInAt
        ? 1
        : 0;
    previous.current = { todayKey, checkedInAt };
    let frame = 0;
    let visible = true;
    let lastTime;

    function render(now) {
      if (lastTime !== undefined) {
        flare = Math.max(0, flare - (now - lastTime) * 0.0012);
      }
      lastTime = now;
      LAYERS.forEach((layer, index) => {
        paths[index].setAttribute("d", flamePath(layer, now / 1000, flare));
      });
      sparks.forEach((spark, index) => {
        if (spark.start < 0 || now - spark.start >= spark.life) {
          if (index >= 2 + Math.round(weekCount * 0.7 + flare * 3)) {
            spark.element.setAttribute("r", "0");
            spark.start = -1;
            return;
          }
          spark.start = now + Math.random() * 600;
          spark.life = 900 + Math.random() * 700;
          spark.x = CENTER + (Math.random() - 0.5) * 30;
          spark.drift = (Math.random() - 0.5) * 30;
          spark.radius = 1 + Math.random() * 1.6;
        }
        const progress = (now - spark.start) / spark.life;
        if (progress < 0) {
          spark.element.setAttribute("r", "0");
          return;
        }
        spark.element.setAttribute(
          "cx",
          (
            spark.x +
            spark.drift * progress +
            Math.sin(progress * 9 + index) * 3
          ).toFixed(1),
        );
        spark.element.setAttribute(
          "cy",
          (BASE - 70 - progress * 80).toFixed(1),
        );
        spark.element.setAttribute(
          "r",
          (spark.radius * (1 - progress)).toFixed(2),
        );
        spark.element.setAttribute("opacity", (1 - progress).toFixed(2));
      });
      frame = requestAnimationFrame(render);
    }

    function syncAnimation() {
      cancelAnimationFrame(frame);
      lastTime = undefined;
      if (motion?.matches) {
        flare = 0;
        paths.forEach((path, index) =>
          path.setAttribute("d", STILL_PATHS[index]),
        );
        sparks.forEach(({ element }) => element.setAttribute("r", "0"));
      } else if (visible && !document.hidden) {
        frame = requestAnimationFrame(render);
      }
    }

    const observer =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            syncAnimation();
          })
        : null;
    observer?.observe(svg);
    document.addEventListener("visibilitychange", syncAnimation);
    motion?.addEventListener?.("change", syncAnimation);
    syncAnimation();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", syncAnimation);
      motion?.removeEventListener?.("change", syncAnimation);
    };
  }, [todayKey, checkedInAt, weekCount]);

  return (
    <div className="u379-flame" aria-hidden="true">
      <svg ref={svgRef} viewBox="0 0 120 144" focusable="false">
        <defs>
          {LAYERS.map(({ id: layer, stops }) => (
            <linearGradient
              key={layer}
              id={`${id}-${layer}`}
              x1="0"
              y1="1"
              x2="0"
              y2="0"
            >
              {stops.map(([offset, color]) => (
                <stop key={offset} offset={offset} stopColor={color} />
              ))}
            </linearGradient>
          ))}
        </defs>
        <g className="u379-sparks">
          {Array.from({ length: SPARK_COUNT }, (_, index) => (
            <circle key={index} r="0" />
          ))}
        </g>
        {LAYERS.map(({ id: layer }, index) => (
          <path
            key={layer}
            d={STILL_PATHS[index]}
            fill={`url(#${id}-${layer})`}
          />
        ))}
      </svg>
    </div>
  );
}

export default function CheckInStreak({
  todayKey,
  dailyLogs = {},
  checkedInAt,
  checkingIn,
  onCheckIn,
}) {
  const [confirmationDay, setConfirmationDay] = useState(null);
  const showingConfirmation =
    Boolean(checkedInAt) && confirmationDay === todayKey;
  const compact = !showingConfirmation;

  useEffect(() => {
    if (!showingConfirmation) return;
    const timeout = setTimeout(() => setConfirmationDay(null), 3500);
    return () => clearTimeout(timeout);
  }, [checkedInAt, showingConfirmation, todayKey]);

  async function handleCheckIn() {
    setConfirmationDay(todayKey);
    if ((await onCheckIn()) === false) {
      setConfirmationDay((day) => (day === todayKey ? null : day));
    }
  }

  const todayIndex = (parseDateKey(todayKey).getDay() + 6) % 7;
  const monday = addDaysToKey(todayKey, -todayIndex);
  const week = Array.from({ length: 7 }, (_, offset) => {
    const date = addDaysToKey(monday, offset);
    return {
      date,
      checked: Boolean(
        offset === todayIndex
          ? checkedInAt
          : offset < todayIndex && dailyLogs[date]?.checkedInAt,
      ),
    };
  });
  const weekCount = week.filter((day) => day.checked).length;
  let streakBeforeToday = 0;
  let cursor = addDaysToKey(todayKey, -1);
  while (dailyLogs[cursor]?.checkedInAt) {
    streakBeforeToday++;
    cursor = addDaysToKey(cursor, -1);
  }
  const streak = streakBeforeToday + Number(Boolean(checkedInAt));

  return (
    <section
      className="u379"
      aria-label="Điểm danh"
      data-checked={Boolean(checkedInAt)}
      data-compact={compact}
      data-full-week={weekCount === 7}
      style={{
        "--u379-flame-scale": 0.8 + weekCount * 0.05,
        "--u379-glow-opacity": 0.4 + weekCount * 0.09,
        "--u379-glow-scale": 0.8 + weekCount * 0.06,
      }}
    >
      {!compact && (
        <>
          <div className="u379-glow" aria-hidden="true" />
          <StreakFlame
            weekCount={weekCount}
            todayKey={todayKey}
            checkedInAt={checkedInAt}
          />
        </>
      )}
      <div className="u379-count" aria-live="polite">
        <span className="sr-only">{streak} ngày liên tục</span>
        <span className="u379-number-window" aria-hidden="true">
          {compact ? (
            streak
          ) : (
            <span key={todayKey} className="u379-number-strip">
              <span>{streakBeforeToday}</span>
              <span>{streakBeforeToday + 1}</span>
            </span>
          )}
        </span>
        <b aria-hidden="true">ngày liên tục</b>
      </div>
      <ul className="u379-week" aria-label="Điểm danh trong tuần">
        {week.map(({ date, checked }) => (
          <li key={date} aria-current={date === todayKey ? "date" : undefined}>
            <span className="sr-only">
              {formatDisplayDate(date)}
              {checked ? ", đã điểm danh" : ", chưa điểm danh"}
            </span>
            <span aria-hidden="true">{getWeekdayShort(date)}</span>
            <span
              className="u379-dot"
              data-checked={checked}
              aria-hidden="true"
            />
          </li>
        ))}
      </ul>
      {!compact && (
        <span className="u379-badge" aria-hidden={weekCount !== 7}>
          Đủ cả tuần!
        </span>
      )}
      {showingConfirmation && (
        <p className="u379-status" role="status">
          Đã điểm danh lúc{" "}
          <time dateTime={checkedInAt}>
            {timeFormat.format(new Date(checkedInAt))}
          </time>
        </p>
      )}
      {!checkedInAt && (
        <button
          type="button"
          className="u379-action"
          onClick={handleCheckIn}
          disabled={checkingIn}
        >
          Điểm danh hôm nay
        </button>
      )}
    </section>
  );
}
