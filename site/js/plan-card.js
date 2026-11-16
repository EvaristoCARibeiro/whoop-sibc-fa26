// Pure: plan data -> My Plan card view model. No DOM, no storage, no clock (pass now).
import { PLAN_NAME, SAMPLE_DAILY_PERCENT, METRICS } from "./constants.js";
import { SAMPLE_GOALS } from "./plan-sample.js";
import { daysLeftInWeek, formatHMM } from "./time.js";

const DASH = "—";

function clampPercent(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function daysLeftLabel(days) {
  if (days <= 0) return "Last day of the week";
  return `${days} ${days === 1 ? "day" : "days"} left this week`;
}

export function goalViewModel(goal) {
  if (goal.kind === "days-count") {
    const n = Math.min(7, Math.max(0, goal.value));
    return { id: goal.id, label: goal.label, kind: goal.kind, display: `${n}/7`, filled: n, progress: n / 7 };
  }
  if (goal.kind === "cumulative") {
    const known = typeof goal.value === "number";
    const progress = known && goal.target > 0 ? Math.min(1, goal.value / goal.target) : 0;
    return { id: goal.id, label: goal.label, kind: goal.kind, display: known ? formatHMM(goal.value) : DASH, progress };
  }
  return { id: goal.id, label: goal.label, kind: "snapshot", display: typeof goal.value === "number" ? goal.value.toFixed(1) : DASH, progress: null };
}

export function percentBlock(value) {
  const percent = clampPercent(value);
  return { value: percent, display: percent === null ? DASH : String(percent) };
}

// Weekly % = average progress of non-snapshot goals (placeholder rule until the owner defines it).
export function weeklyPercent(goals) {
  const scored = goals.filter((g) => g.progress !== null);
  if (!scored.length) return null;
  return (scored.reduce((sum, g) => sum + g.progress, 0) / scored.length) * 100;
}

function activityGoal(activity, weekMinutes) {
  const metric = METRICS.find((m) => m.type === activity.type);
  const name = activity.type === "recovery" ? "Any Recovery Activity Time" : "Any Strain Activity Time";
  // Minutes so far this week; null while loading or after a failure.
  const value = weekMinutes ? weekMinutes[activity.type] ?? null : null;
  return { id: `${activity.type}-time`, label: name, kind: "cumulative", value, target: metric?.targetMinutes ?? 0 };
}

export function buildPlanCardViewModel({ sample = false, savedPlan = null, now, weekMinutes = null, daily = null }) {
  if (!sample && !savedPlan) return { mode: "empty" };
  const rawGoals = sample
    ? SAMPLE_GOALS
    : [...savedPlan.activities].sort((a, b) => (a.type === "strain" ? -1 : 1) - (b.type === "strain" ? -1 : 1)).map((a) => activityGoal(a, weekMinutes));
  const goals = rawGoals.map(goalViewModel);
  return {
    mode: "plan",
    name: PLAN_NAME,
    daysLeft: daysLeftLabel(daysLeftInWeek(now)),
    weekly: percentBlock(sample || weekMinutes ? weeklyPercent(goals) : null),
    daily: percentBlock(sample ? SAMPLE_DAILY_PERCENT : daily),
    goals,
  };
}
