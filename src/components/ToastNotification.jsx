import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

const TYPE_STYLES = {
  success: {
    container:
      "border-emerald-500/40 bg-white/95 text-emerald-700 dark:bg-[#18181B]/95 dark:text-emerald-300",
    Icon: CheckCircle2,
  },
  warning: {
    container:
      "border-amber-500/40 bg-white/95 text-amber-700 dark:bg-[#18181B]/95 dark:text-amber-300",
    Icon: AlertTriangle,
  },
  info: {
    container:
      "border-blue-500/40 bg-white/95 text-blue-700 dark:bg-[#18181B]/95 dark:text-blue-300",
    Icon: Info,
  },
};

export default function ToastNotification({ toast, onDismiss }) {
  if (!toast) return null;

  const style = TYPE_STYLES[toast.type] || TYPE_STYLES.success;
  const { Icon } = style;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-0 right-0 top-3 z-50 px-4 pt-safe"
    >
      <div className="mx-auto flex max-w-md justify-center">
        <div
          className={`pointer-events-auto flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-xl ${style.container}`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Icon className="h-4 w-4 shrink-0" />
            <p className="whitespace-normal break-words text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
              {toast.message}
            </p>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Đóng thông báo"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#FAFAFA]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
