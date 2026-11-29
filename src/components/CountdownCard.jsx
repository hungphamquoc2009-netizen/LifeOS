import { useState } from "react";
import { Flag, Pencil, Pin, Plus, Trash2, X } from "lucide-react";
import { diffDaysBetweenKeys, formatDisplayDate } from "../utils/dateUtils.js";
import Modal from "./Modal.jsx";
import CountdownCalendar from "./CountdownCalendar.jsx";

const inputStyle =
  "mt-1.5 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-100";
const smallButton =
  "inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-700 hover:border-violet-500/60 disabled:opacity-50 dark:border-[#3f3f46] dark:text-zinc-200 dark:hover:border-violet-400/60";
const progressDays = 30;
function getCountdownProgress(item) {
  if (!item.createdAt) {
    const value = Math.max(
      0,
      Math.min(progressDays, progressDays - item.remaining),
    );
    const percent = Math.round((100 * value) / progressDays);
    return {
      max: progressDays,
      value,
      label: `Tiến độ của ${item.title}`,
      title: `Đã qua ${percent}%`,
    };
  }
  const total = Math.max(
    1,
    diffDaysBetweenKeys(item.createdAt, item.targetDate),
  );
  const elapsed = Math.max(0, Math.min(total, total - item.remaining));
  const percent = Math.round((100 * elapsed) / total);
  return {
    max: total,
    value: elapsed,
    label: `Tiến độ của ${item.title}`,
    title: `Đã qua ${percent}%`,
  };
}

function CountdownEditor({ items, today, onSave, onPin, onDelete, onClose }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (field, value) =>
    setDraft((item) => ({ ...item, [field]: value }));
  const perform = async (action) => {
    setBusy(true);
    try {
      return await action();
    } finally {
      setBusy(false);
    }
  };
  const save = async (event) => {
    event.preventDefault();
    if (await perform(() => onSave(draft.id, draft))) setDraft(null);
  };

  return (
    <Modal label="Quản lý cột mốc" onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-100">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Quản lý cột mốc</h2>
          <button
            type="button"
            className={smallButton}
            onClick={onClose}
            aria-label="Đóng cột mốc"
          >
            <X size={16} />
          </button>
        </div>
        <button
          type="button"
          className={smallButton}
          disabled={busy}
          onClick={() =>
            setDraft({ title: "", targetDate: today, pinned: true })
          }
        >
          <Plus size={16} aria-hidden="true" /> Thêm cột mốc
        </button>
        {draft && (
          <form
            onSubmit={save}
            className="rounded-2xl border border-violet-500/30 p-3 dark:border-violet-400/30"
          >
            <fieldset className="space-y-3" disabled={busy}>
              <label className="block text-sm text-zinc-700 dark:text-zinc-300">
                Tên cột mốc
                <input
                  className={inputStyle}
                  value={draft.title}
                  required
                  maxLength={120}
                  onChange={(event) => change("title", event.target.value)}
                />
              </label>
              <CountdownCalendar
                key={draft.id ?? "new"}
                today={today}
                value={draft.targetDate}
                onChange={(date) => change("targetDate", date)}
              />
              <label className="flex min-h-10 items-center gap-2 text-sm text-zinc-800 dark:text-zinc-200">
                <input
                  type="checkbox"
                  className="size-4 accent-violet-500 dark:accent-violet-400"
                  checked={draft.pinned}
                  onChange={(event) => change("pinned", event.target.checked)}
                />
                Ghim lên Home
              </label>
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
                  className={smallButton}
                  disabled={!draft.title.trim()}
                >
                  Lưu cột mốc
                </button>
              </div>
            </fieldset>
          </form>
        )}
        {items.length ? (
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-1.5 rounded-xl bg-zinc-100 p-2 dark:bg-[#09090B]"
              >
                <div className="min-w-0 flex-1 break-words px-1">
                  <p className="text-sm font-semibold">{item.title}</p>
                  <time
                    dateTime={item.targetDate}
                    className="font-mono text-xs text-zinc-500 dark:text-zinc-400"
                  >
                    {formatDisplayDate(item.targetDate)}
                  </time>
                </div>
                <button
                  type="button"
                  className={smallButton}
                  aria-label={`Ghim ${item.title}`}
                  aria-pressed={item.pinned}
                  disabled={busy}
                  onClick={async () => {
                    const pinned = !item.pinned;
                    if (await perform(() => onPin(item.id, pinned)))
                      setDraft((current) =>
                        current?.id === item.id
                          ? { ...current, pinned }
                          : current,
                      );
                  }}
                >
                  <Pin
                    size={15}
                    className={
                      item.pinned
                        ? "fill-current text-violet-600 dark:text-violet-300"
                        : ""
                    }
                  />
                </button>
                <button
                  type="button"
                  className={smallButton}
                  aria-label={`Sửa ${item.title}`}
                  disabled={busy}
                  onClick={() => setDraft(item)}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className={smallButton}
                  aria-label={`Xóa ${item.title}`}
                  disabled={busy}
                  onClick={async () => {
                    if (
                      (await perform(() => onDelete(item.id))) &&
                      draft?.id === item.id
                    )
                      setDraft(null);
                  }}
                >
                  <Trash2
                    size={15}
                    className="text-rose-600 dark:text-rose-300"
                  />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Chưa có cột mốc.
          </p>
        )}
      </div>
    </Modal>
  );
}

export default function CountdownCard({
  items,
  today,
  onSave,
  onPin,
  onDelete,
}) {
  const [editing, setEditing] = useState(false);
  const pinned = items
    .filter((item) => item.pinned)
    .map((item) => ({
      ...item,
      remaining: diffDaysBetweenKeys(today, item.targetDate),
    }))
    .sort((a, b) => {
      if (a.remaining < 0 && b.remaining < 0) return b.remaining - a.remaining;
      if (a.remaining < 0) return 1;
      if (b.remaining < 0) return -1;
      return a.remaining - b.remaining;
    })
    .slice(0, 2);

  return (
    <section
      className="rounded-3xl border border-zinc-200 bg-white p-3.5 dark:border-[#27272A] dark:bg-[#18181B]"
      aria-labelledby="countdown-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="countdown-heading"
          className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100"
        >
          <Flag
            size={16}
            className="text-violet-600 dark:text-violet-300"
            aria-hidden="true"
          />{" "}
          Cột mốc
        </h2>
        <button
          type="button"
          className={smallButton}
          onClick={() => setEditing(true)}
        >
          Quản lý cột mốc
        </button>
      </div>
      {pinned.length ? (
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {pinned.map((item) => {
            const progress = getCountdownProgress(item);
            return (
              <li
                key={item.id}
                className="min-w-0 rounded-xl bg-zinc-100 p-2.5 dark:bg-[#09090B]"
              >
                <p className="break-words text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </p>
                <p className="mt-1 text-xs text-violet-700 dark:text-violet-200">
                  {item.remaining > 0 ? (
                    <>
                      Còn <span className="font-mono">{item.remaining}</span>{" "}
                      ngày
                    </>
                  ) : item.remaining === 0 ? (
                    "Đến hạn hôm nay"
                  ) : (
                    <>
                      Đã qua{" "}
                      <span className="font-mono">{-item.remaining}</span> ngày
                    </>
                  )}
                </p>
                <progress
                  className="countdown-progress mt-2 block h-1 w-full"
                  max={progress.max}
                  value={progress.value}
                  aria-label={progress.label}
                  title={progress.title}
                />
              </li>
            );
          })}
        </ul>
      ) : null}
      {editing && (
        <CountdownEditor
          items={items}
          today={today}
          onSave={onSave}
          onPin={onPin}
          onDelete={onDelete}
          onClose={() => setEditing(false)}
        />
      )}
    </section>
  );
}
