process.env.TZ = "America/New_York";
const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const { startLabel } = await import("../site/js/today.js");

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

test("[Mon] prefix only when the start is on an earlier day", () => {
  const now = local(2026, 11, 17, 9); // Tuesday
  assert.equal(startLabel(local(2026, 11, 16, 23, 5).toISOString(), now), "[Mon] 11:05 PM");
  assert.equal(startLabel(local(2026, 11, 17, 0, 0).toISOString(), now), "12:00 AM", "just after midnight is today");
  assert.equal(startLabel(local(2026, 11, 16, 23, 59).toISOString(), now), "[Mon] 11:59 PM", "just before midnight is yesterday");
  assert.equal(startLabel(local(2026, 11, 17, 6, 30).toISOString(), now), "6:30 AM");
});

test("across the daylight-saving change and without now", () => {
  const now = local(2026, 11, 1, 8); // Sunday, clocks went back at 2 AM
  assert.equal(startLabel(local(2026, 10, 31, 22, 30).toISOString(), now), "[Sat] 10:30 PM");
  assert.equal(startLabel(local(2026, 11, 1, 1, 30).toISOString(), now), "1:30 AM");
  assert.equal(startLabel(local(2026, 11, 16, 23, 5).toISOString()), "11:05 PM", "no now, no prefix");
  assert.equal(startLabel(null, now), null);
});
