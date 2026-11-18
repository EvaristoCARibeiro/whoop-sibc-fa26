// Pure: the predicted strain shown on planned (ghost) rows. No network, no clock (pass now).
import { classifyWorkout } from "./metrics.js";
import { weekStart, addDays } from "./time.js";

export const MIN_STRAIN_SAMPLES = 1;
const TYPES = ["strain", "recovery"];

// The history window: from the Monday four weeks before this week's Monday, through now.
export function historyStart(now) {
  return addDays(weekStart(now), -28);
}

function scoredStrain(workout) {
  if (workout?.score_state !== "SCORED") return null;
  const strain = workout.score?.strain;
  return typeof strain === "number" && Number.isFinite(strain) ? strain : null;
}

function inWindow(workout, now) {
  const start = Date.parse(workout?.start);
  return Number.isFinite(start) && start >= historyStart(now).getTime() && start <= now.getTime();
}

// For one type: how many records, how many usable, and the average (or null with a reason).
export function strainReport(workouts, type, now) {
  const mine = (workouts ?? []).filter((w) => inWindow(w, now) && classifyWorkout(w) === type);
  const values = mine.map(scoredStrain).filter((v) => v !== null);
  if (values.length < MIN_STRAIN_SAMPLES) return { records: mine.length, scored: values.length, average: null, reason: `no scored ${type} workouts` };
  const average = Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10;
  return { records: mine.length, scored: values.length, average, reason: null };
}

// The plain average of score.strain over earlier scored workouts of this type, one decimal; null if none.
export function predictStrain(workouts, type, now) {
  return strainReport(workouts, type, now).average;
}

// { strain, recovery }: numbers or null. null history (loading or failed) gives nulls.
export function predictions(workouts, now) {
  return Object.fromEntries(TYPES.map((t) => [t, workouts ? predictStrain(workouts, t, now) : null]));
}

// The badge text: "7.2", or a dash when there is nothing to average.
export function predictionBadge(value) {
  return value === null || value === undefined ? "–" : value.toFixed(1);
}
