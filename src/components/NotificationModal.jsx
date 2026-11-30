import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  Cake,
  CalendarClock,
  Flag,
  GraduationCap,
  Info,
  Repeat,
  Send,
  Smartphone,
  X,
} from "lucide-react";
import Modal from "./Modal.jsx";
import {
  buildDailyDigestBody,
  buildTodayReminderPreview,
  ensureNotificationPermission,
  getNotificationPermission,
  isIosDevice,
  isStandalonePwa,
  PERMISSION_STATUS,
  REMINDER_LEAD_OPTIONS,
  sendDeviceNotification,
} from "../utils/notifications.js";

const badgeTone = {
  emerald:
    "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  rose: "bg-rose-500/15 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  amber:
    "bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  zinc: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

export default function NotificationModal({
  isOpen,
  state,
  onClose,
  onUpdateSettings,
}) {
  const [permission, setPermission] = useState(() => getNotificationPermission());
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPermission(getNotificationPermission());
    setFeedback(null);
  }, [isOpen]);

  const preview = useMemo(
    () => (isOpen ? buildTodayReminderPreview(state) : null),
    [isOpen, state],
  );

  if (!isOpen) return null;

  const enabled = Boolean(state.settings.notificationsEnabled);
  const leadMinutes = state.settings.reminderLeadMinutes ?? 15;
  const statusMeta = PERMISSION_STATUS[permission] || PERMISSION_STATUS.unsupported;
  const showIosPwaTip = isIosDevice() && !isStandalonePwa();

  const toggleNotifications = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (enabled) {
        await onUpdateSettings({ notificationsEnabled: false });
        setFeedback({ type: "info", text: "Đã tắt thông báo nhắc nhở." });
        return;
      }
      const check = await ensureNotificationPermission();
      setPermission(check.permission);
      if (!check.ok) {
        setFeedback({ type: "warn", text: check.message });
        return;
      }
      await onUpdateSettings({ notificationsEnabled: true });
      setFeedback({ type: "ok", text: "Đã bật nhắc nhở trên thiết bị." });
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const check = await ensureNotificationPermission();
      setPermission(check.permission);
      if (!check.ok) {
        setFeedback({ type: "warn", text: check.message });
        return;
      }
      if (!enabled) {
        await onUpdateSettings({ notificationsEnabled: true });
      }
      const sent = await sendDeviceNotification({
        title: "LifeOS · Nhắc nhở đang hoạt động",
        body: `Sẽ nhắc trước lịch học & kế hoạch ${leadMinutes} phút.`,
        tag: "lifeos-test-notification",
      });
      setFeedback(
        sent
          ? { type: "ok", text: "Đã gửi thông báo thử tới thiết bị." }
          : {
              type: "warn",
              text: "Không gửi được thông báo. Hãy kiểm tra quyền thông báo của trình duyệt.",
            },
      );
    } finally {
      setBusy(false);
    }
  };

  const sendTodayDigest = async () => {
    if (busy || !preview) return;
    setBusy(true);
    setFeedback(null);
    try {
      const check = await ensureNotificationPermission();
      setPermission(check.permission);
      if (!check.ok) {
        setFeedback({ type: "warn", text: check.message });
        return;
      }
      const digestBody = buildDailyDigestBody(preview);
      if (!digestBody) {
        setFeedback({
          type: "info",
          text: "Hôm nay chưa có lịch học, kế hoạch hay deadline nào cần nhắc.",
        });
        return;
      }
      const sent = await sendDeviceNotification({
        title: "Nhắc việc hôm nay · LifeOS",
        body: digestBody,
        tag: "lifeos-daily-digest",
      });
      setFeedback(
        sent
          ? { type: "ok", text: "Đã gửi thông báo tổng hợp việc hôm nay." }
          : { type: "warn", text: "Không gửi được thông báo tới thiết bị." },
      );
    } finally {
      setBusy(false);
    }
  };

  const totalItems = preview
    ? preview.lessons.length +
      preview.plans.length +
      preview.deadlines.length +
      preview.chores.length +
      preview.birthdays.length
    : 0;

  return (
    <Modal label="Thông báo nhắc nhở" onClose={onClose} centered>
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-200 bg-white p-5 text-zinc-900 shadow-2xl dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing
              size={18}
              className="text-sky-600 dark:text-sky-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-extrabold tracking-tight">
              Thông báo nhắc nhở
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thông báo nhắc nhở"
            className="rounded-xl p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm">Nhắc nhở trên thiết bị</strong>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeTone[statusMeta.tone]}`}
                >
                  {statusMeta.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Nhắc lịch học, kế hoạch có giờ, deadline, việc định kỳ, sinh nhật và khi hết giờ tập trung.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="Bật tắt thông báo nhắc nhở"
              disabled={busy}
              onClick={toggleNotifications}
              className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                enabled && permission === "granted"
                  ? "bg-[#3B82F6]"
                  : "bg-zinc-300 dark:bg-[#27272A]"
              }`}
            >
              <span
                className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${
                  enabled && permission === "granted" ? "left-6" : "left-1"
                }`}
              />
            </button>
          </div>

          <p className="flex items-start gap-2 rounded-2xl border border-zinc-200 bg-zinc-50/80 px-3 py-2.5 text-xs leading-relaxed text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B]/70 dark:text-zinc-400">
            <Info size={14} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span>
              Lưu ý: Nhắc nhở web chỉ tự kiểm tra khi ứng dụng đang mở hoặc khi bạn mở lại ứng dụng; trình duyệt không thể tự reo báo thức khi đã đóng hẳn app.
            </span>
          </p>

          {showIosPwaTip && (
            <p className="flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
              <Smartphone size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Trên iPhone/iPad, hãy bấm Chia sẻ &rarr; Thêm vào Màn hình chính rồi mở lại ứng dụng để thiết bị hỗ trợ thông báo.
              </span>
            </p>
          )}

          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Nhắc trước giờ học &amp; kế hoạch
            </span>
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {REMINDER_LEAD_OPTIONS.map((minutes) => {
                const active = leadMinutes === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onUpdateSettings({ reminderLeadMinutes: minutes })
                    }
                    className={`min-h-10 rounded-xl border text-xs font-bold transition ${
                      active
                        ? "border-sky-500 bg-sky-500/15 text-sky-700 dark:border-sky-400 dark:text-sky-200"
                        : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300"
                    }`}
                  >
                    {minutes === 0 ? "Đúng giờ" : `${minutes}p`}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Lịch học &amp; học thêm luôn được nhắc tối thiểu trước 30 phút.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={sendTest}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-[#3B82F6] px-3 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Send size={14} aria-hidden="true" />
              Gửi thông báo thử
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={sendTodayDigest}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-zinc-300 bg-zinc-50 px-3 text-xs font-bold text-zinc-800 hover:border-sky-400 disabled:opacity-50 dark:border-[#3f3f46] dark:bg-[#09090B] dark:text-zinc-100"
            >
              <Bell size={14} aria-hidden="true" />
              Nhắc việc hôm nay
            </button>
          </div>

          {feedback && (
            <p
              role={feedback.type === "warn" ? "alert" : "status"}
              className={`rounded-2xl px-3 py-2.5 text-xs font-medium ${
                feedback.type === "ok"
                  ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                  : feedback.type === "warn"
                    ? "bg-amber-500/15 text-amber-900 dark:text-amber-200"
                    : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              }`}
            >
              {feedback.text}
            </p>
          )}

          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                Mốc nhắc hôm nay
              </span>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {totalItems} mục
              </span>
            </div>
            {totalItems === 0 ? (
              <p className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <BellOff size={13} aria-hidden="true" />
                Không có lịch hay deadline tồn đọng hôm nay.
              </p>
            ) : (
              <ul className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                {preview.lessons.map((lesson) => (
                  <li
                    key={`lesson-${lesson.id}`}
                    className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300"
                  >
                    <GraduationCap
                      size={13}
                      className="shrink-0 text-sky-600 dark:text-sky-400"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{lesson.subject}</span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {lesson.startTime}
                    </span>
                  </li>
                ))}
                {preview.plans.map((plan) => (
                  <li
                    key={`plan-${plan.id}`}
                    className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300"
                  >
                    <CalendarClock
                      size={13}
                      className="shrink-0 text-violet-600 dark:text-violet-400"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{plan.title}</span>
                    {plan.startTime && (
                      <span className="font-mono text-[11px] text-zinc-500">
                        {plan.startTime}
                      </span>
                    )}
                  </li>
                ))}
                {preview.deadlines.map((item) => (
                  <li
                    key={`dl-${item.id}`}
                    className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300"
                  >
                    <Flag
                      size={13}
                      className="shrink-0 text-rose-600 dark:text-rose-400"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{item.title}</span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {item.dueDate.slice(5)}
                    </span>
                  </li>
                ))}
                {preview.chores.map((chore) => (
                  <li
                    key={`chore-${chore.id}`}
                    className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300"
                  >
                    <Repeat
                      size={13}
                      className="shrink-0 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{chore.title}</span>
                  </li>
                ))}
                {preview.birthdays.map((bday) => (
                  <li
                    key={`bday-${bday.id}`}
                    className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300"
                  >
                    <Cake
                      size={13}
                      className="shrink-0 text-pink-600 dark:text-pink-400"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      Sinh nhật {bday.name}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
