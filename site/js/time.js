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
