import { addDaysToKey, formatDateKey } from "./dateUtils.js";
import { isRecurringFrequency } from "./scheduleUtils.js";

function escapeIcsText(value = "") {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|[\r\n]/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function formatIcsDate(dateKey) {
  return dateKey.replace(/-/g, "");
}

function foldLine(line) {
  // RFC 5545 counts UTF-8 octets, including the continuation space.
  let result = "";
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const char of line) {
    if ((char < " " && char !== "\t") || char === "\u007f") continue;
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}

function formatIcsTimestamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function resolveEndSchedule(plan) {
  let endDate = plan.date;
  let endTime = plan.endTime;
  if (plan.startTime && !endTime) {
    const [hour, minute] = plan.startTime.split(":");
    if (hour === "23") endDate = addDaysToKey(plan.date, 1);
    endTime = String((Number(hour) + 1) % 24).padStart(2, "0") + ":" + minute;
  }
  return { endDate, endTime };
}

export function getExportablePlans(plans, now = new Date()) {
  const today = formatDateKey(now);
  const clock = now.toTimeString().slice(0, 5);
  return plans.filter((plan) => {
    if (isRecurringFrequency(plan.repeat)) return true;
    if (plan.completed) return false;
    const { endDate, endTime } = resolveEndSchedule(plan);
    return endDate > today || (endDate === today && (!endTime || endTime > clock));
  });
}

export const getExportableSchedulePlans = getExportablePlans;

export function buildScheduleIcs(
  plans,
  now = new Date(),
  reminderLeadMinutes = 15,
) {
  const stamp = formatIcsTimestamp(now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LifeOS//Schedule//VI",
    "CALSCALE:GREGORIAN",
  ];

  for (const plan of getExportablePlans(plans, now)) {
    const { endDate, endTime } = resolveEndSchedule(plan);
    const dateDigits = formatIcsDate(plan.date);
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeIcsText(plan.id)}@lifeos.local`);
    lines.push(`DTSTAMP:${stamp}`);

    if (plan.startTime) {
      const startDigits = `${plan.startTime.replace(":", "")}00`;
      const endDigits = endTime.replace(":", "") + "00";
      lines.push(`DTSTART:${dateDigits}T${startDigits}`);
      lines.push(`DTEND:${formatIcsDate(endDate)}T${endDigits}`);
    } else {
      const nextDateDigits = formatIcsDate(addDaysToKey(plan.date, 1));
      lines.push(`DTSTART;VALUE=DATE:${dateDigits}`);
      lines.push(`DTEND;VALUE=DATE:${nextDateDigits}`);
    }

    if (isRecurringFrequency(plan.repeat))
      lines.push(`RRULE:FREQ=${plan.repeat.toUpperCase()}`);
    lines.push(`SUMMARY:${escapeIcsText(plan.title)}`);
    if (plan.location) {
      lines.push(`LOCATION:${escapeIcsText(plan.location)}`);
    }
    if (plan.note) {
      lines.push(`DESCRIPTION:${escapeIcsText(plan.note)}`);
    }
    if (plan.startTime && Number.isInteger(reminderLeadMinutes) && reminderLeadMinutes >= 0) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:Nhắc việc: ${escapeIcsText(plan.title)}`,
        `TRIGGER:${reminderLeadMinutes === 0 ? "PT0M" : `-PT${reminderLeadMinutes}M`}`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}

export function downloadScheduleIcs(
  plans,
  filename = "lifeos-lich-trinh.ics",
  reminderLeadMinutes = 15,
) {
  const content = buildScheduleIcs(plans, new Date(), reminderLeadMinutes);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
