// Pure: the predicted day strain on the Daily Report. Looks up how the person's own finished
// days ended when they did the same planned sessions. No clock, no network.
import { classifyWorkout } from "./metrics.js";

export const MIN_WORKOUT_MINUTES = 10;
export const LENGTH_BUCKET_MINUTES = 15;
export const DAY_LOOKUP_LAST_N = 5;
export const DAY_LOOKUP_MIN_DAYS = 3;
const MAX_STRAIN = 21;

const minutesOf = (w) => (Date.parse(w.end) - Date.parse(w.start)) / 60000;

export function lengthBucket(minutes) {
  return Math.max(LENGTH_BUCKET_MINUTES, Math.round(minutes / LENGTH_BUCKET_MINUTES) * LENGTH_BUCKET_MINUTES);
}

export const sessionKey = (type, minutes) => `${type}:${lengthBucket(minutes)}`;
const keyType = (key) => key.split(":")[0];

// Finished, scored cycles with the keys of their workouts, newest first.
// A workout belongs to the cycle with start <= workout.start < end.
export function finishedDays(cycles, workouts) {
  const usable = (workouts ?? []).filter((w) => w.end && Number.isFinite(Date.parse(w.start)) && minutesOf(w) >= MIN_WORKOUT_MINUTES);
  return (cycles ?? [])
    .filter((c) => c.end && c.score_state === "SCORED" && typeof c.score?.strain === "number" && Number.isFinite(c.score.strain))
    .map((c) => {
      const start = Date.parse(c.start);
      const end = Date.parse(c.end);
      const keys = usable
        .filter((w) => { const t = Date.parse(w.start); return t >= start && t < end; })
        .map((w) => sessionKey(classifyWorkout(w), minutesOf(w)));
      return { start, strain: c.score.strain, keys };
    })
    .sort((a, b) => b.start - a.start);
}

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// The newest DAY_LOOKUP_LAST_N matches; null when fewer than DAY_LOOKUP_MIN_DAYS.
function lookup(days, match) {
  const hits = days.filter(match).slice(0, DAY_LOOKUP_LAST_N);
  return hits.length >= DAY_LOOKUP_MIN_DAYS ? median(hits.map((d) => d.strain)) : null;
}

const sameMultiset = (a, b) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
const countType = (keys, type) => keys.filter((k) => keyType(k) === type).length;

// Returns { value, step }: step says which rule produced the number, or why it is null.
export function lookupDayStrain(plannedKeys, days) {
  if (!days.length) return { value: null, step: "no finished days" };
  if (!plannedKeys.length) {
    const rest = lookup(days, (d) => d.keys.length === 0);
    if (rest !== null) return { value: rest, step: "1 rest days" };
    return { value: days.reduce((s, d) => s + d.strain, 0) / days.length, step: "1 average of all days" };
  }
  if (plannedKeys.length === 1) {
    const [key] = plannedKeys;
    const exact = lookup(days, (d) => d.keys.length === 1 && d.keys[0] === key);
    if (exact !== null) return { value: exact, step: "2 same session" };
    const type = keyType(key);
    const bucket = Number(key.split(":")[1]);
    const near = new Set([bucket - LENGTH_BUCKET_MINUTES, bucket + LENGTH_BUCKET_MINUTES].filter((b) => b >= LENGTH_BUCKET_MINUTES).map((b) => `${type}:${b}`));
    const neighbour = lookup(days, (d) => d.keys.length === 1 && near.has(d.keys[0]));
    if (neighbour !== null) return { value: neighbour, step: "2 neighbouring length" };
    return { value: null, step: "4 fewer than 3 matching days" };
  }
  const same = lookup(days, (d) => sameMultiset(d.keys, plannedKeys));
  if (same !== null) return { value: same, step: "3 same sessions" };
  const s = countType(plannedKeys, "strain");
  const r = countType(plannedKeys, "recovery");
  const counts = lookup(days, (d) => d.keys.length === plannedKeys.length && countType(d.keys, "strain") === s && countType(d.keys, "recovery") === r);
  if (counts !== null) return { value: counts, step: "3 same counts" };
  return { value: null, step: "4 fewer than 3 matching days" };
}

const finish = (v) => (v === null ? null : Math.round(Math.min(MAX_STRAIN, Math.max(0, v)) * 10) / 10);

// plannedItems: the selected day's stored items that are not MISSED. strainSoFar: today only.
export function predictDayStrain({ plannedItems, finishedDays: days, strainSoFar = null, isToday = false }) {
  return explainDayStrain({ plannedItems, finishedDays: days, strainSoFar, isToday }).value;
}

export function explainDayStrain({ plannedItems, finishedDays: days, strainSoFar = null, isToday = false }) {
  const keys = (plannedItems ?? []).map((i) => sessionKey(i.type, i.durationMin));
  const found = lookupDayStrain(keys, days ?? []);
  const soFar = isToday && typeof strainSoFar === "number" && Number.isFinite(strainSoFar) ? strainSoFar : null;
  if (soFar === null) return { value: finish(found.value), step: found.step, days: (days ?? []).length };
  if (found.value === null) return { value: finish(soFar), step: `${found.step}; strain so far`, days: days.length };
  return { value: finish(Math.max(soFar, found.value)), step: `${found.step}; max with strain so far`, days: days.length };
}
