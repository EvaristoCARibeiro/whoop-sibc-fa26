// Daylight-saving cases need a zone with DST; node --test runs each file in its own process.
process.env.TZ = "America/New_York";

const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const { parseRoute, updateStack, backAction } = await import("../site/js/route.js");
const { weekStart, fourWeekWindow, daysLeftInWeek, formatHMM } = await import("../site/js/time.js");
const { readPlan, planKey } = await import("../site/js/plan-store.js");
const { buildPlanCardViewModel, goalViewModel, daysLeftLabel, percentBlock } = await import("../site/js/plan-card.js");
const { buildMetricsViewModel, classifyWorkout, fourWeekAverage } = await import("../site/js/metrics.js");
const { createApi } = await import("../site/js/api.js");

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const wednesday = local(2026, 11, 11, 15); // week of Mon Nov 9

// --- routes and back arrows
test("parseRoute", () => {
  assert.equal(parseRoute("#/plans"), "plans");
  assert.equal(parseRoute("#/plans/custom"), "plan-details");
  assert.equal(parseRoute("#/plan"), "plan-progress");
  for (const hash of ["", "#/", "#", "#/unknown", "#/plans/extra", undefined]) assert.equal(parseRoute(hash), "home", String(hash));
});

test("back arrow: history only after an in-app move, else the parent", () => {
  let stack = updateStack([], "#/plans");
  assert.equal(backAction(stack, "plans"), "#/");
  stack = updateStack(stack, "#/plans/custom");
  assert.equal(backAction(stack, "plan-details"), "history");
  stack = updateStack(stack, "#/plans"); // went back
  assert.deepEqual(stack, ["#/plans"]);
  assert.equal(backAction(stack, "plans"), "#/", "opened directly: never leave the app");
  assert.equal(backAction(["#/plans/custom"], "plan-details"), "#/plans");
});

// --- time
test("week start is local Monday 00:00, also across daylight saving", () => {
  assert.deepEqual(weekStart(wednesday), local(2026, 11, 9));
  assert.deepEqual(weekStart(local(2026, 11, 9, 0, 0)), local(2026, 11, 9));
  assert.deepEqual(weekStart(local(2026, 11, 15, 23, 59)), local(2026, 11, 9));
  // DST ended Sun Nov 1 2026 in New York: the window still starts at local midnight.
  const { start, end } = fourWeekWindow(wednesday);
  assert.deepEqual(end, local(2026, 11, 9));
  assert.deepEqual(start, local(2026, 10, 12));
  assert.equal(start.getHours(), 0);
});

test("days left and H:MM", () => {
  assert.equal(daysLeftInWeek(local(2026, 11, 9)), 6);
  assert.equal(daysLeftInWeek(local(2026, 11, 15)), 0);
  assert.equal(daysLeftLabel(2), "2 days left this week");
  assert.equal(daysLeftLabel(1), "1 day left this week");
  assert.equal(daysLeftLabel(0), "Last day of the week");
  assert.equal(formatHMM(0), "0:00");
  assert.equal(formatHMM(605), "10:05");
  assert.equal(formatHMM(89.5), "1:30");
});

// --- plan storage and card mode
function storage(map = {}, { throws = false } = {}) {
  return { getItem: (k) => { if (throws) throw new Error("blocked"); return map[k] ?? null; } };
}
const validPlan = JSON.stringify({ version: 1, activities: [{ type: "strain" }] });

test("plan mode only for a valid saved plan under this user's key", () => {
  assert.equal(planKey(42), "pulse.plan.42");
  assert.ok(readPlan(storage({ "pulse.plan.42": validPlan }), 42));
  for (const value of [undefined, "", "{bad json", "null", JSON.stringify({ version: 1 }), JSON.stringify({ version: 1, activities: [] }), JSON.stringify({ version: 2, activities: [{}] })]) {
    assert.equal(readPlan(storage({ "pulse.plan.42": value }), 42), null, String(value));
  }
  assert.equal(readPlan(storage({ "pulse.plan.42": validPlan }), 7), null, "another user");
  assert.equal(readPlan(storage({}, { throws: true }), 42), null);
  assert.equal(readPlan(storage({ "pulse.plan.42": validPlan }), undefined), null);
});

test("card view model: empty, sample, saved", () => {
  assert.deepEqual(buildPlanCardViewModel({ now: wednesday }), { mode: "empty" });
  const sample = buildPlanCardViewModel({ sample: true, now: wednesday });
  assert.equal(sample.mode, "plan");
  assert.equal(sample.daysLeft, "4 days left this week");
  assert.equal(sample.goals.length, 9);
  assert.equal(sample.daily.display, "40");
  // average of the 8 non-snapshot goals: (125/130 + 3/7 + 2/7 + 2/7 + 0 + 0 + 0 + 0) / 8
  assert.equal(sample.weekly.value, Math.round(((125 / 130 + 7 / 7) / 8) * 100));
  const saved = buildPlanCardViewModel({ savedPlan: { activities: [{ type: "recovery" }, { type: "strain" }] }, now: wednesday });
  assert.deepEqual(saved.goals.map((g) => g.label), ["Any Strain Activity Time", "Any Recovery Activity Time"]);
  assert.equal(saved.goals[0].display, "—");
  assert.equal(saved.weekly.display, "—");
});

test("goal displays and percent clamping", () => {
  assert.deepEqual(goalViewModel({ id: "a", label: "x", kind: "days-count", value: 3 }).display, "3/7");
  assert.equal(goalViewModel({ id: "a", label: "x", kind: "cumulative", value: 125, target: 130 }).display, "2:05");
  assert.equal(goalViewModel({ id: "a", label: "x", kind: "cumulative", value: 200, target: 130 }).progress, 1);
  assert.equal(goalViewModel({ id: "a", label: "x", kind: "snapshot", value: 88 }).display, "88.0");
  assert.equal(percentBlock(140).value, 100);
  assert.equal(percentBlock(-3).value, 0);
  assert.equal(percentBlock(17.6).display, "18");
  assert.equal(percentBlock(null).display, "—");
});

// --- metrics
const workout = (start, minutes, sport_name = "running") => ({
  sport_name,
  start: start.toISOString(),
  end: new Date(start.getTime() + minutes * 60000).toISOString(),
});

test("classification follows WHOOP's recovery list, whatever the spelling", () => {
  for (const name of ["Meditation", "ice bath", "ice_bath", "Ice-Bath", "Air Compression (Normatec)", "air-compression-normatec", "Other - Recovery", "QiGong", "restorative yoga"]) {
    assert.equal(classifyWorkout({ sport_name: name }), "recovery", name);
  }
  // Strain in WHOOP even though the names look restful.
  for (const name of ["Hot Yoga", "Sculpt Yoga", "Pilates", "Walking", "activity", "Other", "Running"]) {
    assert.equal(classifyWorkout({ sport_name: name }), "strain", name);
  }
  assert.equal(classifyWorkout({}), "strain");
});

test("4-week average: window edges, kinds, invalid workouts, rounding", () => {
  assert.equal(buildMetricsViewModel([], wednesday).cards[0].average, "0:00");
  assert.equal(formatHMM(fourWeekAverage([workout(local(2026, 10, 20, 7), 60)], "strain", wednesday)), "0:15");
  const list = [
    workout(local(2026, 10, 12, 0, 0), 60), // exactly at window start: in
    workout(local(2026, 11, 9, 0, 0), 600), // exactly at current Monday: out
    workout(local(2026, 10, 11, 23, 0), 600), // before the window: out
    workout(local(2026, 10, 30, 8), 30, "Meditation"), // recovery only
    { sport_name: "running", start: local(2026, 10, 25).toISOString(), end: null },
    { sport_name: "running", start: local(2026, 10, 25, 9).toISOString(), end: local(2026, 10, 25, 8).toISOString() },
    workout(local(2026, 11, 2, 6), 298), // across the DST change
  ];
  assert.equal(formatHMM(fourWeekAverage(list, "strain", wednesday)), "1:30"); // (60 + 298) / 4 = 89.5
  assert.equal(formatHMM(fourWeekAverage(list, "recovery", wednesday)), "0:08"); // 30 / 4 = 7.5
});

test("metrics view model: names, targets, loading", () => {
  const vm = buildMetricsViewModel(null, wednesday);
  assert.equal(vm.count, 2);
  assert.deepEqual(vm.cards.map((c) => [c.name, c.average, c.target]), [
    ["WEEKLY ACTIVITY TIME", "—", "3:00 hrs"],
    ["WEEKLY RECOVERY TIME", "—", "1:00 hrs"],
  ]);
});

// --- workout loader
function fakeApi(pages, { clock = { t: 0 } } = {}) {
  const calls = [];
  const auth = { accessToken: async () => "t", replaceRejected: async () => "t" };
  const fetchFn = async (url) => {
    calls.push(url);
    const page = pages[calls.length - 1];
    if (page === "fail") return new Response("{}", { status: 500 });
    return new Response(JSON.stringify(page), { status: 200 });
  };
  return { api: createApi({ auth, workerUrl: "https://w", fetchFn, now: () => clock.t }), calls, clock };
}

test("loader follows next_token and sends the window", async () => {
  const { api, calls } = fakeApi([{ records: [1, 2], next_token: "p2" }, { records: [3] }]);
  const { start, end } = fourWeekWindow(wednesday);
  assert.deepEqual(await api.workoutsBetween(start, end), [1, 2, 3]);
  assert.equal(calls.length, 2);
  const first = new URL(calls[0]);
  assert.equal(first.pathname, "/api/v2/activity/workout");
  assert.equal(first.searchParams.get("start"), start.toISOString());
  assert.equal(first.searchParams.get("end"), end.toISOString());
  assert.equal(new URL(calls[1]).searchParams.get("nextToken"), "p2");
});

test("loader fails after 10 pages and on errors; caches for 5 minutes", async () => {
  const endless = Array.from({ length: 11 }, () => ({ records: [], next_token: "more" }));
  await assert.rejects(fakeApi(endless).api.workoutsBetween(local(2026, 10, 12), local(2026, 11, 9)));
  await assert.rejects(fakeApi(["fail"]).api.workoutsBetween(local(2026, 10, 12), local(2026, 11, 9)));

  const { api, calls, clock } = fakeApi([{ records: [1] }, { records: [2] }]);
  const window = [local(2026, 10, 12), local(2026, 11, 9)];
  await Promise.all([api.workoutsBetween(...window), api.workoutsBetween(...window)]);
  assert.equal(calls.length, 1, "one request sequence in flight");
  clock.t = 4 * 60000;
  await api.workoutsBetween(...window);
  assert.equal(calls.length, 1);
  clock.t = 6 * 60000;
  assert.deepEqual(await api.workoutsBetween(...window), [2]);
});

test("a failed load is not cached", async () => {
  const { api, calls } = fakeApi(["fail", { records: [9] }]);
  const window = [local(2026, 10, 12), local(2026, 11, 9)];
  await assert.rejects(api.workoutsBetween(...window));
  assert.deepEqual(await api.workoutsBetween(...window), [9]);
  assert.equal(calls.length, 2);
});
