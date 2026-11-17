// The stored weekly schedule of suggested sessions (spec 13.16.2). Created once and kept,
// so a suggestion never moves after the fact. Pure except the storage helpers, which never throw.
import { buildIdealWeek } from "./ideal-week.js";
import { weekStart, weekdayIndex, dateKey, atWeekMinute } from "./time.js";
import { DAYS } from "./activity-goal.js";

export function scheduleKey(userId) {
  return `pulse.schedule.${userId}`;
}

function isValidSchedule(s) {
  return Boolean(s && s.version === 1 && typeof s.weekStart === "string" && Array.isArray(s.items));
}

export function readSchedule(storage, userId) {
  if (userId === undefined || userId === null) return null;
  try {
    const s = JSON.parse(storage.getItem(scheduleKey(userId)));
    return isValidSchedule(s) ? s : null;
  } catch {
    return null;
  }
}

export function writeSchedule(storage, userId, schedule) {
  if (userId === undefined || userId === null) return false;
  try {
    storage.setItem(scheduleKey(userId), JSON.stringify(schedule));
    return true;
  } catch {
    return false;
  }
}

export function itemStart(item, ws) {
  return atWeekMinute(ws, item.day, item.startMin);
}

export function itemEnd(item, ws) {
  return atWeekMinute(ws, item.day, item.startMin + item.durationMin);
}

// Free time that is still ahead: earlier days are dropped and today's blocks start after now.
// Sessions are then placed only there, so a plan started mid-week fits the rest of the week.
export function remainingPlan(plan, now) {
  const today = weekdayIndex(now);
  const nowMin = now.getHours() * 60 + now.getMinutes() + 1;
  const activities = (plan.activities ?? []).map((a) => {
    const availability = {};
    DAYS.forEach((day, d) => {
      const blocks = a.availability?.[day] ?? [];
      if (d < today) availability[day] = [];
      else if (d > today) availability[day] = blocks;
      else availability[day] = blocks.filter((b) => b.end > nowMin).map((b) => ({ ...b, start: Math.max(b.start, nowMin) }));
    });
    return { ...a, availability };
  });
  return { ...plan, activities };
}

export function generateItems(plan, now) {
  const ws = weekStart(now);
  return buildIdealWeek(remainingPlan(plan, now)).filter((item) => itemStart(item, ws) > now);
}

// Returns { schedule, changed }. restart (START PLAN) keeps this week's items that already
// started and replaces the later ones; otherwise an existing schedule for this week is kept as is.
export function ensureSchedule(stored, plan, now, { restart = false } = {}) {
  const ws = weekStart(now);
  const key = dateKey(ws);
  const fresh = generateItems(plan, now);
  if (stored && stored.weekStart === key) {
    if (!restart) return { schedule: stored, changed: false };
    const kept = stored.items.filter((item) => itemStart(item, ws) <= now);
    const items = [...kept, ...fresh].sort((a, b) => a.day - b.day || a.startMin - b.startMin);
    return { schedule: { version: 1, weekStart: key, items }, changed: true };
  }
  return { schedule: { version: 1, weekStart: key, items: fresh }, changed: true };
}
