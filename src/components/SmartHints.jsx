import { CloudRain, Moon } from "lucide-react";
import { BEDTIME_STEPS } from "../utils/seedData.js";

function lessonTime(now, time) {
  const [hour, minute] = time.split(":").map(Number);
  return new Date(now).setHours(hour, minute, 0, 0);
}

function overlapsRain(now, startTime, endTime, periods) {
  const startMs = lessonTime(now, startTime);
  const endMs = endTime ? lessonTime(now, endTime) : startMs + 3600000;
  return periods.some(
    ({ start, end }) =>
      Math.max(+now, start, startMs) < Math.min(end, endMs),
  );
}

export default function SmartHints({
  now,
  periods,
  lessons = [],
  plans = [],
  checklist,
  onSetStep,
}) {
  const rainyLesson = lessons
    .filter((lesson) =>
      overlapsRain(now, lesson.startTime, lesson.endTime, periods),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  const rainyPlans = plans
    .filter(
      (plan) =>
        !plan.completed &&
        Boolean(plan.startTime) &&
        overlapsRain(now, plan.startTime, plan.endTime, periods),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const bedtime = now.getHours() >= 22;
  if (!rainyLesson && rainyPlans.length === 0 && !bedtime) return null;

  return (
    <aside
      aria-label="Nhắc việc"
      className="space-y-2 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 dark:border-[#27272A] dark:bg-[#18181B]"
    >
      {rainyLesson && (
        <p className="flex gap-2 text-xs leading-relaxed text-sky-700 dark:text-sky-200">
          <CloudRain size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            Có thể mưa vào giờ học <strong>{rainyLesson.subject}</strong> lúc{" "}
            <span className="font-mono">{rainyLesson.startTime}</span>. Nhớ mang
            áo mưa nếu ra ngoài.
          </span>
        </p>
      )}
      {rainyPlans.map((plan) => (
        <p
          key={plan.id}
          className="flex gap-2 text-xs leading-relaxed text-sky-700 dark:text-sky-200"
        >
          <CloudRain size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            Có thể mưa vào kế hoạch <strong>{plan.title}</strong> lúc{" "}
            <span className="font-mono">{plan.startTime}</span>
            {plan.location ? ` tại ${plan.location}` : ""}. Nhớ chuẩn bị áo mưa
            nếu ra ngoài.
          </span>
        </p>
      ))}
      {bedtime && (
        <details className="group">
          <summary className="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-semibold text-violet-700 dark:text-violet-200">
            <Moon size={16} className="shrink-0" aria-hidden="true" /> Chuẩn bị
            đi ngủ
          </summary>
          <div className="mt-1 flex flex-wrap gap-x-3">
            {Object.entries(BEDTIME_STEPS).map(([step, label]) => (
              <label
                key={step}
                className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200"
              >
                <input
                  className="size-4 accent-violet-500 dark:accent-violet-400"
                  type="checkbox"
                  checked={checklist[step]}
                  onChange={(event) => onSetStep(step, event.target.checked)}
                />
                {label}
              </label>
            ))}
          </div>
        </details>
      )}
    </aside>
  );
}
