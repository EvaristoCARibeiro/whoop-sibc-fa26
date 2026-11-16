import { test } from "node:test";
import assert from "node:assert/strict";
import { draftActivities, sameActivities, detailsActions, emptyAvailability } from "../site/js/activity-goal.js";
import { removePlan, writePlan, readPlan } from "../site/js/plan-store.js";

const b = (start, end) => ({ start, end });
const strain = (blocks = [b(360, 420)], min = 3, max = 5) => ({ type: "strain", availability: { ...emptyAvailability(), mon: blocks }, minSessions: min, maxSessions: max });
const saved = { version: 1, activities: [strain()] };

test("draft starts from the saved plan, as a copy; no plan means empty", () => {
  const draft = draftActivities(saved);
  assert.deepEqual(draft, saved.activities);
  draft[0].availability.mon.push(b(600, 660));
  assert.equal(saved.activities[0].availability.mon.length, 1);
  assert.deepEqual(draftActivities(null), []);
});

test("SAVE PLAN: disabled when unchanged or empty, enabled after a change", () => {
  assert.deepEqual(detailsActions(draftActivities(saved), saved), { running: true, canSave: false });
  assert.equal(detailsActions([strain([b(360, 480)])], saved).canSave, true, "window changed");
  assert.equal(detailsActions([strain(undefined, 2, 5)], saved).canSave, true, "limit changed");
  assert.equal(detailsActions([strain(), { ...strain(), type: "recovery" }], saved).canSave, true, "type added");
  assert.equal(detailsActions([], saved).canSave, false);
  assert.ok(sameActivities([strain([b(600, 660), b(360, 420)])], [strain([b(360, 420), b(600, 660)])]), "block order ignored");
});

test("no running plan: START PLAN only", () => {
  assert.deepEqual(detailsActions([], null), { running: false, canStart: false });
  assert.deepEqual(detailsActions([strain()], null), { running: false, canStart: true });
});

test("END PLAN removes plan and schedule; a throwing storage keeps them", () => {
  const map = new Map([["pulse.schedule.42", "{}"], ["pulse.schedule.7", "{}"]]);
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  writePlan(storage, 42, saved);
  assert.equal(removePlan(storage, 42), true);
  assert.equal(readPlan(storage, 42), null);
  assert.equal(map.has("pulse.schedule.42"), false);
  assert.equal(map.has("pulse.schedule.7"), true, "other users untouched");
  assert.equal(removePlan({ removeItem() { throw new Error("blocked"); } }, 42), false);
  assert.equal(removePlan(storage, null), false);
});
