// Local-time date math. Built with the Date constructor on calendar days, so daylight-saving
// changes never shift a boundary. Pure: every function takes the moment it works from.
import { WEEK_START_DAY } from "./constants.js";

// Monday = 0 ... Sunday = 6.
export function weekdayIndex(date) {
  return (date.getDay() + 6) % 7;
}

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function weekStart(now) {
  return addDays(startOfDay(now), -((weekdayIndex(now) - WEEK_START_DAY + 7) % 7));
}

// The four complete weeks before the current one.
export function fourWeekWindow(now) {
  const end = weekStart(now);
  return { start: addDays(end, -28), end };
}

// Days after today until the week ends (0 on the last day).
export function daysLeftInWeek(now) {
  return 6 - ((weekdayIndex(now) - WEEK_START_DAY + 7) % 7);
}

// Minutes as H:MM, rounded to the nearest minute. Hours may exceed one digit.
export function formatHMM(minutes) {
  const total = Math.round(minutes);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Seconds as H:MM:SS. Hours may exceed one digit.
export function formatHMMSS(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const pad = (n) => String(n).padStart(2, "0");
  return `${Math.floor(total / 3600)}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

// Minutes after midnight as h:mm AM/PM.
export function formatClock(minutes) {
  const h = Math.floor(minutes / 60) % 24;
  const m = String(minutes % 60).padStart(2, "0");
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? "AM" : "PM"}`;
}

// Local date as YYYY-MM-DD.
export function dateKey(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// A local moment: week start + day index + minutes after that day's midnight (DST safe).
export function atWeekMinute(weekStartDate, day, minutes) {
  return new Date(weekStartDate.getFullYear(), weekStartDate.getMonth(), weekStartDate.getDate() + day, 0, minutes);
}
