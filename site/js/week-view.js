// Pure: the weekly view on Plan Progress (13.20) and the Daily Report's day summary (13.19.4).
// Input "entries" come from deriveStatuses (status.js); null means workouts are loading or failed.
import { weekdayIndex, addDays, dateKey, formatHMM, formatClock } from "./time.js";
import { targetMinutes } from "./ideal-week.js";
import { SUGGESTION_CONFIG as C } from "./constants.js";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export const DAY_ABBR = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
export const DAY_FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const TYPE_WORD = { strain: "Strain", recovery: "Recovery" };
const DASH = "—";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const round5 = (m) => Math.round(m / C.ROUND_MINUTES) * C.ROUND_MINUTES;

export function shortDate(date) {
  return `${DAY_ABBR[weekdayIndex(date)]} ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function weekRangeLabel(ws) {
  return `${shortDate(ws)} – ${shortDate(addDays(ws, 6))}`;
}

export function weekDates(ws) {
  return DAY_ABBR.map((_, i) => dateKey(addDays(ws, i)));
}

export function entryDay(entry) {
  return entry.kind === "extra" ? weekdayIndex(new Date(entry.workout.start)) : entry.item.day;
}

function extraMinutes(entry) {
  return Math.round((Date.parse(entry.workout.end) - Date.parse(entry.workout.start)) / 60000);
}

// Storage-only entries (while loading): every stored item, status unknown.
export function storedEntries(items) {
  return items.map((item) => ({ kind: "suggestion", item, status: "PLANNED", unknown: true }));
}

// --- week strip: missed > done > extra > planned/awaiting > empty

export function dayOutcome(entries) {
  if (entries.some((e) => e.status === "MISSED")) return "missed";
  if (entries.some((e) => e.status === "DONE")) return "done";
  if (entries.some((e) => e.kind === "extra")) return "extra";
  if (entries.length) return "planned";
  return "empty";
}

const OUTCOME_WORDS = { missed: "missed", done: "done", extra: "extra workout", planned: "planned", empty: "nothing planned" };

export function weekStrip(entries, now, ws) {
  const today = weekdayIndex(now);
  return DAY_ABBR.map((abbr, day) => {
    const outcome = dayOutcome(entries.filter((e) => entryDay(e) === day));
    const key = dateKey(addDays(ws, day));
    return { day, abbr, key, outcome, isToday: day === today, word: OUTCOME_WORDS[outcome], href: `#/daily?day=${key}` };
  });
}

// --- summary tiles

export function summaryTiles(entries, items) {
  if (!entries) {
    const ahead = items.length;
    return [
      { label: "PLANNED DONE", value: DASH, line: "" },
      { label: "EXTRA", value: DASH, line: "" },
      { label: "MISSED", value: DASH, line: "" },
      { label: "STILL AHEAD", value: DASH, line: ahead ? "" : "" },
    ];
  }
  const sug = entries.filter((e) => e.kind === "suggestion");
  const by = (status) => sug.filter((e) => e.status === status);
  const done = by("DONE");
  const missed = by("MISSED");
  const ahead = by("PLANNED");
  const awaiting = by("AWAITING SYNC");
  const extras = entries.filter((e) => e.kind === "extra");
  const sumItems = (list) => list.reduce((s, e) => s + e.item.durationMin, 0);
  return [
    // Out of the sessions already due (done, missed or awaiting sync); sessions still ahead don't count yet.
    { label: "PLANNED DONE", value: `${done.length}/${sug.length - ahead.length}`, line: `${missed.length} missed · ${ahead.length} ahead${awaiting.length ? ` · ${awaiting.length} awaiting sync` : ""}` },
    { label: "EXTRA", value: String(extras.length), line: `${formatHMM(extras.reduce((s, e) => s + extraMinutes(e), 0))} outside the plan` },
    { label: "MISSED", value: String(missed.length), line: `${formatHMM(sumItems(missed))} of planned time` },
    { label: "STILL AHEAD", value: String(ahead.length), line: `${formatHMM(sumItems(ahead))} planned` },
  ];
}

// --- pace ("at this rate") per activity type

export function sessionLengthFor(type, items, minSessions) {
  const mine = items.filter((i) => i.type === type);
  if (mine.length) return round5(mine.reduce((s, i) => s + i.durationMin, 0) / mine.length);
  const target = targetMinutes(type);
  return Math.min(C.MAX_SESSION_MINUTES, Math.max(C.MIN_SESSION_MINUTES, round5(target / Math.max(1, minSessions))));
}

export function pace({ type, doneMin, entries, items, minSessions }) {
  const target = targetMinutes(type);
  const mine = entries.filter((e) => e.kind === "suggestion" && e.item.type === type);
  const ahead = mine.filter((e) => e.status === "PLANNED");
  const doneCount = mine.filter((e) => e.status === "DONE").length;
  const due = doneCount + mine.filter((e) => e.status === "MISSED").length;
  const n = ahead.length;
  const aheadMin = ahead.reduce((s, e) => s + e.item.durationMin, 0);
  const remainMin = Math.max(0, target - doneMin);
  const rate = due === 0 ? 1 : doneCount / due;
  const projected = Math.round(doneMin + aheadMin * rate);
  const L = sessionLengthFor(type, items, minSessions);
  const T = formatHMM(target);
  const X = formatHMM(projected);
  const P = Math.round((projected / target) * 100);
  const sessions = (k) => `${k} remaining ${k === 1 ? "session" : "sessions"}`;

  let status;
  let sentence;
  if (remainMin === 0) {
    status = "GOAL REACHED";
    sentence = `Goal reached: ${formatHMM(doneMin)} of ${T}. Anything more is a bonus.`;
  } else if (projected >= target) {
    status = "ON PACE";
    sentence = `At this rate you'll finish the week at ${X} of ${T}. Keep your ${sessions(n)}.`;
  } else if (doneMin + aheadMin >= target) {
    status = "BEHIND PACE";
    sentence = `At this rate you'll finish at ${X} of ${T} (${P}%). You'll still make it if you do all ${n} remaining planned ${n === 1 ? "session" : "sessions"}.`;
  } else {
    status = "OFF PACE";
    if (n === 0) {
      sentence = `No planned sessions left. You're at ${X} of ${T} (${P}%); an extra session of about ${remainMin} min would close the gap.`;
    } else {
      const short = remainMin - aheadMin;
      const extra = Math.ceil(short / L);
      sentence = `At this rate you'll finish at ${X} of ${T} (${P}%). Your remaining sessions fall ${formatHMM(short)} short: add about ${extra} extra ${extra === 1 ? "session" : "sessions"} of ${L} min.`;
    }
  }
  const lines = [];
  if (remainMin > 0) lines.push(`Still needed: ${formatHMM(remainMin)}`);
  lines.push(`Sessions ahead: ${n} · ${formatHMM(aheadMin)}`);
  if (remainMin > 0) {
    const more = Math.ceil(remainMin / L);
    lines.push(`To get there: ${more} more ${more === 1 ? "session" : "sessions"} of about ${L} min`);
  }
  const tone = { "GOAL REACHED": "good", "ON PACE": "good", "BEHIND PACE": "warn", "OFF PACE": "bad" }[status];
  return { status, tone, lines, sentence, projected, rate };
}

// --- Daily Report: one day's summary

export function dayEntries(entries, day) {
  return entries.filter((e) => entryDay(e) === day);
}

export function dayPercent(entries) {
  const planned = entries.filter((e) => e.kind === "suggestion");
  if (!planned.length) return null;
  return (planned.filter((e) => e.status === "DONE").length / planned.length) * 100;
}

const describe = (e) => `${TYPE_WORD[e.item.type]} at ${formatClock(e.item.startMin)}`;

// entries: that day's entries with statuses. day and today are weekday indexes.
export function dayVerdict(entries, day, today) {
  const sug = entries.filter((e) => e.kind === "suggestion");
  const count = (status) => sug.filter((e) => e.status === status).length;
  const d = count("DONE");
  const m = count("MISSED");
  const k = count("AWAITING SYNC");
  const a = count("PLANNED");
  const e = entries.length - sug.length;
  const n = sug.length;
  const counts = [[d, "done"], [m, "missed"], [k, "awaiting sync"], [a, "ahead"], [e, e === 1 ? "extra" : "extra"]]
    .filter(([v]) => v > 0).map(([v, w]) => `${v} ${w}`).join(" · ");

  let verdict;
  if (!n && !e) verdict = "Nothing planned for this day.";
  else if (day > today && n) verdict = `${plural(n, "planned session")}: ${sug.map(describe).join(", ")}.`;
  else if (day === today && a) {
    const next = sug.filter((x) => x.status === "PLANNED")[0];
    verdict = `${d} of ${n} planned done so far. Next up: ${describe(next)}.`;
  } else {
    if (!n) verdict = "No planned sessions.";
    else if (d === n) verdict = `All ${plural(n, "planned session")} done.`;
    else verdict = `${d} of ${n} planned sessions done, ${m} missed.`;
    if (k) verdict += ` ${k} awaiting sync.`;
    if (e) verdict += ` ${plural(e, "extra workout")}.`;
  }
  return { verdict, counts };
}
