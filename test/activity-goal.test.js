import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blockErrors, dayMinutes, freeTimeLabel, daysFreeLabel, nextBlock, copyToAll, copyNeedsConfirm, emptyAvailability,
  stepperState, stepSessions, sessionWord, createWorkingCopy, canSaveWorkingCopy, activitiesFromWorkingCopy,
  sessionsLabel, buildActivitiesViewModel, buildSavedPlan, hasInvalidBlock, timeToMinutes, minutesToTime,
} from "../site/js/activity-goal.js";
import { readPlan, writePlan } from "../site/js/plan-store.js";
import { parseRoute, parentHash } from "../site/js/route.js";

const b = (start, end) => ({ start, end });

test("free-time labels", () => {
  assert.deepEqual([0, 45, 60, 90, 150].map(freeTimeLabel), ["–", "45m", "1h", "1.5h", "2.5h"]);
});

test("validation: end after start, overlaps, touching blocks", () => {
  assert.deepEqual(blockErrors([b(60, 60)]), ["End must be after start"]);
  assert.deepEqual(blockErrors([b(120, 60)]), ["End must be after start"]);
  assert.deepEqual(blockErrors([b(60, 120), b(90, 150)]), ["Overlaps another block", "Overlaps another block"]);
  assert.deepEqual(blockErrors([b(60, 120), b(120, 180)]), [null, null]);
  assert.equal(dayMinutes([b(60, 120), b(90, 150), b(300, 345)]), 45, "invalid blocks count zero");
});

test("days-free count", () => {
  const a = emptyAvailability();
  assert.equal(daysFreeLabel(a), "No days free");
  a.mon = [b(360, 420)];
  assert.equal(daysFreeLabel(a), "1 day free");
  a.wed = [b(360, 420)];
  a.fri = [b(400, 300)]; // invalid only
  assert.equal(daysFreeLabel(a), "2 days free");
});

test("add time block", () => {
  assert.deepEqual(nextBlock([]), b(360, 420));
  assert.deepEqual(nextBlock([b(360, 420)]), b(420, 480));
  assert.deepEqual(nextBlock([b(1300, 1350)]), b(1350, 1410));
  assert.deepEqual(nextBlock([b(1300, 1379)]), b(1379, 1439), "capped at 23:59");
  assert.equal(nextBlock([b(1300, 1380)]), null, "start at 23:00 is disabled");
});

test("copy to all and its confirmation rule", () => {
  const a = emptyAvailability();
  a.tue = [b(360, 420), b(1080, 1140)];
  assert.equal(copyNeedsConfirm(a, "tue"), false);
  const copied = copyToAll(a, "tue");
  for (const day of ["mon", "wed", "sun"]) assert.deepEqual(copied[day], a.tue);
  assert.notEqual(copied.mon[0], a.tue[0], "copies, not shared objects");
  a.sat = [b(600, 660)];
  assert.equal(copyNeedsConfirm(a, "tue"), true);
});

test("steppers: limits and minimum never above maximum", () => {
  assert.deepEqual(stepperState({ minSessions: 1, maxSessions: 7 }), { minDown: false, minUp: true, maxDown: true, maxUp: false });
  assert.deepEqual(stepperState({ minSessions: 4, maxSessions: 4 }), { minDown: true, minUp: false, maxDown: false, maxUp: true });
  const e = { minSessions: 4, maxSessions: 4 };
  assert.equal(stepSessions(e, "min", 1), e, "blocked: stays the same");
  assert.equal(stepSessions(e, "max", 1).maxSessions, 5);
  assert.equal(stepSessions({ minSessions: 1, maxSessions: 3 }, "min", -1).minSessions, 1);
  assert.equal(sessionWord(1), "session");
  assert.equal(sessionWord(2), "sessions");
});

test("working copy: independence, toggling, save rules", () => {
  const work = createWorkingCopy([]);
  assert.equal(work.strain.enabled, false);
  assert.equal(work.strain.minSessions, 3);
  work.strain.enabled = true;
  work.strain.availability.mon = [b(360, 420)];
  work.strain = stepSessions(work.strain, "max", 1);
  work.strain.availability = copyToAll(work.strain.availability, "mon");
  assert.deepEqual(work.recovery.availability.tue, [], "recovery untouched by strain's copy to all");
  assert.equal(work.recovery.maxSessions, 5);

  work.recovery.enabled = true;
  work.recovery.availability.sat = [b(500, 400)];
  assert.equal(canSaveWorkingCopy(work), false, "an enabled invalid row blocks save");
  work.recovery.enabled = false;
  assert.equal(canSaveWorkingCopy(work), true, "a disabled row does not");
  assert.deepEqual(activitiesFromWorkingCopy(work).map((a) => a.type), ["strain"], "only enabled rows are saved");
  work.recovery.enabled = true;
  assert.deepEqual(work.recovery.availability.sat, [b(500, 400)], "toggling off and on keeps entries");
});

test("working copy round-trips saved values and sorts blocks", () => {
  const saved = [{ type: "recovery", availability: { ...emptyAvailability(), sun: [b(600, 660), b(300, 360)] }, minSessions: 1, maxSessions: 2 }];
  const work = createWorkingCopy(saved);
  assert.equal(work.recovery.enabled, true);
  assert.equal(work.strain.enabled, false);
  const out = activitiesFromWorkingCopy(work);
  assert.deepEqual(out[0].availability.sun, [b(300, 360), b(600, 660)]);
  assert.equal(out[0].minSessions, 1);
  work.recovery.availability.sun.push(b(0, 30));
  assert.equal(saved[0].availability.sun.length, 2, "editing the copy leaves the saved draft alone");
});

test("activities section view model", () => {
  assert.deepEqual(buildActivitiesViewModel([]), { count: 0, mode: "empty", cards: [], canStart: false });
  const one = buildActivitiesViewModel([{ type: "strain", minSessions: 3, maxSessions: 5 }]);
  assert.equal(one.count, 1);
  assert.deepEqual(one.cards, [{ type: "strain", name: "ANY STRAIN ACTIVITY", sessions: "3-5 SESSIONS" }]);
  assert.equal(sessionsLabel({ minSessions: 3, maxSessions: 3 }), "3 SESSIONS");
  assert.equal(sessionsLabel({ minSessions: 1, maxSessions: 1 }), "1 SESSION");
  const two = buildActivitiesViewModel([{ type: "recovery", minSessions: 1, maxSessions: 2 }, { type: "strain", minSessions: 3, maxSessions: 5 }]);
  assert.deepEqual(two.cards.map((c) => c.type), ["strain", "recovery"]);
});

test("saved plan: shape, write and read back under the user's key", () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const activities = [{ type: "strain", availability: { ...emptyAvailability(), mon: [b(360, 420)] }, minSessions: 3, maxSessions: 5 }];
  const plan = buildSavedPlan(activities, new Date("2026-11-16T12:00:00Z"));
  assert.equal(plan.version, 1);
  assert.equal(plan.name, "Enhanced Custom Plan");
  assert.equal(plan.savedAt, "2026-11-16T12:00:00.000Z");
  assert.deepEqual(plan.metrics, [{ id: "weekly-activity-time", targetMinutes: 180 }, { id: "weekly-recovery-time", targetMinutes: 60 }]);
  assert.equal(writePlan(storage, 42, plan), true);
  assert.deepEqual(readPlan(storage, 42), plan);
  assert.equal(readPlan(storage, 7), null);
});

test("saving fails safely", () => {
  const plan = buildSavedPlan([{ type: "strain", availability: emptyAvailability(), minSessions: 3, maxSessions: 5 }], new Date());
  const throwing = { setItem: () => { throw new Error("quota"); } };
  assert.equal(writePlan(throwing, 42, plan), false);
  assert.equal(writePlan({ setItem() {} }, null, plan), false, "no user id yet");
  assert.equal(writePlan({ setItem() {} }, 42, buildSavedPlan([], new Date())), false, "no activities");
});

test("time input conversion and route", () => {
  assert.equal(minutesToTime(365), "06:05");
  assert.equal(timeToMinutes("18:30"), 1110);
  assert.equal(timeToMinutes(""), null);
  assert.equal(parseRoute("#/plans/custom/activities"), "activity-goal");
  assert.equal(parentHash("activity-goal"), "#/plans/custom");
  assert.equal(hasInvalidBlock(emptyAvailability()), false);
});
