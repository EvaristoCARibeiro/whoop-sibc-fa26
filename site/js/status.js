// Pure: stored suggestions + this week's workouts -> DONE / MISSED / AWAITING SYNC / PLANNED / EXTRA
// (spec 13.16.4). No clock: pass now. lastSyncAt is a Date or null (unknown: nothing becomes MISSED).
import { SUGGESTION_CONFIG as C } from "./constants.js";
import { classifyWorkout } from "./metrics.js";
import { itemStart, itemEnd } from "./schedule.js";
import { dateKey } from "./time.js";

const MINUTE = 60000;

export function tolerance(durationMin) {
  return Math.max(C.START_END_TOLERANCE_FLOOR_MINUTES, C.START_END_TOLERANCE * durationMin) * MINUTE;
}

function span(workout) {
  const start = Date.parse(workout.start);
  const end = Date.parse(workout.end);
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? { start, end } : null;
}

export function matches(item, workout, ws) {
  const s = span(workout);
  if (!s || classifyWorkout(workout) !== item.type) return false;
  const start = itemStart(item, ws);
  const end = itemEnd(item, ws).getTime();
  const tol = tolerance(item.durationMin);
  const length = (s.end - s.start) / MINUTE;
  return dateKey(new Date(s.start)) === dateKey(start)
    && Math.abs(s.start - start.getTime()) <= tol
    && Math.abs(s.end - end) <= tol
    && length >= (1 - C.LENGTH_TOLERANCE) * item.durationMin
    && length <= (1 + C.LENGTH_TOLERANCE) * item.durationMin;
}

// The latest updated_at among the newest cycle and the loaded workouts, or null.
export function lastSyncAt(cycle, workouts) {
  const times = [cycle?.updated_at, ...(workouts ?? []).map((w) => w.updated_at)].map((t) => Date.parse(t)).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : null;
}

// Returns entries sorted by time: { kind: "suggestion", item, status, workout? } and { kind: "extra", workout }.
export function deriveStatuses(items, workouts, now, syncAt, { types, ws }) {
  const considered = workouts.filter((w) => span(w) && Date.parse(w.start) >= ws.getTime() && types.includes(classifyWorkout(w)));
  const used = new Set();
  const ordered = [...items].sort((a, b) => a.day - b.day || a.startMin - b.startMin);
  const entries = ordered.map((item) => {
    const target = itemStart(item, ws).getTime();
    let best = null;
    for (const w of considered) {
      if (used.has(w) || !matches(item, w, ws)) continue;
      if (!best || Math.abs(Date.parse(w.start) - target) < Math.abs(Date.parse(best.start) - target)) best = w;
    }
    if (best) {
      used.add(best);
      return { kind: "suggestion", item, status: "DONE", workout: best, at: Date.parse(best.start) };
    }
    const deadline = itemEnd(item, ws).getTime() + tolerance(item.durationMin);
    let status = "PLANNED";
    if (now.getTime() > deadline) status = syncAt && syncAt.getTime() > deadline ? "MISSED" : "AWAITING SYNC";
    return { kind: "suggestion", item, status, at: target };
  });
  for (const w of considered) if (!used.has(w)) entries.push({ kind: "extra", workout: w, at: Date.parse(w.start) });
  return entries.sort((a, b) => a.at - b.at);
}

// Today's planned sessions done out of planned, as a percent; null when nothing is planned today.
export function dailyPercent(entries, now, ws) {
  const today = dateKey(now);
  const mine = entries.filter((e) => e.kind === "suggestion" && dateKey(itemStart(e.item, ws)) === today);
  if (!mine.length) return null;
  return (mine.filter((e) => e.status === "DONE").length / mine.length) * 100;
}
