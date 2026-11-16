// Pure logic for the Activity Goal page: availability blocks, validation, steppers,
// the working copy and the saved-plan shape. No DOM, no storage, no clock (pass now).
import { PLAN_NAME, METRICS } from "./constants.js";

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const ACTIVITY_TYPES = ["strain", "recovery"];
export const ACTIVITY_LABELS = { strain: "ANY STRAIN ACTIVITY", recovery: "ANY RECOVERY ACTIVITY" };
export const DEFAULT_SESSIONS = { min: 3, max: 5 };
export const SESSION_LIMITS = { min: 1, max: 7 };

const LAST_MINUTE = 23 * 60 + 59;

// --- time blocks (minutes since local midnight)

export function emptyAvailability() {
  return Object.fromEntries(DAYS.map((day) => [day, []]));
}

// One error per block: null when valid. Touching blocks are fine; overlaps flag both.
export function blockErrors(blocks) {
  return blocks.map((block, i) => {
    if (!(block.end > block.start)) return "End must be after start";
    const overlaps = blocks.some((other, j) => j !== i && other.end > other.start && block.start < other.end && other.start < block.end);
    return overlaps ? "Overlaps another block" : null;
  });
}

export function dayMinutes(blocks) {
  const errors = blockErrors(blocks);
  return blocks.reduce((sum, block, i) => sum + (errors[i] ? 0 : block.end - block.start), 0);
}

export function freeTimeLabel(minutes) {
  if (minutes <= 0) return "–";
  if (minutes < 60) return `${minutes}m`;
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  return `${Math.round((minutes / 60) * 10) / 10}h`;
}

export function daysFreeLabel(availability) {
  const n = DAYS.filter((day) => dayMinutes(availability[day]) > 0).length;
  if (n === 0) return "No days free";
  return `${n} ${n === 1 ? "day" : "days"} free`;
}

export function hasInvalidBlock(availability) {
  return DAYS.some((day) => blockErrors(availability[day]).some(Boolean));
}

// The next one-hour block for a day, or null when it would start at 23:00 or later.
export function nextBlock(blocks) {
  if (!blocks.length) return { start: 6 * 60, end: 7 * 60 };
  const start = Math.max(...blocks.map((b) => b.end));
  if (start >= 23 * 60) return null;
  return { start, end: Math.min(start + 60, LAST_MINUTE) };
}

export function sortBlocks(blocks) {
  return [...blocks].sort((a, b) => a.start - b.start);
}

// Copies of one day's blocks onto all six other days.
export function copyToAll(availability, fromDay) {
  return Object.fromEntries(DAYS.map((day) => [day, (day === fromDay ? availability[day] : availability[fromDay]).map((b) => ({ ...b }))]));
}

export function copyNeedsConfirm(availability, fromDay) {
  return DAYS.some((day) => day !== fromDay && availability[day].length > 0);
}

export function minutesToTime(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function timeToMinutes(value) {
  const match = /^(\d{2}):(\d{2})/.exec(value ?? "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

// --- session steppers: whole numbers 1..7, minimum never above maximum

export function stepperState({ minSessions, maxSessions }) {
  return {
    minDown: minSessions > SESSION_LIMITS.min,
    minUp: minSessions < maxSessions,
    maxDown: maxSessions > minSessions,
    maxUp: maxSessions < SESSION_LIMITS.max,
  };
}

export function stepSessions(entry, which, delta) {
  const allowed = stepperState(entry)[`${which}${delta > 0 ? "Up" : "Down"}`];
  if (!allowed) return entry;
  const key = which === "min" ? "minSessions" : "maxSessions";
  return { ...entry, [key]: entry[key] + delta };
}

export function sessionWord(n) {
  return n === 1 ? "session" : "sessions";
}

// --- working copy: both activities, each fully independent

function cloneAvailability(availability) {
  return Object.fromEntries(DAYS.map((day) => [day, (availability?.[day] ?? []).map((b) => ({ start: b.start, end: b.end }))]));
}

export function createWorkingCopy(activities) {
  return Object.fromEntries(ACTIVITY_TYPES.map((type) => {
    const saved = activities.find((a) => a.type === type);
    return [type, {
      enabled: Boolean(saved),
      availability: cloneAvailability(saved?.availability),
      selectedDay: "mon",
      minSessions: saved?.minSessions ?? DEFAULT_SESSIONS.min,
      maxSessions: saved?.maxSessions ?? DEFAULT_SESSIONS.max,
    }];
  }));
}

export function canSaveWorkingCopy(work) {
  return ACTIVITY_TYPES.every((type) => !work[type].enabled || !hasInvalidBlock(work[type].availability));
}

// Only enabled rows are saved, strain first.
export function activitiesFromWorkingCopy(work) {
  return ACTIVITY_TYPES.filter((type) => work[type].enabled).map((type) => ({
    type,
    availability: Object.fromEntries(DAYS.map((day) => [day, sortBlocks(work[type].availability[day])])),
    minSessions: work[type].minSessions,
    maxSessions: work[type].maxSessions,
  }));
}

// --- Plan Details activities section and the saved plan

export function sessionsLabel({ minSessions, maxSessions }) {
  if (minSessions === maxSessions) return `${minSessions} ${minSessions === 1 ? "SESSION" : "SESSIONS"}`;
  return `${minSessions}-${maxSessions} SESSIONS`;
}

export function buildActivitiesViewModel(activities) {
  const sorted = ACTIVITY_TYPES.map((type) => activities.find((a) => a.type === type)).filter(Boolean);
  return {
    count: sorted.length,
    mode: sorted.length ? "populated" : "empty",
    cards: sorted.map((a) => ({ type: a.type, name: ACTIVITY_LABELS[a.type], sessions: sessionsLabel(a) })),
    canStart: sorted.length > 0,
  };
}

export function buildSavedPlan(activities, now) {
  return {
    version: 1,
    name: PLAN_NAME,
    savedAt: now.toISOString(),
    metrics: METRICS.map((m) => ({ id: m.id, targetMinutes: m.targetMinutes })),
    activities: activitiesFromWorkingCopy(createWorkingCopy(activities)),
  };
}

// --- a running plan (spec 13.18)

// The draft's activities for a saved plan (a deep copy), or none.
export function draftActivities(savedPlan) {
  return savedPlan ? activitiesFromWorkingCopy(createWorkingCopy(savedPlan.activities)) : [];
}

// Same enabled types, time blocks (order ignored), minimum and maximum.
export function sameActivities(a, b) {
  const norm = (list) => JSON.stringify(activitiesFromWorkingCopy(createWorkingCopy(list)));
  return norm(a) === norm(b);
}

// Bottom buttons on Plan Details.
export function detailsActions(draftList, savedPlan) {
  if (!savedPlan) return { running: false, canStart: draftList.length > 0 };
  return { running: true, canSave: draftList.length > 0 && !sameActivities(draftList, savedPlan.activities) };
}
