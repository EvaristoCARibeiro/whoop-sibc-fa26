process.env.TZ = "America/New_York";
const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const P = await import("../site/js/predict-day-strain.js");

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const cycle = (day, strain, extra = {}) => ({
  id: day, start: local(2026, 11, day, 4).toISOString(), end: local(2026, 11, day + 1, 4).toISOString(),
  score_state: "SCORED", score: { strain }, ...extra,
});
const wk = (start, minutes, sport_name = "running") => ({
  sport_name, start: start.toISOString(), end: new Date(start.getTime() + minutes * 60000).toISOString(),
});
// A finished day as the lookup sees it.
const day = (strain, keys, start = 0) => ({ start, strain, keys });
const item = (type, durationMin) => ({ type, durationMin });

test("joining workouts to cycles at the boundaries; short, unfinished and unscored ignored", () => {
  const cycles = [cycle(10, 12), cycle(11, 9), cycle(12, 5, { end: null }), cycle(13, 7, { score_state: "PENDING_SCORE" })];
  const workouts = [
    wk(local(2026, 11, 10, 4), 30), // exactly at day 10's start
    wk(local(2026, 11, 11, 4), 45), // exactly at day 10's end: belongs to day 11
    wk(local(2026, 11, 11, 8), 9), // too short
    { sport_name: "running", start: local(2026, 11, 11, 9).toISOString(), end: null }, // unfinished
  ];
  const days = P.finishedDays(cycles, workouts);
  assert.deepEqual(days.map((d) => [d.strain, d.keys]), [[9, ["strain:45"]], [12, ["strain:30"]]], "newest first");
});

test("session keys round to 15 minutes, at least 15", () => {
  assert.equal(P.sessionKey("strain", 28), "strain:30");
  assert.equal(P.sessionKey("strain", 32), "strain:30");
  assert.equal(P.sessionKey("recovery", 5), "recovery:15");
});

test("median of the newest 5, of 3 or 4, and a failed step with 2", () => {
  const five = [9, 1, 5, 3, 7, 100].map((s, i) => day(s, ["strain:30"], 10 - i)); // the 6th (oldest) is ignored
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30)], finishedDays: five }), 5);
  const four = [8, 2, 6, 4].map((s, i) => day(s, ["strain:30"], 10 - i));
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30)], finishedDays: four }), 5);
  const two = [8, 2].map((s, i) => day(s, ["strain:30"], 10 - i));
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30)], finishedDays: two }), null);
});

test("step 1: rest days, or the average of all days", () => {
  const rest = [day(4, []), day(6, []), day(5, []), day(15, ["strain:60"])];
  assert.equal(P.predictDayStrain({ plannedItems: [], finishedDays: rest }), 5);
  const few = [day(4, []), day(10, ["strain:60"]), day(13, ["strain:60"])];
  assert.equal(P.predictDayStrain({ plannedItems: [], finishedDays: few }), 9);
});

test("step 2: same session, then the neighbouring length", () => {
  const days = [day(10, ["strain:45"]), day(11, ["strain:45"]), day(12, ["strain:45"]), day(3, ["recovery:30"])];
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30)], finishedDays: days }), 11, "30 falls back to 45");
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 75)], finishedDays: days }), null, "60 and 90 do not match 45");
  assert.equal(P.explainDayStrain({ plannedItems: [item("strain", 45)], finishedDays: days }).step, "2 same session");
});

test("step 3: same set in any order, then same counts; step 4: null", () => {
  const days = [day(14, ["recovery:15", "strain:60"]), day(12, ["strain:60", "recovery:15"]), day(16, ["recovery:15", "strain:60"])];
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 60), item("recovery", 15)], finishedDays: days }), 14);
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30), item("recovery", 20)], finishedDays: days }), 14, "same counts");
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30), item("strain", 30)], finishedDays: days }), null);
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30)], finishedDays: [] }), null);
});

test("mid-day: never below the strain so far; rounding and clamping", () => {
  const days = [day(10, []), day(10, []), day(10, [])];
  assert.equal(P.predictDayStrain({ plannedItems: [], finishedDays: days, strainSoFar: 12.34, isToday: true }), 12.3);
  assert.equal(P.predictDayStrain({ plannedItems: [], finishedDays: days, strainSoFar: 4, isToday: true }), 10);
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30)], finishedDays: [], strainSoFar: 4, isToday: true }), 4);
  assert.equal(P.predictDayStrain({ plannedItems: [item("strain", 30)], finishedDays: [], strainSoFar: null, isToday: true }), null);
  assert.equal(P.predictDayStrain({ plannedItems: [], finishedDays: days, strainSoFar: 15, isToday: false }), 10, "future days ignore it");
  assert.equal(P.predictDayStrain({ plannedItems: [], finishedDays: [day(25, []), day(25, []), day(25, [])] }), 21);
  assert.equal(P.predictDayStrain({ plannedItems: [], finishedDays: [day(7.04, []), day(7.06, []), day(7.05, [])] }), 7.1);
});

const { predictedRing } = await import("../site/js/progress.js");
const { readFileSync } = await import("node:fs");

test("ring view model: value, loading, unavailable, past days hidden, missed items left out", () => {
  const items = [{ id: "a", type: "strain", day: 3, startMin: 360, durationMin: 30 }, { id: "b", type: "recovery", day: 3, startMin: 1080, durationMin: 15 }];
  const days = [day(9, ["strain:30"]), day(11, ["strain:30"]), day(10, ["strain:30"])];
  const base = { items, day: 3, today: 2, finishedDays: days, strainSoFar: null };
  assert.equal(predictedRing({ ...base, day: 1 }).show, false, "past day");
  const missedRecovery = [{ kind: "suggestion", status: "MISSED", item: items[1] }];
  const known = predictedRing({ ...base, entries: missedRecovery });
  assert.deepEqual([known.show, known.display, known.ariaLabel], [true, "10.0", "Predicted strain 10.0 out of 21"]);
  const both = predictedRing(base);
  assert.deepEqual([both.display, both.ariaLabel], ["–", "Predicted strain unavailable"], "two sessions, no matching days");
  assert.equal(predictedRing({ ...base, finishedDays: null }).display, "–", "loading or failed");
});

test("the ring reuses Home's component with no arrow, and the label wraps only between words", () => {
  const render = readFileSync(new URL("../site/js/progress-render.js", import.meta.url), "utf8");
  assert.match(render, /createRing\("strain", "PREDICTED STRAIN", \{ arrow: false/);
  const css = readFileSync(new URL("../site/styles.css", import.meta.url), "utf8");
  const label = css.match(/\.ring-predicted \.ring-label \{[^}]*\}/)[0];
  assert.ok(label.includes("word-break: normal") && label.includes("overflow-wrap: normal"));
});
