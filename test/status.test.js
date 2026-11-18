// Daylight-saving zone; node --test runs each file in its own process.
process.env.TZ = "America/New_York";

const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const { deriveStatuses, tolerance, lastSyncAt, dailyPercent } = await import("../site/js/status.js");
const { buildProgressViewModel } = await import("../site/js/progress.js");
const { buildIdealWeek } = await import("../site/js/ideal-week.js");
const { emptyAvailability } = await import("../site/js/activity-goal.js");

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const ws = local(2026, 11, 9); // Monday
const MIN = 60000;
const types = ["strain", "recovery"];
const item = (type, day, startMin, durationMin) => ({ id: `${type}-${day}-${startMin}`, type, day, startMin, durationMin });
// A workout starting `offset` minutes after day/startMin, lasting `minutes`.
const w = (day, startMin, offset, minutes, sport_name = "running", extra = {}) => {
  const start = new Date(local(2026, 11, 9 + day, 0, startMin).getTime() + offset * MIN);
  return { id: `${day}-${startMin}-${offset}-${minutes}-${sport_name}`, sport_name, start: start.toISOString(), end: new Date(start.getTime() + minutes * MIN).toISOString(), ...extra };
};
const statusOf = (items, workouts, now, syncAt = null) => deriveStatuses(items, workouts, now, syncAt, { types, ws });
const late = local(2026, 11, 15, 23); // Sunday night: everything is due
const synced = local(2026, 11, 15, 22);

test("tolerance: 40% of length with a 15-minute floor", () => {
  assert.equal(tolerance(20), 15 * MIN);
  assert.equal(tolerance(35), 15 * MIN);
  assert.equal(tolerance(60), 24 * MIN);
});

test("start/end tolerance, just inside and just outside", () => {
  const it = item("strain", 0, 360, 60); // tol 24, length 48..72
  assert.equal(statusOf([it], [w(0, 360, 24, 60)], late)[0].status, "DONE");
  assert.equal(statusOf([it], [w(0, 360, 25, 60)], late, synced)[0].status, "MISSED");
  assert.equal(statusOf([it], [w(0, 360, -24, 60)], late)[0].status, "DONE");
  const short = item("recovery", 1, 600, 20); // floor: ±15, not ±8
  assert.equal(statusOf([short], [w(1, 600, 3, 20, "Meditation")], late)[0].status, "DONE", "3 min late, inside the 15-min floor");
});

test("length tolerance ±20%", () => {
  const it = item("strain", 0, 360, 60);
  assert.equal(statusOf([it], [w(0, 360, 0, 72)], late)[0].status, "DONE");
  assert.equal(statusOf([it], [w(0, 360, 0, 48)], late)[0].status, "DONE");
  assert.equal(statusOf([it], [w(0, 360, 0, 47)], late, synced)[0].status, "MISSED");
  assert.equal(statusOf([it], [w(0, 360, 0, 73)], late, synced)[0].status, "MISSED");
});

test("wrong type and wrong day do not match", () => {
  const it = item("strain", 0, 360, 60);
  assert.equal(statusOf([it], [w(0, 360, 0, 60, "Meditation")], late, synced)[0].status, "MISSED");
  const nearMidnight = item("strain", 0, 1430, 20); // Mon 23:50, tolerance 15
  const entries = statusOf([nearMidnight], [w(0, 1430, 11, 20)], late, synced); // Tue 00:01: inside every tolerance but the date
  assert.equal(entries[0].status, "MISSED", "a workout on the next local date never matches");
});

test("one workout matches one item; the closest start wins", () => {
  const a = item("strain", 0, 360, 60);
  const b2 = item("strain", 0, 380, 60);
  const workout = w(0, 360, 18, 60); // 6:18, close to both
  const entries = statusOf([a, b2], [workout], late, synced);
  assert.deepEqual(entries.filter((e) => e.kind === "suggestion").map((e) => e.status), ["DONE", "MISSED"]);
  const closest = statusOf([a], [w(0, 360, 10, 60), w(0, 360, 2, 60)], late);
  assert.equal(closest.find((e) => e.status === "DONE").workout.id, w(0, 360, 2, 60).id);
  assert.equal(closest.filter((e) => e.kind === "extra").length, 1, "the other one is extra");
});

test("missed needs a later sync; before the deadline it is planned", () => {
  const it = item("strain", 0, 360, 60); // ends 7:00, deadline 7:24
  assert.equal(statusOf([it], [], local(2026, 11, 9, 6, 30))[0].status, "PLANNED", "in progress");
  assert.equal(statusOf([it], [], local(2026, 11, 9, 7, 20))[0].status, "PLANNED", "inside tolerance");
  assert.equal(statusOf([it], [], local(2026, 11, 9, 8))[0].status, "AWAITING SYNC", "no sync known");
  assert.equal(statusOf([it], [], local(2026, 11, 9, 8), local(2026, 11, 9, 7, 10))[0].status, "AWAITING SYNC", "sync before deadline");
  assert.equal(statusOf([it], [], local(2026, 11, 9, 8), local(2026, 11, 9, 7, 30))[0].status, "MISSED");
});

test("accountability: a late workout leaves MISSED and shows as EXTRA", () => {
  const it = item("strain", 0, 360, 60);
  const entries = statusOf([it], [w(0, 360, 300, 60)], late, synced);
  assert.deepEqual(entries.map((e) => e.kind === "extra" ? "EXTRA" : e.status), ["MISSED", "EXTRA"]);
});

test("extras: only saved types, only this week, only finished workouts", () => {
  const onlyStrain = deriveStatuses([], [
    w(0, 600, 0, 30, "Meditation"),
    w(-1, 600, 0, 30), // Sunday last week
    { id: "open", sport_name: "running", start: local(2026, 11, 10).toISOString(), end: null },
    w(2, 600, 0, 30),
  ], late, null, { types: ["strain"], ws });
  assert.deepEqual(onlyStrain.map((e) => e.workout.id), [w(2, 600, 0, 30).id]);
});

test("sync marker is the latest updated_at among the cycle and workouts", () => {
  assert.equal(lastSyncAt(null, null), null);
  assert.equal(lastSyncAt({ updated_at: "2026-11-10T10:00:00Z" }, [{ updated_at: "2026-11-11T10:00:00Z" }, {}]).toISOString(), "2026-11-11T10:00:00.000Z");
});

test("daily percent: today's done out of today's planned, else none", () => {
  const items = [item("strain", 2, 360, 60), item("recovery", 2, 1200, 20), item("strain", 4, 360, 60)];
  const now = local(2026, 11, 11, 21);
  const entries = statusOf(items, [w(2, 360, 0, 60)], now);
  assert.equal(dailyPercent(entries, now, ws), 50);
  assert.equal(dailyPercent(statusOf(items, [], local(2026, 11, 10, 9)), local(2026, 11, 10, 9), ws), null);
});

test("recovery with target 60 and limits 3-5 gets 3 sessions of 20 minutes", () => {
  const a = emptyAvailability();
  for (const d of ["mon", "wed", "fri"]) a[d] = [{ start: 600, end: 700 }];
  const items = buildIdealWeek({ activities: [{ type: "recovery", availability: a, minSessions: 3, maxSessions: 5 }] });
  assert.deepEqual(items.map((i) => i.durationMin), [20, 20, 20]);
});

test("view model: rows by day, actual vs planned times, captions", () => {
  const schedule = { version: 1, weekStart: "2026-11-09", items: [item("strain", 0, 360, 45), item("strain", 4, 360, 45), item("strain", 2, 360, 45)] };
  const plan = { activities: [{ type: "strain" }] };
  const workouts = [w(0, 360, 4, 46), w(1, 1080, 0, 30, "Tennis")];
  const vm = buildProgressViewModel({ plan, schedule, workouts, now: local(2026, 11, 11, 12), syncAt: local(2026, 11, 11, 11) });
  const clean = (s) => s.replace(/\s/g, " ");
  assert.deepEqual(vm.groups.map((g) => g.heading), ["MON NOV 9", "TUE NOV 10", "TODAY · WED NOV 11", "FRI NOV 13"]);
  assert.deepEqual(vm.groups.flatMap((g) => g.rows).map((r) => [r.kind, r.label, clean(r.start), r.caption.text, r.caption.tone, r.state ?? null]), [
    ["workout", "RUNNING", "6:04 AM", "DONE", "done", null],
    ["workout", "TENNIS", "6:00 PM", "EXTRA", "extra", null],
    ["planned", "ANY STRAIN ACTIVITY", "6:00 AM", "MISSED", "missed", "missed"],
    ["planned", "ANY STRAIN ACTIVITY", "6:00 AM", "PLANNED", "", "planned"],
  ]);
  assert.equal(vm.daily.display, "0", "Wednesday's one session was missed");
  const awaiting = buildProgressViewModel({ plan, schedule, workouts: [], now: local(2026, 11, 11, 12) });
  const wed = awaiting.groups.find((g) => g.heading.startsWith("TODAY")).rows[0];
  assert.deepEqual([wed.state, wed.caption.text], ["awaiting", "AWAITING SYNC"]);
});
