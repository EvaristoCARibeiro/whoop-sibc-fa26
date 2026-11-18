// Pure: plan + schedule + this week's workouts -> the Plan Progress page view model (13.15, 13.16.5).
// While workouts are loading or failed, a session whose time has passed shows "—" (never a guess).
import { weekStart, formatHMMSS } from "./time.js";
import { classifyWorkout } from "./metrics.js";
import { formatTime } from "./today.js";
import { ghost } from "./planned-rows.js";
import { explainDayStrain } from "./predict-day-strain.js";
import { sumSeconds } from "./metrics.js";
import { targetMinutes } from "./ideal-week.js";
import { itemEnd } from "./schedule.js";
import { percentBlock } from "./plan-card.js";
import { deriveStatuses, dailyPercent } from "./status.js";
import { weekdayIndex, addDays, dateKey } from "./time.js";
import { weekStrip, weekRangeLabel, summaryTiles, pace, storedEntries, dayEntries, dayPercent, dayVerdict, shortDate } from "./week-view.js";

const DASH = "—";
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

// --- rows (the shared activity row; rendered by entry-row.js)

const CAPTION = { DONE: ["DONE", "done"], EXTRA: ["EXTRA", "extra"], MISSED: ["MISSED", "missed"], PLANNED: ["PLANNED", ""], "AWAITING SYNC": ["AWAITING SYNC", ""] };
const caption = (status) => ({ text: CAPTION[status][0], tone: CAPTION[status][1] });

function workoutRow(workout, status) {
  const label = String(workout.sport_name ?? "").trim().toUpperCase() || "ACTIVITY";
  const strain = workout.score_state === "SCORED" && typeof workout.score?.strain === "number" ? workout.score.strain.toFixed(1) : "–";
  const start = formatTime(workout.start);
  const end = formatTime(workout.end);
  return {
    at: Date.parse(workout.start),
    row: {
      kind: "workout",
      type: classifyWorkout(workout),
      label,
      badge: strain,
      start,
      end,
      caption: caption(status),
      ariaLabel: `${label.toLowerCase()}, strain ${strain === "–" ? "not scored yet" : strain}, ${start} to ${end ?? "now"}, ${status.toLowerCase()}`,
    },
  };
}

function ghostRow(item, ws, state, captionValue, prediction) {
  const entry = ghost(item, ws, state, prediction);
  return { at: entry.at, row: { ...entry.row, caption: captionValue, ariaLabel: `${entry.row.ariaLabel}, ${captionValue.text === DASH ? "not checked yet" : captionValue.text.toLowerCase()}` } };
}

const GHOST_STATE = { PLANNED: "planned", "AWAITING SYNC": "awaiting", MISSED: "missed" };

// One entry from deriveStatuses -> { at, row }.
export function entryRow(entry, ws, prediction = null) {
  if (entry.kind === "extra") return workoutRow(entry.workout, "EXTRA");
  if (entry.status === "DONE") return workoutRow(entry.workout, "DONE");
  return ghostRow(entry.item, ws, GHOST_STATE[entry.status], caption(entry.status), prediction);
}

// While workouts load (or after a failure): a session whose time has passed shows "—", never a guess.
export function storedRow(item, ws, now, prediction = null) {
  const due = itemEnd(item, ws) <= now;
  return ghostRow(item, ws, due ? "pending" : "planned", due ? { text: DASH, tone: "" } : caption("PLANNED"), prediction);
}

const byTime = (list) => [...list].sort((a, b) => a.at - b.at);

// The week grouped by day, days without rows left out.
export function groupByDay(entries, ws, now) {
  const today = weekdayIndex(now);
  const groups = [];
  for (let d = 0; d < 7; d++) {
    const rows = byTime(entries.filter((e) => weekdayIndex(new Date(e.at)) === d && e.at >= ws.getTime() && e.at < addDays(ws, 7).getTime())).map((e) => e.row);
    if (rows.length) groups.push({ heading: `${d === today ? "TODAY · " : ""}${shortDate(addDays(ws, d))}`, rows });
  }
  return groups;
}

// workouts: an array once loaded, or null while loading or after a failure. syncAt: Date or null.
export function buildProgressViewModel({ plan, schedule, workouts, now, syncAt = null, prediction = null }) {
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
    groups: groupByDay(entries ? entries.map((e) => entryRow(e, ws, prediction)) : items.map((item) => storedRow(item, ws, now, prediction)), ws, now),
  };
}

// The Daily Report for one day of this week (dayKey YYYY-MM-DD).
// The ring on the Daily Report. finishedDays null = loading or failed. Past days: not shown.
export function predictedRing({ items, entries, day, today, finishedDays, strainSoFar }) {
  if (day < today) return { show: false };
  const missed = new Set((entries ?? []).filter((e) => e.kind === "suggestion" && e.status === "MISSED").map((e) => e.item.id));
  const plannedItems = items.filter((i) => i.day === day && !missed.has(i.id));
  const result = finishedDays
    ? explainDayStrain({ plannedItems, finishedDays, strainSoFar, isToday: day === today })
    : { value: null, step: "cycle history loading or failed", days: 0 };
  const value = result.value;
  return {
    show: true,
    value,
    display: value === null ? "–" : value.toFixed(1),
    ariaLabel: value === null ? "Predicted strain unavailable" : `Predicted strain ${value.toFixed(1)} out of 21`,
    step: result.step,
    days: result.days,
  };
}

export function buildDayViewModel({ plan, schedule, workouts, now, syncAt = null, dayKey, prediction = null, finishedDays = null, strainSoFar = null }) {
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
    predicted: predictedRing({ items, entries: all, day, today, finishedDays, strainSoFar }),
    strip,
    percent: percentBlock(mine ? dayPercent(mine) : null),
    verdict: summary?.verdict ?? null,
    counts: summary ? summary.counts : DASH,
    activities: byTime(mine
      ? mine.map((e) => entryRow(e, ws, prediction))
      : items.filter((i) => i.day === day).map((item) => storedRow(item, ws, now, prediction))).map((e) => e.row),
  };
}
