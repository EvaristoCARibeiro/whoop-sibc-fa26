// Pure: today's suggested sessions -> "ghost" rows in Home's Today's Activities card (spec 13.17).
// A DONE session's ghost disappears (the real workout row is already listed); a MISSED one turns red.
import { deriveStatuses } from "./status.js";
import { itemStart, itemEnd } from "./schedule.js";
import { weekdayIndex } from "./time.js";
import { formatTime } from "./today.js";

const LABELS = { strain: "ANY STRAIN ACTIVITY", recovery: "ANY RECOVERY ACTIVITY" };

function ghost(item, ws, state, timeZone) {
  const start = formatTime(itemStart(item, ws).toISOString(), timeZone);
  const end = formatTime(itemEnd(item, ws).toISOString(), timeZone);
  return {
    at: itemStart(item, ws).getTime(),
    row: {
      kind: "planned",
      type: item.type,
      label: LABELS[item.type],
      badge: "–",
      start,
      end,
      state,
      ariaLabel: `${state === "missed" ? "Missed" : "Planned"}: ${LABELS[item.type].toLowerCase()}, ${start} to ${end}`,
    },
  };
}

// workouts: everything since local midnight once loaded, or null while loading or after a failure
// (then every ghost is planned: never guess done or missed).
export function plannedEntries({ items, workouts, now, syncAt, types, ws, timeZone }) {
  const today = weekdayIndex(now);
  const todays = items.filter((item) => item.day === today);
  if (!workouts) return todays.map((item) => ghost(item, ws, "planned", timeZone));
  return deriveStatuses(todays, workouts, now, syncAt, { types, ws })
    .filter((e) => e.kind === "suggestion" && e.status !== "DONE")
    .map((e) => ghost(e.item, ws, e.status === "MISSED" ? "missed" : "planned", timeZone));
}

export function mergePlannedRows(realEntries, ghostEntries) {
  return [...realEntries, ...ghostEntries].sort((a, b) => a.at - b.at).map((e) => e.row);
}

// Since-midnight workouts plus the cycle-based list, without duplicates.
export function mergeWorkouts(...lists) {
  const byId = new Map();
  for (const list of lists) for (const w of list ?? []) byId.set(w.id ?? `${w.start}|${w.sport_name}`, w);
  return [...byId.values()];
}
