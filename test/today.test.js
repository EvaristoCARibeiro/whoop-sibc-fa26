import { test } from "node:test";
import assert from "node:assert/strict";
import { buildViewModel, recoveryBand, initialsOf } from "../site/js/today.js";

const opts = { timeZone: "UTC" };
const cycle = (over = {}) => ({ id: 1, start: "2026-11-07T01:00:00.000Z", end: null, score_state: "SCORED", score: { strain: 9.26 }, ...over });
const stage = { total_in_bed_time_milli: 8 * 3600000, total_awake_time_milli: 3600000 + 24 * 60000 };
const sleep = (over = {}) => ({ id: "s1", start: "2026-11-07T01:47:00.000Z", end: "2026-11-07T09:04:00.000Z", nap: false, score_state: "SCORED", score: { sleep_performance_percentage: 83.6, stage_summary: stage }, ...over });
const workout = (over = {}) => ({ id: "w1", start: "2026-11-07T10:36:00.000Z", end: "2026-11-07T11:17:00.000Z", sport_name: "running", score_state: "SCORED", score: { strain: 6.52 }, ...over });

test("scored data produces rounded displays", () => {
  const vm = buildViewModel({ cycle: cycle(), sleep: sleep(), recovery: { score_state: "SCORED", score: { recovery_score: 34.6 } } }, opts);
  assert.deepEqual(vm.sleep, { value: 84, display: "84%" });
  assert.deepEqual(vm.recovery, { value: 35, display: "35%", band: "mid" });
  assert.deepEqual(vm.strain, { value: 9.26, display: "9.3" });
  assert.equal(vm.streak, null);
  assert.equal(vm.battery, null);
});

for (const state of ["PENDING_SCORE", "UNSCORABLE"]) {
  test(`${state} records show dashes`, () => {
    const vm = buildViewModel({
      cycle: cycle({ score_state: state }),
      sleep: sleep({ score_state: state }),
      recovery: { score_state: state, score: { recovery_score: 50 } },
    }, opts);
    assert.deepEqual(vm.sleep, { value: null, display: "—" });
    assert.deepEqual(vm.recovery, { value: null, display: "—", band: null });
    assert.deepEqual(vm.strain, { value: null, display: "—" });
    assert.equal(vm.activities[0].badge, "—");
  });
}

test("missing records and fields show dashes", () => {
  const vm = buildViewModel({}, opts);
  assert.equal(vm.sleep.display, "—");
  assert.equal(vm.strain.display, "—");
  assert.deepEqual(vm.activities, []);
  assert.equal(buildViewModel({ cycle: cycle({ score: {} }) }, opts).strain.value, null);
});

test("zero is a value, not missing", () => {
  const vm = buildViewModel({ cycle: cycle({ score: { strain: 0 } }), recovery: { score_state: "SCORED", score: { recovery_score: 0 } } }, opts);
  assert.equal(vm.strain.display, "0.0");
  assert.equal(vm.recovery.display, "0%");
  assert.equal(vm.recovery.band, "low");
});

test("recovery band edges", () => {
  assert.equal(recoveryBand(33), "low");
  assert.equal(recoveryBand(34), "mid");
  assert.equal(recoveryBand(66), "mid");
  assert.equal(recoveryBand(67), "high");
  assert.equal(recoveryBand(null), null);
});

test("initials", () => {
  assert.equal(initialsOf({ first_name: "jo", last_name: "moss" }), "JM");
  assert.equal(initialsOf({}), "?");
  assert.equal(initialsOf(null), "?");
});

test("activities: labels, badges, times", () => {
  const vm = buildViewModel({ cycle: cycle(), sleep: sleep(), sleeps: [], workouts: [workout()] }, opts);
  assert.deepEqual(vm.activities, [
    { kind: "sleep", label: "SLEEP", badge: "6:36", start: "1:47 AM", end: "9:04 AM" },
    { kind: "workout", label: "RUNNING", badge: "6.5", start: "10:36 AM", end: "11:17 AM" },
  ]);
});

test("nap, unscored workout, fallback label, in-progress end", () => {
  const vm = buildViewModel({
    cycle: cycle(),
    sleeps: [sleep({ id: "n", nap: true, start: "2026-11-07T14:00:00.000Z" })],
    workouts: [workout({ sport_name: undefined, score_state: "PENDING_SCORE", end: null })],
  }, opts);
  assert.equal(vm.activities[0].label, "ACTIVITY");
  assert.equal(vm.activities[0].badge, "—");
  assert.equal(vm.activities[0].end, null);
  assert.equal(vm.activities[1].kind, "nap");
  assert.equal(vm.activities[1].label, "NAP");
});

test("de-duplicates by id, sorts by start, drops records before the cycle", () => {
  const vm = buildViewModel({
    cycle: cycle(),
    sleep: sleep({ start: "2026-11-07T00:30:00.000Z" }),
    sleeps: [
      sleep({ start: "2026-11-07T00:30:00.000Z" }),
      sleep({ id: "n2", nap: true, start: "2026-11-07T15:00:00.000Z" }),
      sleep({ id: "old", start: "2026-11-06T10:00:00.000Z" }),
    ],
    workouts: [workout(), workout({ id: "old-w", start: "2026-11-06T10:00:00.000Z" })],
  }, opts);
  assert.deepEqual(vm.activities.map((a) => a.kind), ["sleep", "workout", "nap"]);
});
