import {
  Activity,
  ArrowUpRight,
  BookOpenCheck,
  CalendarRange,
  Check,
  ChevronRight,
  FileText,
  History,
  Sparkles,
  Timer,
  Wallet,
  X,
} from "lucide-react";
import { formatDisplayDate } from "../utils/dateUtils.js";
import Modal from "./Modal.jsx";

const TONE_BADGE_CLASSES = {
  violet: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  rose: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  sky: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  zinc: "border-zinc-400/35 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300",
};

const CATEGORY_ICONS = {
  focus: Timer,
  body: Activity,
  plan: CalendarRange,
  exam: BookOpenCheck,
  finance: Wallet,
  daily: Sparkles,
  notes: FileText,
};

const DETAIL_FIELD_CLASS = "min-w-0 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/50";
const DETAIL_LABEL_CLASS = "text-xs font-semibold text-zinc-600 dark:text-zinc-400";

function HistoryEntryBadge({ entry }) {
  const Icon = CATEGORY_ICONS[entry.category] || History;
  const badgeClass = TONE_BADGE_CLASSES[entry.tone] || TONE_BADGE_CLASSES.zinc;

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${badgeClass}`}>
      {entry.accentColor ? (
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.accentColor }} aria-hidden="true" />
      ) : (
        <Icon className="h-3 w-3" aria-hidden="true" />
      )}
      {entry.typeLabel}
    </span>
  );
}

export function HistoryEntryCard({ entry, onOpen }) {
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => onOpen(entry)}
        className="u213-row flex w-full items-center gap-3 rounded-2xl border p-3 text-left hover:ring-1 hover:ring-violet-500/40"
      >
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <HistoryEntryBadge entry={entry} />
            {entry.timeLabel && !entry.metricLabel.startsWith(entry.timeLabel) && (
              <span className="font-mono text-[11px] u213-muted">{entry.timeLabel}</span>
            )}
            {entry.metricLabel && (
              <span className="font-mono text-[11px] font-semibold u213-ink">{entry.metricLabel}</span>
            )}
          </span>
          <span className="line-clamp-2 break-words text-sm font-bold u213-ink">{entry.title}</span>
          {entry.detail && entry.detail !== entry.title && (
            <span className="line-clamp-1 break-words text-xs u213-muted">{entry.detail}</span>
          )}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 u213-muted" aria-hidden="true" />
      </button>
    </li>
  );
}

export function HistoryEntryDetail({ entry, onClose, onNavigate }) {
  const fields = [
    { label: "Ngày trong nhật ký", value: formatDisplayDate(entry.dateKey) },
    { label: entry.metricTitle, value: entry.metricLabel },
    ...entry.metaItems,
  ];

  return (
    <Modal label={`Chi tiết · ${entry.detailTitle}`} onClose={onClose}>
      <div className="w-full max-w-lg rounded-t-3xl border border-zinc-200 bg-white text-zinc-900 shadow-xl sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 rounded-t-3xl border-b border-zinc-200 bg-white px-4 py-2.5 sm:px-5 dark:border-zinc-800 dark:bg-zinc-900">
          <HistoryEntryBadge entry={entry} />
          <button
            type="button"
            aria-label="Đóng chi tiết lịch sử"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-4 pb-5 pt-4 sm:px-5">
          <h2 className="break-words text-xl font-bold leading-tight">{entry.detailTitle}</h2>

          <dl className="grid grid-cols-2 gap-2">
            {fields.map(({ label, value, href }, index) => (
              <div key={`${index}-${label}`} className={`${DETAIL_FIELD_CLASS}${href ? " col-span-2" : ""}`}>
                <dt className={DETAIL_LABEL_CLASS}>{label}</dt>
                <dd className="mt-1 break-words text-sm font-semibold">
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="text-violet-700 underline dark:text-violet-300">
                      {value}
                    </a>
                  ) : value}
                </dd>
              </div>
            ))}
          </dl>

          {entry.notes.map(({ label, text }) => (
            <section key={label} className={DETAIL_FIELD_CLASS}>
              <h3 className={DETAIL_LABEL_CLASS}>{label}</h3>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{text}</p>
            </section>
          ))}

          {entry.subtasks.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-bold">{entry.checklistTitle}</h3>
              <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {entry.subtasks.map((step, index) => (
                  <li key={step.id || index} className="flex items-start gap-2 px-3 py-2.5 text-sm">
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${step.done ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-zinc-300 dark:border-zinc-700"}`}
                      aria-hidden="true"
                    >
                      {step.done && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1 break-words">
                      {step.text}
                      {step.meta && (
                        <span className="ml-1.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          ({step.meta})
                        </span>
                      )}
                    </span>
                    <span className={`shrink-0 text-xs ${step.done ? "text-emerald-700 dark:text-emerald-300" : "text-zinc-600 dark:text-zinc-400"}`}>
                      {step.done ? "Đã xong" : "Chưa xong"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {onNavigate && (
            <button
              type="button"
              aria-label={`Đi tới ${entry.title}`}
              onClick={() => {
                onClose();
                onNavigate(entry.navTab, entry.navSubTab);
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-zinc-200 px-3 text-sm font-semibold text-violet-700 hover:bg-violet-50 dark:border-zinc-700 dark:text-violet-300 dark:hover:bg-violet-950/40"
            >
              Đi tới mục gốc
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
