process.env.TZ = "America/New_York";

const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const { plannedEntries, mergePlannedRows, mergeWorkouts } = await import("../site/js/planned-rows.js");
const { activityEntries } = await import("../site/js/today.js");

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const ws = local(2026, 11, 9);
const wednesday = (h, m = 0) => local(2026, 11, 11, h, m);
const types = ["strain", "recovery"];
const item = (type, day, startMin, durationMin) => ({ id: `${type}-${day}-${startMin}`, type, day, startMin, durationMin });
const items = [item("strain", 2, 360, 35), item("recovery", 2, 1080, 20), item("strain", 4, 360, 35)];
const run = (start, minutes, extra = {}) => ({ id: start.toISOString(), sport_name: "running", start: start.toISOString(), end: new Date(start.getTime() + minutes * 60000).toISOString(), ...extra });
const ghosts = (opts) => plannedEntries({ items, ws, types, syncAt: null, timeZone: "America/New_York", ...opts });
const clean = (s) => s.replace(/\s/g, " ");

test("only today's items make ghosts, with proposed times and labels", () => {
  const g = ghosts({ workouts: [], now: wednesday(5) });
  assert.deepEqual(g.map((e) => [e.row.label, clean(e.row.start), clean(e.row.end), e.row.badge, e.row.state]), [
    ["ANY STRAIN ACTIVITY", "6:00 AM", "6:35 AM", "–", "planned"],
    ["ANY RECOVERY ACTIVITY", "6:00 PM", "6:20 PM", "–", "planned"],
  ]);
  assert.match(clean(g[0].row.ariaLabel), /^Planned: any strain activity, predicted strain unknown, 6:00 AM to 6:35 AM$/);
  assert.equal(plannedEntries({ items: [], ws, types, workouts: [], now: wednesday(5), syncAt: null }).length, 0, "no schedule: no ghosts");
});

test("a matching workout removes the ghost; one just outside does not", () => {
  assert.equal(ghosts({ workouts: [run(wednesday(6, 5), 36)], now: wednesday(9) }).length, 1, "only recovery left");
  assert.equal(ghosts({ workouts: [run(wednesday(6, 16), 35)], now: wednesday(6, 50) }).length, 2, "16 minutes late: outside ±15");
});

test("missed keeps a red ghost; a late workout does not remove it", () => {
  const g = ghosts({ workouts: [run(wednesday(9), 35)], now: wednesday(10), syncAt: wednesday(9, 50) });
  assert.equal(g[0].row.state, "missed");
  assert.match(g[0].row.ariaLabel, /^Missed/);
  assert.equal(ghosts({ workouts: [], now: wednesday(10) })[0].row.state, "awaiting", "no sync yet: awaiting, looks planned");
  assert.equal(ghosts({ workouts: [], now: wednesday(5) })[0].row.state, "planned");
});

test("loading or failure: ghosts are planned, never done or missed", () => {
  const g = ghosts({ workouts: null, now: wednesday(23), syncAt: wednesday(22) });
  assert.deepEqual(g.map((e) => e.row.state), ["planned", "planned"]);
});

test("ghosts and real rows are sorted by time together", () => {
  const data = { cycle: { start: local(2026, 11, 10, 22).toISOString() }, workouts: [run(wednesday(12), 30, { sport_name: "cycling", score_state: "SCORED", score: { strain: 8.25 } })] };
  const rows = mergePlannedRows(activityEntries(data, "America/New_York"), ghosts({ workouts: [], now: wednesday(5) }));
  assert.deepEqual(rows.map((r) => r.label), ["ANY STRAIN ACTIVITY", "CYCLING", "ANY RECOVERY ACTIVITY"]);
  assert.equal(rows[1].badge, "8.3");
  assert.deepEqual(mergePlannedRows([], []), [], "empty card message appears only with nothing at all");
});

test("workout lists merge by id", () => {
  const a = run(wednesday(6), 30);
  assert.equal(mergeWorkouts([a], [a, run(wednesday(7), 30)], null).length, 2);
});
