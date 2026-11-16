// Pure: workouts -> the Plan Details metric cards. No network, no clock (pass now).
import { METRICS, RECOVERY_SPORT_NAMES } from "./constants.js";
import { fourWeekWindow, formatHMM } from "./time.js";

const DASH = "—";

// The API's spelling may differ from the app's ("ice_bath", "Ice Bath"), so both sides are normalized.
export function normalizeSportName(name) {
  return String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const RECOVERY_NAMES = new Set(RECOVERY_SPORT_NAMES.map(normalizeSportName));

export function classifyWorkout(workout) {
  return RECOVERY_NAMES.has(normalizeSportName(workout.sport_name)) ? "recovery" : "strain";
}

// Minutes of one type's workouts that started in [start, end) and have a valid end.
export function sumMinutes(workouts, type, start, end) {
  let ms = 0;
  for (const w of workouts) {
    const s = Date.parse(w.start);
    const e = Date.parse(w.end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) continue;
    if (s < start.getTime() || s >= end.getTime()) continue;
    if (classifyWorkout(w) !== type) continue;
    ms += e - s;
  }
  return ms / 60000;
}

export function fourWeekAverage(workouts, type, now) {
  const { start, end } = fourWeekWindow(now);
  return sumMinutes(workouts, type, start, end) / 4;
}

// workouts: an array once loaded, or null while loading or after a failure.
export function buildMetricsViewModel(workouts, now) {
  return {
    count: METRICS.length,
    cards: METRICS.map((metric) => ({
      id: metric.id,
      type: metric.type,
      name: metric.name.toUpperCase(),
      average: workouts ? formatHMM(fourWeekAverage(workouts, metric.type, now)) : DASH,
      target: `${formatHMM(metric.targetMinutes)} hrs`,
    })),
  };
}

// Whole seconds of one type's workouts that started on or after `start` and have an end after their start.
export function sumSeconds(workouts, type, start) {
  let seconds = 0;
  for (const w of workouts) {
    const s = Date.parse(w.start);
    const e = Date.parse(w.end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s || s < start.getTime()) continue;
    if (classifyWorkout(w) !== type) continue;
    seconds += Math.floor((e - s) / 1000);
  }
  return seconds;
}
