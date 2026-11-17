// Pure: plan + schedule + this week's workouts -> the Plan Progress page view model (13.15, 13.16.5).
// While workouts are loading or failed, a session whose time has passed shows "—" (never a guess).
import { weekStart, formatHMMSS, formatClock } from "./time.js";
import { sumSeconds } from "./metrics.js";
import { targetMinutes } from "./ideal-week.js";
import { itemEnd } from "./schedule.js";
import { percentBlock } from "./plan-card.js";
import { deriveStatuses, dailyPercent } from "./status.js";
import { weekdayIndex, addDays, dateKey } from "./time.js";
import { weekStrip, weekRangeLabel, summaryTiles, pace, storedEntries, dayEntries, dayPercent, dayVerdict, shortDate } from "./week-view.js";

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

const STYLE = { PLANNED: "planned", "AWAITING SYNC": "planned", DONE: "done", MISSED: "missed", EXTRA: "extra" };

function actual(workout) {
  const start = new Date(workout.start);
  const minutes = Math.round((Date.parse(workout.end) - start.getTime()) / 60000);
  return { day: weekdayIndex(start), clock: formatClock(start.getHours() * 60 + start.getMinutes()), minutes };
}

export function entryCard(entry, ws) {
  if (entry.kind === "extra") {
    const a = actual(entry.workout);
    const title = String(entry.workout.sport_name ?? "").trim().toUpperCase() || "ACTIVITY";
    return {
      id: `extra-${entry.workout.id ?? entry.at}`,
      day: DAY_ABBR[a.day],
      title,
      subtitle: `${a.clock} · ${a.minutes} min`,
      status: "EXTRA",
      style: "extra",
      label: `${DAY_FULL[a.day]}, ${title.toLowerCase()}, ${a.clock}, ${a.minutes} minutes, extra`,
    };
  }
  const { item, status } = entry;
  const kind = item.type === "strain" ? "strain activity" : "recovery activity";
  const done = status === "DONE" ? actual(entry.workout) : null;
  const time = done ? done.clock : formatClock(item.startMin);
  const length = done ? `${done.minutes} min` : `~${item.durationMin} min`;
  return {
    id: item.id,
    day: DAY_ABBR[item.day],
    title: kind.toUpperCase(),
    subtitle: `${time} · ${length}`,
    status,
    style: STYLE[status],
    label: `${DAY_FULL[item.day]}, ${kind}, ${time}, ${done ? `${done.minutes} minutes` : `about ${item.durationMin} minutes`}, ${status.toLowerCase()}`,
  };
}

// workouts: an array once loaded, or null while loading or after a failure. syncAt: Date or null.
export function buildProgressViewModel({ plan, schedule, workouts, now, syncAt = null }) {
  const ws = weekStart(now);
  const types = TYPES.filter((t) => plan.activities.some((a) => a.type === t));
  const items = [...(schedule?.items ?? [])].sort((a, b) => a.day - b.day || a.startMin - b.startMin);
  const entries = workouts ? deriveStatuses(items, workouts, now, syncAt, { types, ws }) : null;
  const cards = types.map((type) => {
    const seconds = workouts ? sumSeconds(workouts, type, ws) : null;
    const card = activityTimeCard(type, seconds);
    if (entries) {
      const minSessions = plan.activities.find((a) => a.type === type)?.minSessions ?? 1;
      card.pace = pace({ type, doneMin: Math.floor(seconds / 60), entries, items, minSessions });
    }
    return card;
  });
  const weekly = workouts ? (cards.reduce((sum, c) => sum + c.progress, 0) / cards.length) * 100 : null;
  return {
    weekly: percentBlock(weekly),
    daily: percentBlock(entries ? dailyPercent(entries, now, ws) : null),
    range: weekRangeLabel(ws),
    strip: weekStrip(entries ?? storedEntries(items), now, ws),
    tiles: summaryTiles(entries, items),
    cards,
    activities: entries ? entries.map((e) => entryCard(e, ws)) : items.map((item) => suggestionCard(item, ws, now)),
  };
}

// The Daily Report for one day of this week (dayKey YYYY-MM-DD).
export function buildDayViewModel({ plan, schedule, workouts, now, syncAt = null, dayKey }) {
  const ws = weekStart(now);
  const day = [0, 1, 2, 3, 4, 5, 6].find((d) => dateKey(addDays(ws, d)) === dayKey) ?? weekdayIndex(now);
  const today = weekdayIndex(now);
  const date = addDays(ws, day);
  const types = TYPES.filter((t) => plan.activities.some((a) => a.type === t));
  const items = [...(schedule?.items ?? [])].sort((a, b) => a.day - b.day || a.startMin - b.startMin);
  const all = workouts ? deriveStatuses(items, workouts, now, syncAt, { types, ws }) : null;
  const strip = weekStrip(all ?? storedEntries(items), now, ws).map((d) => ({ ...d, selected: d.day === day }));
  const mine = all ? dayEntries(all, day) : null;
  const summary = mine ? dayVerdict(mine, day, today) : null;
  return {
    dateLine: `${day === today ? "TODAY · " : ""}${shortDate(date)}`,
    strip,
    percent: percentBlock(mine ? dayPercent(mine) : null),
    verdict: summary?.verdict ?? null,
    counts: summary ? summary.counts : DASH,
    activities: mine
      ? mine.map((e) => entryCard(e, ws))
      : items.filter((i) => i.day === day).map((item) => suggestionCard(item, ws, now)),
  };
}
