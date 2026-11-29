const pad2 = (num) => String(num).padStart(2, "0");

/**
 * Format a Date object into local YYYY-MM-DD without UTC timezone drift.
 */
export function formatDateKey(date) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

/**
 * Compute logical date key (YYYY-MM-DD) accounting for resetHour (default 4 AM).
 * If current local hour < resetHour, it counts as the previous calendar day.
 */
export function getLogicalDateKey(date = new Date(), resetHour = 4) {
  const safeResetHour = Math.min(6, Math.max(0, Number(resetHour) || 0));
  const d = new Date(date.getTime());
  if (d.getHours() < safeResetHour) {
    d.setDate(d.getDate() - 1);
  }
  return formatDateKey(d);
}

/**
 * Parse a YYYY-MM-DD string into a local Date anchored at 12:00 PM (DST-safe).
 */
export function parseDateKey(dateKey) {
  if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return new Date();
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/**
 * Add (or subtract) calendar days from a YYYY-MM-DD key.
 */
export function addDaysToKey(dateKey, days) {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + days);
  return formatDateKey(d);
}

/**
 * Signed integer day difference: endKey - startKey.
 */
export function diffDaysBetweenKeys(startKey, endKey) {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((end.getTime() - start.getTime()) / msPerDay);
}

/**
 * Return an array of N date keys ending with anchorKey (oldest -> newest).
 */
export function getLastNDaysKeys(n, anchorKey) {
  const keys = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    keys.push(addDaysToKey(anchorKey, -i));
  }
  return keys;
}

/**
 * Format YYYY-MM-DD for UI display (e.g., "27/11/2026" or short "27/11").
 */
export function formatDisplayDate(dateKey, short = false) {
  if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return dateKey || "";
  }
  const [year, month, day] = dateKey.split("-");
  return short ? `${day}/${month}` : `${day}/${month}/${year}`;
}

/**
 * Get short Vietnamese weekday label from a YYYY-MM-DD key.
 */
export function getWeekdayShort(dateKey) {
  const labels = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const d = parseDateKey(dateKey);
  return labels[d.getDay()] || "";
}
