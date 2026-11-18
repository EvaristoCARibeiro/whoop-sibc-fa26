// Daylight-saving cases need a zone with DST; node --test runs each file in its own process.
process.env.TZ = "America/New_York";

const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const { buildIdealWeek, sessionCount, sessionLength } = await import("../site/js/ideal-week.js");
const { ensureSchedule, generateItems, readSchedule, writeSchedule, scheduleKey } = await import("../site/js/schedule.js");
const { buildProgressViewModel, activityTimeCard } = await import("../site/js/progress.js");
const { formatHMMSS, formatClock, dateKey, atWeekMinute } = await import("../site/js/time.js");
const { emptyAvailability } = await import("../site/js/activity-goal.js");
const { backAction } = await import("../site/js/route.js");
const { buildPlanCardViewModel } = await import("../site/js/plan-card.js");

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const wednesday = local(2026, 11, 11, 15); // week of Mon Nov 9
const b = (start, end) => ({ start, end });

function avail(days, blocks) {
  const a = emptyAvailability();
  for (const d of days) a[d] = blocks.map((x) => ({ ...x }));
  return a;
}
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"];
const ALL = [...WEEKDAYS, "sat", "sun"];
const strain = (availability, minSessions = 3, maxSessions = 3) => ({ type: "strain", availability, minSessions, maxSessions });
const recovery = (availability, minSessions = 3, maxSessions = 5) => ({ type: "recovery", availability, minSessions, maxSessions });

// --- ideal week
test("session count and length", () => {
  assert.equal(sessionCount({ minSessions: 3, maxSessions: 5 }, 180), 4);
  assert.equal(sessionCount({ minSessions: 3, maxSessions: 5 }, 60), 3, "recovery: no session under 20 minutes");
  assert.equal(sessionLength(180, 4), 45);
  assert.equal(sessionLength(180, 1), 90, "clamped to 90");
  assert.equal(sessionLength(60, 3), 20);
  assert.equal(sessionLength(60, 2), 30);
  assert.equal(sessionLength(30, 3), 20, "clamped to 20");
});

test("strain days are spread out and fill their blocks", () => {
  const items = buildIdealWeek({ activities: [strain(avail(WEEKDAYS, [b(360, 420)]))] });
  assert.deepEqual(items.map((i) => [i.day, i.startMin, i.durationMin]), [[0, 360, 60], [2, 360, 60], [4, 360, 60]]);
  assert.equal(items[0].id, "strain-0-360");
});

test("N is capped by usable days; one per day; same input same output", () => {
  const plan = { activities: [strain(avail(["tue", "thu"], [b(360, 480), b(1000, 1100)]), 3, 5)] };
  const items = buildIdealWeek(plan);
  assert.deepEqual(items.map((i) => i.day), [1, 3]);
  assert.equal(items[0].durationMin, 90, "N=2: 180/2 = 90");
  assert.equal(items[0].startMin, 360, "longest block, earliest on a tie");
  assert.deepEqual(buildIdealWeek(plan), items);
});

test("invalid and short blocks are ignored; starts round up; sessions shrink to the room left", () => {
  const a = emptyAvailability();
  a.mon = [b(360, 375)]; // 15 minutes
  a.tue = [b(500, 400)]; // invalid
  a.wed = [b(363, 423)]; // 06:03 to 07:03
  const items = buildIdealWeek({ activities: [strain(a, 1, 1)] });
  assert.deepEqual(items.map((i) => [i.day, i.startMin, i.durationMin]), [[2, 365, 58]]);
});

test("recovery prefers days without strain, never overlaps it and keeps the 15-minute gap", () => {
  const items = buildIdealWeek({ activities: [recovery(avail(ALL, [b(360, 420)])), strain(avail(WEEKDAYS, [b(360, 420)]))] });
  const rec = items.filter((i) => i.type === "recovery");
  assert.deepEqual(rec.map((i) => [i.day, i.durationMin]), [[1, 20], [3, 20], [5, 20]]);
  assert.equal(items[0].type, "strain", "sorted by time");

  const forced = buildIdealWeek({ activities: [strain(avail(["mon"], [b(360, 420)]), 1, 1), recovery(avail(["mon"], [b(360, 480)]), 1, 1)] });
  assert.deepEqual(forced.map((i) => i.id), ["strain-0-360", "recovery-0-435"]);
  assert.equal(forced[1].durationMin, 45);
});

test("a plan with one type makes only that type", () => {
  const items = buildIdealWeek({ activities: [recovery(avail(ALL, [b(600, 700)]))] });
  assert.ok(items.length && items.every((i) => i.type === "recovery"));
});

// --- schedule
const plan = { activities: [strain(avail(WEEKDAYS, [b(360, 420)]))] }; // Mon, Wed, Fri at 6:00

test("generation drops anything at or before now", () => {
  // Mid-week start: sessions move to the days still ahead (Thu, Fri) instead of being lost.
  assert.deepEqual(generateItems(plan, wednesday).map((i) => i.id), ["strain-3-360", "strain-4-360"]);
  assert.equal(generateItems(plan, local(2026, 11, 11, 5, 59)).length, 3, "Wed 6:00 is still ahead (Wed, Thu, Fri)");
});

test("a plan started today uses free time later today, never earlier", () => {
  const p = { activities: [recovery(avail(ALL, [b(600, 660), b(1080, 1140)]))] };
  const items = generateItems(p, local(2026, 11, 15, 12)); // Sunday noon: only 6 PM is left
  assert.ok(items.length >= 1);
  assert.ok(items.every((i) => i.day === 6 && i.startMin >= 1080), JSON.stringify(items));
});

test("ensure: new week, keep as is, restart keeps the past", () => {
  const fresh = ensureSchedule(null, plan, wednesday);
  assert.equal(fresh.changed, true);
  assert.equal(fresh.schedule.weekStart, "2026-11-09");
  assert.deepEqual(fresh.schedule.items.map((i) => i.id), ["strain-3-360", "strain-4-360"]);

  const stored = { version: 1, weekStart: "2026-11-09", items: [
    { id: "strain-0-360", type: "strain", day: 0, startMin: 360, durationMin: 60 },
    { id: "strain-3-600", type: "strain", day: 3, startMin: 600, durationMin: 60 },
  ] };
  assert.equal(ensureSchedule(stored, plan, wednesday).schedule, stored, "a reload never moves suggestions");
  assert.deepEqual(ensureSchedule(stored, plan, wednesday, { restart: true }).schedule.items.map((i) => i.id), ["strain-0-360", "strain-3-360", "strain-4-360"]);
  const old = { ...stored, weekStart: "2026-11-02" };
  assert.deepEqual(ensureSchedule(old, plan, wednesday).schedule.items.map((i) => i.id), ["strain-3-360", "strain-4-360"]);
});

test("schedule storage: per user, never throws", () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const s = ensureSchedule(null, plan, wednesday).schedule;
  assert.equal(scheduleKey(42), "pulse.schedule.42");
  assert.equal(writeSchedule(storage, 42, s), true);
  assert.deepEqual(readSchedule(storage, 42), s);
  assert.equal(readSchedule(storage, 7), null);
  map.set("pulse.schedule.42", "{bad");
  assert.equal(readSchedule(storage, 42), null);
  assert.equal(readSchedule({ getItem() { throw new Error("blocked"); } }, 42), null);
  assert.equal(writeSchedule({ setItem() { throw new Error("quota"); } }, 42, s), false);
});

// --- formatting and the page view model
test("time formatting", () => {
  assert.equal(formatHMMSS(0), "0:00:00");
  assert.equal(formatHMMSS(3725), "1:02:05");
  assert.equal(formatHMMSS(36000), "10:00:00");
  assert.deepEqual([0, 360, 725, 780, 1439].map(formatClock), ["12:00 AM", "6:00 AM", "12:05 PM", "1:00 PM", "11:59 PM"]);
  assert.equal(dateKey(local(2026, 3, 5)), "2026-03-05");
  assert.equal(atWeekMinute(local(2026, 3, 2), 6, 360).getHours(), 6, "Sunday 6:00 across the March DST change");
});

const workout = (start, seconds, sport_name = "running") => ({
  sport_name,
  start: start.toISOString(),
  end: new Date(start.getTime() + seconds * 1000).toISOString(),
});

test("activity time cards: sums since Monday, formats, message only at zero", () => {
  const workouts = [
    workout(local(2026, 11, 9, 0, 0), 3725), // exactly Monday 00:00: counts
    workout(local(2026, 11, 8, 23, 0), 3600), // Sunday before: no
    { sport_name: "running", start: local(2026, 11, 10).toISOString(), end: null },
  ];
  const vm = buildProgressViewModel({ plan: { activities: [recovery(emptyAvailability()), strain(emptyAvailability())] }, schedule: null, workouts, now: wednesday });
  assert.deepEqual(vm.cards.map((c) => c.type), ["strain", "recovery"]);
  assert.deepEqual([vm.cards[0].soFar, vm.cards[0].ring, vm.cards[0].target, vm.cards[0].message], ["1:02:05", "1:02", "3:00:00", null]);
  assert.equal(vm.cards[1].soFar, "0:00:00");
  assert.equal(vm.cards[1].target, "1:00:00");
  assert.match(vm.cards[1].message, /recovery activity time goal\.$/);
  assert.equal(vm.weekly.display, String(Math.round((3725 / 10800 / 2) * 100)));
  assert.equal(vm.daily.display, "—");
  assert.equal(activityTimeCard("strain", 99999).progress, 1);
});

test("loading or failure shows dashes and no message", () => {
  const vm = buildProgressViewModel({ plan: { activities: [strain(emptyAvailability())] }, schedule: null, workouts: null, now: wednesday });
  assert.equal(vm.cards.length, 1);
  assert.deepEqual([vm.cards[0].soFar, vm.cards[0].ring, vm.cards[0].progress, vm.cards[0].message], ["—", "—", 0, null]);
  assert.equal(vm.weekly.display, "—");
});

test("rows while loading: grouped by day, planned versus already due", () => {
  const schedule = { version: 1, weekStart: "2026-11-09", items: [
    { id: "strain-4-360", type: "strain", day: 4, startMin: 360, durationMin: 45 },
    { id: "recovery-0-1110", type: "recovery", day: 0, startMin: 1110, durationMin: 20 },
  ] };
  const vm = buildProgressViewModel({ plan, schedule, workouts: null, now: wednesday }); // loading
  const clean = (s) => s.replace(/\s/g, " ");
  assert.deepEqual(vm.groups.map((g) => g.heading), ["MON NOV 9", "FRI NOV 13"]);
  assert.deepEqual(vm.groups.flatMap((g) => g.rows).map((r) => [r.kind, r.label, clean(r.start), clean(r.end), r.state, r.caption.text]), [
    ["planned", "ANY RECOVERY ACTIVITY", "6:30 PM", "6:50 PM", "pending", "—"],
    ["planned", "ANY STRAIN ACTIVITY", "6:00 AM", "6:45 AM", "planned", "PLANNED"],
  ]);
});

test("plan progress back arrow always goes Home", () => {
  assert.equal(backAction(["#/plans/custom", "#/plan"], "plan-progress"), "#/");
});

test("Home card uses this week's minutes when known", () => {
  const vm = buildPlanCardViewModel({ savedPlan: plan, now: wednesday, weekMinutes: { strain: 90, recovery: 0 } });
  assert.equal(vm.goals[0].display, "1:30");
  assert.equal(vm.weekly.display, "50");
});
