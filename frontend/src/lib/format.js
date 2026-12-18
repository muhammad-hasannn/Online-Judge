// Small display helpers. No API calls here.

/** ISO UTC string -> local date and time, e.g. "Dec 11, 2026, 6:10 PM". */
export function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Date only, e.g. "Dec 11, 2026". */
export function formatDay(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** 1000 -> "1 second", 1500 -> "1.5 seconds" (problem page header). */
export function formatTimeLong(timeLimitMs) {
  const seconds = timeLimitMs / 1000;
  const text = Number.isInteger(seconds) ? String(seconds) : seconds.toFixed(1);
  return `${text} ${seconds === 1 ? "second" : "seconds"}`;
}

/** 256 -> "256 megabytes" */
export function formatMemoryLong(memoryLimitMB) {
  return `${memoryLimitMB} megabytes`;
}

/** Trim + uppercase a problem code before sending or displaying it. */
export function normalizeCode(code) {
  return String(code || "").trim().toUpperCase();
}
