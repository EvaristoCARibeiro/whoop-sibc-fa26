// Pure: a saved plan -> the ideal week of suggested sessions (spec 13.16.3).
// No clock, no randomness: the same plan always gives the same items.
import { METRICS, SUGGESTION_CONFIG as C } from "./constants.js";
import { DAYS, blockErrors } from "./activity-goal.js";

const TYPES = ["strain", "recovery"];

export function targetMinutes(type) {
  return METRICS.find((m) => m.type === type)?.targetMinutes ?? 0;
}

export function sessionCount({ minSessions, maxSessions }, target) {
  return Math.min(Math.ceil((minSessions + maxSessions) / 2), Math.max(minSessions, Math.floor(target / C.MIN_SESSION_MINUTES)));
}

export function sessionLength(target, n) {
  const rounded = Math.round(target / n / C.ROUND_MINUTES) * C.ROUND_MINUTES;
  return Math.min(C.MAX_SESSION_MINUTES, Math.max(C.MIN_SESSION_MINUTES, rounded));
}

function usableBlocks(blocks) {
  const errors = blockErrors(blocks);
  return blocks.filter((b, i) => !errors[i] && b.end - b.start >= C.MIN_SESSION_MINUTES);
}

function combinations(items, k) {
  if (k === 0) return [[]];
  const out = [];
  items.forEach((item, i) => {
    for (const rest of combinations(items.slice(i + 1), k - 1)) out.push([item, ...rest]);
  });
  return out;
}

function minGap(days) {
  if (days.length < 2) return 7;
  let gap = 7;
  for (let i = 1; i < days.length; i++) gap = Math.min(gap, days[i] - days[i - 1]);
  return gap;
}

// Higher is better, compared left to right; earliest days win the final tie.
function scoreKey(days, usable, strainDays) {
  const total = days.reduce((sum, d) => sum + usable[d].reduce((s, b) => s + b.end - b.start, 0), 0);
  const clash = strainDays ? -days.filter((d) => strainDays.has(d)).length : 0;
  return [clash, minGap(days), total, ...days.map((d) => -d)];
}

function better(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

const roundUp = (m) => Math.ceil(m / C.ROUND_MINUTES) * C.ROUND_MINUTES;

// The pieces of a block left after keeping clear of another session (with the gap).
function pieces(block, avoid) {
  if (!avoid) return [block];
  const lo = avoid.start - C.MIN_GAP_BETWEEN_TYPES_MINUTES;
  const hi = avoid.end + C.MIN_GAP_BETWEEN_TYPES_MINUTES;
  if (block.end <= lo || block.start >= hi) return [block];
  return [{ start: block.start, end: Math.min(block.end, lo) }, { start: Math.max(block.start, hi), end: block.end }].filter((p) => p.end > p.start);
}

function place(blocks, length, avoid) {
  const ordered = [...blocks].sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  for (const block of ordered) {
    for (const piece of pieces(block, avoid)) {
      const start = roundUp(piece.start);
      const duration = Math.min(length, piece.end - start);
      if (duration >= C.MIN_SESSION_MINUTES) return { start, duration };
    }
  }
  return null;
}

function planType(activity, strainItems) {
  const target = targetMinutes(activity.type);
  const usable = DAYS.map((day) => usableBlocks(activity.availability?.[day] ?? []));
  const want = sessionCount(activity, target);
  if (want <= 0) return [];
  const strainByDay = strainItems ? new Map(strainItems.map((it) => [it.day, it])) : null;
  const strainDays = strainByDay ? new Set(strainByDay.keys()) : null;
  let candidates = DAYS.map((_, d) => d).filter((d) => usable[d].length);

  while (candidates.length) {
    const n = Math.min(want, candidates.length);
    const length = sessionLength(target, n);
    let best = null;
    let bestKey = null;
    for (const days of combinations(candidates, n)) {
      const key = scoreKey(days, usable, strainDays);
      if (!best || better(key, bestKey)) { best = days; bestKey = key; }
    }
    const items = [];
    let failed = null;
    for (const day of best) {
      const slot = place(usable[day], length, strainByDay?.get(day) && { start: strainByDay.get(day).startMin, end: strainByDay.get(day).startMin + strainByDay.get(day).durationMin });
      if (!slot) { failed = day; break; }
      items.push({ id: `${activity.type}-${day}-${slot.start}`, type: activity.type, day, startMin: slot.start, durationMin: slot.duration });
    }
    if (failed === null) return items;
    candidates = candidates.filter((d) => d !== failed);
  }
  return [];
}

export function buildIdealWeek(plan) {
  const items = [];
  let strainItems = [];
  for (const type of TYPES) {
    const activity = plan.activities.find((a) => a.type === type);
    if (!activity) continue;
    const typeItems = planType(activity, type === "recovery" ? strainItems : null);
    if (type === "strain") strainItems = typeItems;
    items.push(...typeItems);
  }
  return items.sort((a, b) => a.day - b.day || a.startMin - b.startMin);
}
