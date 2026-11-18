process.env.TZ = "America/New_York";
const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const { predictStrain, predictions, predictionBadge, historyStart, strainReport } = await import("../site/js/strain.js");
const { ghost } = await import("../site/js/planned-rows.js");

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const now = local(2026, 11, 17, 12); // Tuesday; this week starts Mon Nov 16
const w = (date, strain, sport_name = "running", extra = {}) => ({
  id: `${sport_name}-${date.getTime()}`, sport_name, start: date.toISOString(), end: new Date(date.getTime() + 1800000).toISOString(),
  score_state: "SCORED", score: { strain }, ...extra,
});

test("one scored workout gives its strain; two give the mean, one decimal", () => {
  assert.equal(predictStrain([w(local(2026, 11, 10, 7), 8.4)], "strain", now), 8.4);
  assert.equal(predictStrain([w(local(2026, 11, 10, 7), 8.4), w(local(2026, 11, 12, 7), 5.15)], "strain", now), 6.8);
  assert.equal(predictStrain([w(local(2026, 11, 10, 7), 7), w(local(2026, 11, 11, 7), 7.1), w(local(2026, 11, 12, 7), 7.1)], "strain", now), 7.1, "7.0666 rounds to 7.1");
});

test("unscored, missing strain and the other type are ignored; none gives null", () => {
  const list = [
    w(local(2026, 11, 10, 7), 9, "running", { score_state: "PENDING_SCORE" }),
    w(local(2026, 11, 10, 8), 9, "running", { score: {} }),
    w(local(2026, 11, 10, 9), 3.2, "Meditation"),
    w(local(2026, 11, 10, 10), 10),
  ];
  assert.equal(predictStrain(list, "strain", now), 10);
  assert.equal(predictStrain(list, "recovery", now), 3.2, "strain and recovery differ");
  assert.equal(predictStrain([], "strain", now), null);
  assert.equal(predictStrain([w(local(2026, 11, 10, 9), 3.2, "Meditation")], "strain", now), null);
  assert.deepEqual(predictions(null, now), { strain: null, recovery: null }, "loading or failed");
});

test("window: this week and four weeks back count, five weeks back does not", () => {
  assert.deepEqual(historyStart(now), local(2026, 10, 19));
  assert.equal(predictStrain([w(local(2026, 11, 16, 7), 6)], "strain", now), 6, "this week, before today");
  assert.equal(predictStrain([w(local(2026, 10, 19, 7), 4)], "strain", now), 4, "four weeks before this Monday");
  assert.equal(predictStrain([w(local(2026, 10, 18, 7), 4)], "strain", now), null, "five weeks back");
  assert.equal(strainReport([w(local(2026, 10, 18, 7), 4)], "strain", now).reason, "no scored strain workouts");
});

test("ghost badges show the prediction, or a dash", () => {
  const item = { id: "x", type: "strain", day: 1, startMin: 360, durationMin: 35 };
  const ws = local(2026, 11, 16);
  assert.equal(ghost(item, ws, "missed", { strain: 7.24, recovery: null }).row.badge, "7.2");
  assert.equal(ghost({ ...item, type: "recovery" }, ws, "planned", { strain: 7.2, recovery: null }).row.badge, "–");
  assert.equal(predictionBadge(0), "0.0");
  assert.match(ghost(item, ws, "planned", { strain: 7.2 }).row.ariaLabel, /predicted strain 7\.2/);
});
