process.env.TZ = "America/New_York";

const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const W = await import("../site/js/week-view.js");
const { parseRoute, parseDayParam, backAction } = await import("../site/js/route.js");

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const ws = local(2026, 11, 9);
const item = (type, day, startMin, durationMin) => ({ id: `${type}-${day}-${startMin}`, type, day, startMin, durationMin });
const s = (status, type = "strain", day = 0, startMin = 360, durationMin = 45) => ({ kind: "suggestion", status, item: item(type, day, startMin, durationMin) });
const extra = (day, minutes, h = 18) => {
  const start = local(2026, 11, 9 + day, h);
  return { kind: "extra", workout: { sport_name: "tennis", start: start.toISOString(), end: new Date(start.getTime() + minutes * 60000).toISOString() } };
};

test("routes: daily with and without a day; day param inside this week only", () => {
  assert.equal(parseRoute("#/daily"), "daily");
  assert.equal(parseRoute("#/daily?day=2026-11-10"), "daily");
  assert.equal(parseRoute("#/plan?day=2026-11-10"), "home");
  const dates = W.weekDates(ws);
  assert.equal(parseDayParam("#/daily?day=2026-11-10", "2026-11-11", dates), "2026-11-10");
  for (const bad of ["#/daily", "#/daily?day=2026-11-08", "#/daily?day=2026-13-40", "#/daily?day=x"]) {
    assert.equal(parseDayParam(bad, "2026-11-11", dates), "2026-11-11", bad);
  }
  assert.equal(backAction(["#/daily"], "daily"), "#/");
});

test("week range labels", () => {
  assert.equal(W.weekRangeLabel(ws), "MON NOV 9 – SUN NOV 15");
  assert.equal(W.weekRangeLabel(local(2026, 10, 26)), "MON OCT 26 – SUN NOV 1", "across the DST change");
  assert.deepEqual(W.weekDates(local(2026, 10, 26)).slice(-1), ["2026-11-01"]);
});

test("week strip precedence and links", () => {
  const entries = [s("DONE", "strain", 0), s("MISSED", "recovery", 0, 1080, 20), s("DONE", "strain", 1), extra(2, 30), s("AWAITING SYNC", "strain", 3), s("PLANNED", "strain", 4)];
  const strip = W.weekStrip(entries, local(2026, 11, 12, 9), ws);
  assert.deepEqual(strip.map((d) => d.outcome), ["missed", "done", "extra", "planned", "planned", "empty", "empty"]);
  assert.equal(strip[1].href, "#/daily?day=2026-11-10");
  assert.equal(strip[3].isToday, true);
});

test("summary tiles", () => {
  const entries = [s("DONE"), s("MISSED", "strain", 1), s("PLANNED", "strain", 4, 360, 60), s("AWAITING SYNC", "strain", 2), extra(5, 30)];
  assert.deepEqual(W.summaryTiles(entries, []).map((t) => [t.label, t.value, t.line]), [
    ["PLANNED DONE", "1/3", "1 missed · 1 ahead · 1 awaiting sync"], // the session still ahead is not counted
    ["EXTRA", "1", "0:30 outside the plan"],
    ["MISSED", "1", "0:45 of planned time"],
    ["STILL AHEAD", "1", "1:00 planned"],
  ]);
  assert.deepEqual(W.summaryTiles([], []).map((t) => t.value), ["0/0", "0", "0", "0"]);
  assert.equal(W.summaryTiles([s("PLANNED"), s("PLANNED", "strain", 4)], [])[0].value, "0/0", "nothing due yet");
  assert.deepEqual(W.summaryTiles(null, []).map((t) => t.value), ["—", "—", "—", "—"]);
});

const pace = (doneMin, entries, opts = {}) => W.pace({ type: "strain", doneMin, entries, items: entries.filter((e) => e.item).map((e) => e.item), minSessions: 3, ...opts });

test("pace: the four outcomes and their boundaries", () => {
  assert.equal(pace(180, []).status, "GOAL REACHED");
  assert.deepEqual(Object.keys(pace(200, [])).sort(), ["projected", "rate", "sentence", "status", "tone"], "only a status and one sentence");

  const onPace = pace(90, [s("DONE"), s("PLANNED", "strain", 3, 360, 90)]); // rate 1: 90 + 90 = 180 exactly
  assert.equal(onPace.status, "ON PACE");
  assert.equal(onPace.sentence, "At this rate you'll finish the week at 3:00 of 3:00. Keep your 1 remaining session.");

  const behind = pace(90, [s("DONE"), s("MISSED", "strain", 1), s("PLANNED", "strain", 3, 360, 90)]); // rate 0.5 -> 135; 90+90 = 180 exactly
  assert.equal(behind.status, "BEHIND PACE");
  assert.match(behind.sentence, /finish at 2:15 of 3:00 \(75%\)\. You'll still make it if you do all 1 remaining planned session\.$/);

  const off = pace(30, [s("PLANNED", "strain", 4, 360, 45)]);
  assert.equal(off.status, "OFF PACE");
  // remain 150, ahead 45, short 105, L = 45 -> ceil(105/45) = 3
  assert.match(off.sentence, /fall 1:45 short: add about 3 extra sessions of 45 min\.$/);

  const none = pace(30, []);
  assert.equal(none.sentence, "No planned sessions left. You're at 0:30 of 3:00 (17%); an extra session of about 150 min would close the gap.");
});

test("pace: rate details, awaiting sync excluded, L fallback", () => {
  assert.equal(pace(0, [s("PLANNED")]).rate, 1, "nothing due yet");
  const p = pace(100, [s("AWAITING SYNC", "strain", 1, 360, 60), s("PLANNED", "strain", 4, 360, 30)]);
  assert.equal(p.projected, 130, "awaiting sync is neither due nor ahead");
  assert.equal(W.sessionLengthFor("strain", [], 3), 60, "180 / 3");
  assert.equal(W.sessionLengthFor("recovery", [], 5), 20, "clamped to 20");
  assert.equal(W.sessionLengthFor("strain", [item("strain", 0, 0, 40), item("strain", 1, 0, 52)], 3), 45, "average rounded to 5");
});

test("day summary: percent, verdicts, counts", () => {
  const today = 2;
  assert.equal(W.dayPercent([]), null);
  assert.equal(W.dayPercent([s("DONE", "strain", 0), s("MISSED", "recovery", 0)]), 50);
  assert.equal(W.dayPercent([s("PLANNED", "strain", 5)]), 0, "future day with planned items");

  assert.equal(W.dayVerdict([], 0, today).verdict, "Nothing planned for this day.");
  assert.equal(W.dayVerdict([s("PLANNED", "strain", 4), s("PLANNED", "recovery", 4, 1080, 20)], 4, today).verdict,
    "2 planned sessions: Strain at 6:00 AM, Recovery at 6:00 PM.");
  assert.equal(W.dayVerdict([s("DONE", "strain", 2), s("PLANNED", "recovery", 2, 1080, 20)], 2, today).verdict,
    "1 of 2 planned done so far. Next up: Recovery at 6:00 PM.");
  assert.equal(W.dayVerdict([s("DONE", "strain", 0)], 0, today).verdict, "All 1 planned session done.");
  const mixed = W.dayVerdict([s("DONE"), s("MISSED", "recovery"), s("AWAITING SYNC", "strain", 0, 900), extra(0, 30)], 0, today);
  assert.equal(mixed.verdict, "1 of 3 planned sessions done, 1 missed. 1 awaiting sync. 1 extra workout.");
  assert.equal(mixed.counts, "1 done · 1 missed · 1 awaiting sync · 1 extra");
});

test("extras land on their local start date, also just before midnight", () => {
  const late = { kind: "extra", workout: { start: local(2026, 11, 10, 23, 50).toISOString(), end: local(2026, 11, 11, 0, 30).toISOString() } };
  assert.equal(W.entryDay(late), 1);
  assert.equal(W.dayEntries([late], 1).length, 1);
});
