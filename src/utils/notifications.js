import { formatDateKey, getLogicalDateKey } from "./dateUtils.js";
import {
  daysUntilBirthday,
  getChoreStatus,
  getPlansForDate,
  isPlanCompletedOn,
} from "./scheduleUtils.js";
import { TIMETABLE_DAYS } from "./seedData.js";

const DELIVERED_KEY = "lifeos_notified_reminders_v1";
const MAX_DELIVERED_KEYS = 120;

export const REMINDER_LEAD_OPTIONS = [0, 5, 15, 30, 60];

export function isNotificationSupported() {
  return typeof window !== "undefined" && typeof window.Notification === "function";
}

export function getNotificationPermission() {
  if (!isNotificationSupported()) return "unsupported";
  return window.Notification.permission || "default";
}

export function isIosDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function isStandalonePwa() {
  if (typeof window === "undefined") return false;
  return (
    Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches) ||
    window.navigator?.standalone === true
  );
}

export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return "unsupported";
  const current = getNotificationPermission();
  if (current === "granted" || current === "denied") return current;
  try {
    return await window.Notification.requestPermission();
  } catch {
    return getNotificationPermission();
  }
}

export async function sendDeviceNotification({
  title,
  body = "",
  tag = "lifeos-reminder",
}) {
  if (!isNotificationSupported() || getNotificationPermission() !== "granted") {
    return false;
  }
  const options = {
    body,
    tag,
    icon: "/icon.svg",
    badge: "/icon.svg",
  };
  try {
    if ("serviceWorker" in navigator && navigator.serviceWorker) {
      const registration =
        (await navigator.serviceWorker.getRegistration?.()) ??
        (navigator.serviceWorker.controller ? await navigator.serviceWorker.ready : null);
      if (registration?.showNotification) {
        await registration.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall back to direct window.Notification when service worker is unavailable.
  }
  try {
    new window.Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

function parseTimeOnDate(now, time) {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [hour, minute] = time.split(":").map(Number);
  const date = new Date(now);
  date.setHours(hour, minute, 0, 0);
  return +date;
}

export function readDeliveredReminderKeys(storage = window?.localStorage) {
  try {
    const raw = storage?.getItem?.(DELIVERED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

export function writeDeliveredReminderKeys(keys, storage = window?.localStorage) {
  try {
    const list = [...keys].slice(-MAX_DELIVERED_KEYS);
    storage?.setItem?.(DELIVERED_KEY, JSON.stringify(list));
  } catch {
    // Ignore quota errors on private browsing tabs.
  }
}

/**
 * Compute all due device notifications at `nowMs` without duplicating `deliveredKeys`.
 */
export function collectDueReminders(state, nowMs, deliveredKeys = new Set()) {
  if (!state?.settings?.notificationsEnabled) return [];
  const now = new Date(nowMs);
  const resetHour = state.settings.resetHour ?? 4;
  const leadMinutes = state.settings.reminderLeadMinutes ?? 15;
  const leadMs = leadMinutes * 60000;
  const calendarTodayKey = formatDateKey(now);
  const activeTodayKey = getLogicalDateKey(now, resetHour);
  const due = [];

  // Older versions stored the item count in deadline and chore summary keys.
  const delivered = new Set(
    [...deliveredKeys].map((key) =>
      typeof key === "string"
        ? key.replace(/^(deadlines|chores):(\d{4}-\d{2}-\d{2}):\d+$/, "$1:$2")
        : key,
    ),
  );
  const pushIfNew = (item) => {
    if (!delivered.has(item.key)) due.push(item);
  };

  // 1. Upcoming timetable lessons within lead window (always at least 30 minutes before class)
  const dayKey = TIMETABLE_DAYS[(now.getDay() + 6) % 7];
  const lessons = state.timetable?.[dayKey] || [];
  const lessonLeadMs = Math.max(leadMs, 30 * 60000);
  for (const lesson of lessons) {
    const startMs = parseTimeOnDate(now, lesson.startTime);
    if (startMs === null) continue;
    if (nowMs >= startMs - lessonLeadMs && nowMs <= startMs + 5 * 60000) {
      const minutesLeft = Math.max(0, Math.round((startMs - nowMs) / 60000));
      pushIfNew({
        key: `lesson:${calendarTodayKey}:${lesson.id}:${lesson.startTime}`,
        title:
          minutesLeft > 0
            ? `Sắp tới giờ đi học (${minutesLeft} phút nữa)`
            : "Đến giờ học",
        body: `${lesson.subject} · ${lesson.startTime}–${lesson.endTime}`,
        tag: `lifeos-lesson-${lesson.id}`,
      });
    }
  }

  // 2. Upcoming timed schedule plans today within lead window
  const todayPlans = getPlansForDate(state.schedulePlans || [], calendarTodayKey);
  for (const plan of todayPlans) {
    if (isPlanCompletedOn(plan, calendarTodayKey) || !plan.startTime) continue;
    const startMs = parseTimeOnDate(now, plan.startTime);
    if (startMs === null) continue;
    if (nowMs >= startMs - leadMs && nowMs <= startMs + 5 * 60000) {
      const minutesLeft = Math.max(0, Math.round((startMs - nowMs) / 60000));
      pushIfNew({
        key: `plan:${calendarTodayKey}:${plan.id}:${plan.startTime}`,
        title:
          minutesLeft > 0
            ? `Sắp tới kế hoạch (${minutesLeft} phút nữa)`
            : "Đến giờ thực hiện kế hoạch",
        body: `${plan.title} · ${plan.startTime}`,
        tag: `lifeos-plan-${plan.id}`,
      });
    }
  }

  // 3. Urgent / overdue uncompleted deadlines (daily summary)
  const urgentDeadlines = (state.deadlines || [])
    .filter((item) => !item.completed && item.dueDate <= activeTodayKey)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (urgentDeadlines.length > 0) {
    pushIfNew({
      key: `deadlines:${activeTodayKey}`,
      title: `Deadline cần xử lý (${urgentDeadlines.length})`,
      body:
        urgentDeadlines.length === 1
          ? urgentDeadlines[0].title
          : `${urgentDeadlines[0].title} và ${urgentDeadlines.length - 1} mục khác`,
      tag: `lifeos-deadlines-${activeTodayKey}`,
    });
  }

  // 4. Recurring chores due today (daily summary)
  const dueChores = (state.recurringChores || []).filter(
    (chore) => getChoreStatus(chore, calendarTodayKey).isDue,
  );
  if (dueChores.length > 0) {
    pushIfNew({
      key: `chores:${calendarTodayKey}`,
      title: `Việc định kỳ tới hạn (${dueChores.length})`,
      body:
        dueChores.length === 1
          ? dueChores[0].title
          : `${dueChores[0].title} và ${dueChores.length - 1} việc khác`,
      tag: `lifeos-chores-${calendarTodayKey}`,
    });
  }

  // 5. Birthdays today
  for (const entry of state.birthdays || []) {
    if (daysUntilBirthday(entry, calendarTodayKey) === 0) {
      pushIfNew({
        key: `birthday:${calendarTodayKey}:${entry.id}`,
        title: "Sinh nhật hôm nay",
        body: `Hôm nay là sinh nhật ${entry.name}`,
        tag: `lifeos-birthday-${entry.id}`,
      });
    }
  }

  // 6. Bedtime reminder from 22:00 if not currently sleeping
  if (now.getHours() >= 22 && !state.profile?.sleepingSince) {
    pushIfNew({
      key: `bedtime:${activeTodayKey}`,
      title: "Đến giờ nghỉ ngơi",
      body: "Đã qua 22:00. Hoàn tất checklist trước khi ngủ và bấm Đi ngủ nhé.",
      tag: `lifeos-bedtime-${activeTodayKey}`,
    });
  }

  return due;
}

/**
 * Summarize today's active reminder items for the Reminder modal and manual digest push.
 */
export function buildTodayReminderPreview(state, nowMs = Date.now()) {
  const now = new Date(nowMs);
  const resetHour = state?.settings?.resetHour ?? 4;
  const calendarTodayKey = formatDateKey(now);
  const activeTodayKey = getLogicalDateKey(now, resetHour);
  const dayKey = TIMETABLE_DAYS[(now.getDay() + 6) % 7];

  const lessons = [...(state?.timetable?.[dayKey] || [])]
    .filter((lesson) => {
      const endMs = parseTimeOnDate(now, lesson.endTime || lesson.startTime);
      return endMs === null || endMs >= nowMs;
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const schedulePlans = state?.schedulePlans || [];
  const plans = [
    ...getPlansForDate(schedulePlans, calendarTodayKey).filter(
      (plan) => plan.startTime && !isPlanCompletedOn(plan, calendarTodayKey),
    ),
    ...getPlansForDate(schedulePlans, activeTodayKey).filter(
      (plan) => !plan.startTime && !isPlanCompletedOn(plan, activeTodayKey),
    ),
  ];

  const deadlines = (state?.deadlines || [])
    .filter((item) => !item.completed && item.dueDate <= activeTodayKey)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const chores = (state?.recurringChores || []).filter(
    (chore) => getChoreStatus(chore, calendarTodayKey).isDue,
  );

  const birthdays = (state?.birthdays || []).filter(
    (entry) => daysUntilBirthday(entry, calendarTodayKey) === 0,
  );

  return { lessons, plans, deadlines, chores, birthdays };
}

export function buildDailyDigestBody(preview) {
  const parts = [];
  if (preview.deadlines.length)
    parts.push(`${preview.deadlines.length} deadline`);
  if (preview.plans.length)
    parts.push(`${preview.plans.length} kế hoạch`);
  if (preview.lessons.length)
    parts.push(`${preview.lessons.length} tiết học`);
  if (preview.chores.length)
    parts.push(`${preview.chores.length} việc định kỳ`);
  if (preview.birthdays.length)
    parts.push(`${preview.birthdays.length} sinh nhật`);
  if (parts.length === 0) return "";
  return `Hôm nay có: ${parts.join(", ")}.`;
}

export function getFocusCompletionBody(notices) {
  return (
    notices.findLast((item) => item.message?.startsWith("Hoàn thành"))?.message ||
    notices.at(-1)?.message ||
    "Đã hoàn thành phiên tập trung trên LifeOS."
  );
}

export const PERMISSION_STATUS = {
  granted: { label: "Đã cấp quyền", tone: "emerald" },
  denied: { label: "Đang bị chặn", tone: "rose" },
  default: { label: "Chưa cấp quyền", tone: "amber" },
  unsupported: { label: "Không hỗ trợ", tone: "zinc" },
};

export async function ensureNotificationPermission() {
  if (!isNotificationSupported()) {
    return { ok: false, permission: "unsupported", message: "Trình duyệt hiện tại chưa hỗ trợ Web Notification." };
  }
  const permission = await requestNotificationPermission();
  if (permission === "granted") {
    return { ok: true, permission, message: "Thiết bị đã sẵn sàng nhận thông báo nhắc nhở." };
  }
  if (permission === "denied") {
    return {
      ok: false,
      permission,
      message: "Thông báo đang bị chặn. Hãy mở quyền Thông báo cho LifeOS trong cài đặt trình duyệt/thiết bị.",
    };
  }
  return {
    ok: false,
    permission,
    message: "Bạn chưa cho phép gửi thông báo trên thiết bị.",
  };
}
