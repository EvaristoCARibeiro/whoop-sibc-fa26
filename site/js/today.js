import { classifyWorkout } from "./metrics.js";
// Pure functions: WHOOP API JSON -> view model. No DOM, no network.
const DASH = "—";

function scoreOf(record) {
  return record?.score_state === "SCORED" ? record.score ?? null : null;
}

function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function recoveryBand(value) {
  if (value === null) return null;
  if (value >= 67) return "high";
  if (value >= 34) return "mid";
  return "low";
}

function percent(raw) {
  const value = num(raw);
  if (value === null) return { value: null, display: DASH };
  const rounded = Math.round(value);
  return { value: rounded, display: `${rounded}%` };
}

export function initialsOf(profile) {
  const first = profile?.first_name?.trim()?.[0];
  const last = profile?.last_name?.trim()?.[0];
  return first || last ? `${first ?? ""}${last ?? ""}`.toUpperCase() : "?";
}

function formatDuration(ms) {
  const minutes = Math.round(ms / 60000);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

export function formatTime(iso, timeZone) {
  if (!iso) return null;
  return new Date(iso)
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone })
    .replace(/ /g, " ");
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const localDay = (date, timeZone) => date.toLocaleDateString("en-CA", { timeZone });

// The start time, prefixed with "[Mon]" when it falls on an earlier calendar day than now.
// Without now, no prefix (keeps older callers unchanged).
export function startLabel(iso, now, timeZone) {
  const time = formatTime(iso, timeZone);
  if (!time || !now) return time;
  const start = new Date(iso);
  if (localDay(start, timeZone) === localDay(now, timeZone)) return time;
  const day = start.toLocaleDateString("en-US", { weekday: "short", timeZone });
  return `[${WEEKDAY.includes(day) ? day : WEEKDAY[start.getDay()]}] ${time}`;
}

function sleepBadge(record) {
  const stages = scoreOf(record)?.stage_summary;
  const inBed = num(stages?.total_in_bed_time_milli);
  const awake = num(stages?.total_awake_time_milli);
  return inBed === null || awake === null ? DASH : formatDuration(inBed - awake);
}

function workoutBadge(record) {
  const strain = num(scoreOf(record)?.strain);
  return strain === null ? DASH : strain.toFixed(1);
}

// Rows with their start time (ms), for merging planned ghost rows in by time.
export function activityEntries({ cycle, sleep, sleeps, workouts }, timeZone, now) {
  const cycleStart = cycle ? Date.parse(cycle.start) : NaN;
  const inCycle = (record) => Date.parse(record.start) >= cycleStart;
  const sleepRecords = [...(sleep ? [sleep] : []), ...(sleeps ?? []).filter(inCycle)];
  const entries = [
    ...sleepRecords.map((record) => ({ record, workout: false })),
    ...(workouts ?? []).filter(inCycle).map((record) => ({ record, workout: true })),
  ];
  const seen = new Set();
  return entries
    .filter(({ record }) => !seen.has(record.id) && seen.add(record.id))
    .sort((a, b) => Date.parse(a.record.start) - Date.parse(b.record.start))
    .map(({ record, workout }) => ({
      at: Date.parse(record.start),
      row: {
        kind: workout ? "workout" : record.nap ? "nap" : "sleep",
        label: workout ? (record.sport_name || "activity").toUpperCase() : record.nap ? "NAP" : "SLEEP",
        badge: workout ? workoutBadge(record) : sleepBadge(record),
        ...(workout && classifyWorkout(record) === "recovery" ? { type: "recovery" } : {}),
        start: startLabel(record.start, now, timeZone),
        end: formatTime(record.end, timeZone),
      },
    }));
}

function buildActivities(data, timeZone) {
  return activityEntries(data, timeZone).map((entry) => entry.row);
}

export function buildViewModel(data = {}, { timeZone } = {}) {
  const sleep = percent(scoreOf(data.sleep)?.sleep_performance_percentage);
  const recovery = percent(scoreOf(data.recovery)?.recovery_score);
  const strain = num(scoreOf(data.cycle)?.strain);
  return {
    initials: initialsOf(data.profile),
    streak: null,
    battery: null,
    sleep,
    recovery: { ...recovery, band: recoveryBand(recovery.value) },
    strain: { value: strain, display: strain === null ? DASH : strain.toFixed(1) },
    activities: buildActivities(data, timeZone),
  };
}
