// Pure: workouts -> the Plan Details metric cards. No network, no clock (pass now).
import { METRICS, RECOVERY_SPORT_NAMES } from "./constants.js";
import { fourWeekWindow, formatHMM } from "./time.js";

const DASH = "—";

export function classifyWorkout(workout) {
  const name = (workout.sport_name ?? "").trim().toLowerCase();
  return RECOVERY_SPORT_NAMES.includes(name) ? "recovery" : "strain";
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
