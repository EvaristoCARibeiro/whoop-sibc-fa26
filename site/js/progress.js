// Pure: plan + schedule + this week's workouts -> the Plan Progress page view model (13.15, 13.16.5).
// Statuses beyond PLANNED arrive in slice 4; until then a session whose time has passed shows "—".
import { weekStart, formatHMMSS, formatClock } from "./time.js";
import { sumSeconds } from "./metrics.js";
import { targetMinutes } from "./ideal-week.js";
import { itemEnd } from "./schedule.js";
import { percentBlock } from "./plan-card.js";

const DASH = "—";
const DAY_ABBR = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const DAY_FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const TYPES = ["strain", "recovery"];

export function ringLabel(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

function spokenTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return `${h ? `${part(h, "hour")} ` : ""}${part(m, "minute")} this week`;
}

export function progressFraction(seconds, targetSeconds) {
  if (seconds === null || targetSeconds <= 0) return 0;
  return Math.min(1, seconds / targetSeconds);
}

export function activityTimeCard(type, seconds) {
  const target = targetMinutes(type) * 60;
  const known = seconds !== null;
  return {
    type,
    name: type === "strain" ? "ANY STRAIN ACTIVITY TIME" : "ANY RECOVERY ACTIVITY TIME",
    soFar: known ? formatHMMSS(seconds) : DASH,
    ring: known ? ringLabel(seconds) : DASH,
    ringLabel: known ? spokenTime(seconds) : "Loading",
    target: formatHMMSS(target),
    progress: progressFraction(seconds, target),
    message: known && seconds === 0
      ? `Log an activity today to start working towards your ${type} activity time goal.`
      : null,
  };
}

export function suggestionCard(item, ws, now) {
  const due = itemEnd(item, ws) <= now;
  const kind = item.type === "strain" ? "strain activity" : "recovery activity";
  const time = formatClock(item.startMin);
  return {
    id: item.id,
    day: DAY_ABBR[item.day],
    title: kind.toUpperCase(),
    subtitle: `${time} · ~${item.durationMin} min`,
    status: due ? DASH : "PLANNED",
    style: due ? "due" : "planned",
    label: `${DAY_FULL[item.day]}, ${kind}, ${time}, about ${item.durationMin} minutes, ${due ? "not checked yet" : "planned"}`,
  };
}

// workouts: an array once loaded, or null while loading or after a failure.
export function buildProgressViewModel({ plan, schedule, workouts, now }) {
  const ws = weekStart(now);
  const types = TYPES.filter((t) => plan.activities.some((a) => a.type === t));
  const cards = types.map((type) => activityTimeCard(type, workouts ? sumSeconds(workouts, type, ws) : null));
  const weekly = workouts ? (cards.reduce((sum, c) => sum + c.progress, 0) / cards.length) * 100 : null;
  const items = [...(schedule?.items ?? [])].sort((a, b) => a.day - b.day || a.startMin - b.startMin);
  return {
    weekly: percentBlock(weekly),
    daily: percentBlock(null),
    cards,
    activities: items.map((item) => suggestionCard(item, ws, now)),
  };
}
