import { useState } from "react";
import {
  CalendarPlus,
  ChevronDown,
  Droplet,
  Minus,
  NotebookPen,
  Plus,
  Trash2,
} from "lucide-react";
import { SUPPLEMENT_SLOTS } from "../utils/seedData.js";

const button =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-800 hover:border-sky-500/60 disabled:opacity-40 dark:border-[#3f3f46] dark:text-zinc-200 dark:hover:border-sky-400/60";
const card =
  "rounded-3xl border border-zinc-200 bg-white px-3.5 dark:border-[#27272A] dark:bg-[#18181B]";

export function WellnessCard({
  log,
  waterGoal,
  onAdjustWater,
  onSetSupplement,
}) {
  const supplementCount = SUPPLEMENT_SLOTS.filter(
    (slot) => log.supplements[slot],
  ).length;
  return (
    <section className={card} aria-labelledby="wellness-heading">
      <div className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Droplet
            size={16}
            className="shrink-0 text-sky-600 dark:text-sky-300"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2
              id="wellness-heading"
              className="text-sm font-bold text-zinc-900 dark:text-zinc-100"
            >
              Nước uống
            </h2>
            <p
              aria-live="polite"
              className="text-xs text-zinc-600 dark:text-zinc-400"
            >
              <span className="font-mono text-sky-700 dark:text-sky-200">
                {log.waterCups}/{waterGoal}
              </span>{" "}
              cốc
              {log.waterRewarded && (
                <span className="ml-1 text-emerald-700 dark:text-emerald-300">
                  · Đạt mục tiêu
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Bớt 1 cốc"
            className={button}
            disabled={!log.waterCups}
            onClick={() => onAdjustWater(-1)}
          >
            <Minus size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${button} border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-100`}
            onClick={() => onAdjustWater(1)}
          >
            +1 cốc
          </button>
        </div>
      </div>
      <details className="group border-t border-zinc-200 dark:border-[#27272A]">
        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100 [&::-webkit-details-marker]:hidden">
          Vi chất{" "}
          <span className="flex items-center gap-2 font-mono text-xs text-zinc-600 dark:text-zinc-400">
            {supplementCount}/2{" "}
            <ChevronDown
              size={15}
              className="transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>
        <div className="grid grid-cols-2 gap-2 pb-3">
          {SUPPLEMENT_SLOTS.map((slot) => (
            <label
              key={slot}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-zinc-100 px-2.5 text-sm text-zinc-800 dark:bg-[#09090B] dark:text-zinc-100"
            >
              <input
                className="size-4 accent-sky-500 dark:accent-sky-400"
                type="checkbox"
                checked={log.supplements[slot]}
                onChange={(event) =>
                  onSetSupplement(slot, event.target.checked)
                }
              />
              {slot === "noon" ? "Trưa" : "Tối"}
            </label>
          ))}
        </div>
      </details>
    </section>
  );
}

export function QuickNotesCard({
  notes,
  onAdd,
  onDelete,
  onConvertToPlan,
}) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    setSaving(true);
    try {
      if (await onAdd(text)) setText("");
    } finally {
      setSaving(false);
    }
  };
  return (
    <details className={`${card} group`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <NotebookPen
            size={16}
            className="text-amber-600 dark:text-amber-300"
            aria-hidden="true"
          />{" "}
          Ghi nhanh
        </span>
        <span className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
          {notes.length} ghi chú{" "}
          <ChevronDown
            size={15}
            className="transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </span>
      </summary>
      <div className="space-y-2 pb-3.5">
        <form className="flex gap-2" onSubmit={submit}>
          <input
            aria-label="Nội dung ghi nhanh"
            placeholder="Việc cần nhớ hoặc ý tưởng…"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={240}
            disabled={saving}
            required
            className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-2 text-zinc-900 placeholder:text-zinc-500 dark:border-[#3f3f46] dark:bg-[#09090B] dark:text-zinc-100"
          />
          <button
            type="submit"
            className={button}
            disabled={saving || !text.trim()}
          >
            <Plus size={14} aria-hidden="true" /> Lưu
          </button>
        </form>
        {notes.length > 0 && (
          <ul className="max-h-64 space-y-2 overflow-y-auto">
            {notes.map((note) => (
              <li
                key={note.id}
                className="rounded-xl bg-zinc-100 p-2.5 dark:bg-[#09090B]"
              >
                <p className="break-words text-sm text-zinc-800 dark:text-zinc-200">
                  {note.text}
                </p>
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  {onConvertToPlan && (
                    <button
                      type="button"
                      className={`${button} text-violet-700 hover:border-violet-500/60 dark:text-violet-300 dark:hover:border-violet-400/60`}
                      onClick={() => onConvertToPlan(note.id)}
                    >
                      <CalendarPlus size={14} aria-hidden="true" /> Lên lịch
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${button} text-rose-600 dark:text-rose-300`}
                    onClick={() => onDelete(note.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Xóa
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
