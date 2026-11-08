// Acceptance tests. Open tests.html in a browser to run them.
(function () {
  const NS = window.MyPlanSchedule;
  const sample = NS.sampleData;
  const fixture = document.getElementById("fixture");
  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });

  function equal(actual, expected, label = "value") {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b) throw new Error(`${label}: got ${a}, expected ${b}`);
  }
  const ok = (condition, label) => {
    if (!condition) throw new Error(label);
  };
  function throws(fn, label) {
    try {
      fn();
    } catch {
      return;
    }
    throw new Error(`${label}: expected an error`);
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  function pageWith(overrides = {}) {
    const calls = { saved: [], back: 0, errors: [] };
    NS.mountBuildSchedulePage(fixture, {
      strainGoal: sample.strainGoal,
      initialSchedule: sample.schedule,
      initialSelectedDay: "wednesday",
      onBack: () => (calls.back += 1),
      onSave: (payload) => calls.saved.push(payload),
      onSaveError: (error) => calls.errors.push(error),
      ...overrides,
    });
    return calls;
  }

  const buttons = () => [...fixture.querySelectorAll("button")];
  const nameOf = (button) => button.getAttribute("aria-label") || button.textContent.trim();
  function button(name) {
    const match = buttons().find((b) => nameOf(b) === name);
    ok(match, `No button named "${name}". Found: ${buttons().map(nameOf).join(" | ")}`);
    return match;
  }
  const hasButton = (name) => buttons().some((b) => nameOf(b) === name);
  function input(label) {
    const match = fixture.querySelector(`input[aria-label="${label}"]`);
    ok(match, `No input named "${label}"`);
    return match;
  }
  function setTime(label, value) {
    const element = input(label);
    element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const statusText = () => fixture.querySelector('[role="status"]').textContent;
  const save = () => fixture.querySelector(".bs-save");
  const add = () => button("+ ADD TIME BLOCK");
  const copy = () => button("COPY TO ALL");
  const text = () => fixture.textContent;
  const visibleErrors = (message) =>
    [...fixture.querySelectorAll(".bs-block-error")].filter(
      (el) => !el.hidden && el.textContent === message,
    ).length;
  const withDay = (day, blocks) => ({ ...NS.emptySchedule(), [day]: blocks });

  function scheduleWithHours(hours) {
    const end = 6 * 60 + hours * 60;
    const pad = (n) => String(n).padStart(2, "0");
    return withDay("saturday", [{ start: "06:00", end: `${pad(Math.floor(end / 60))}:${pad(end % 60)}` }]);
  }

  // Bounds, checked through the rendered page.
  [
    [12.0, 7, 5, true],
    [9.5, 0.5, 4, true],
    [10.0, 0.5, 3, false],
    [13.9, 3, 4, true],
    [14.0, 2, 3, false],
    [14.0, 3, 4, true],
    [17.5, 7, 5, true],
    [18.0, 7, 4, true],
    [21.0, 1, 3, false],
    [21.0, 10, 5, true],
  ].forEach(([goal, hours, row, canSave]) => {
    test(`goal ${goal.toFixed(1)} with ${hours}h free is row ${row}`, () => {
      const schedule = scheduleWithHours(hours);
      pageWith({ strainGoal: goal, initialSchedule: schedule, initialSelectedDay: "saturday" });
      const fit = NS.evaluateFit(schedule, goal);
      equal(fit.row, row, "row");
      equal(statusText(), fit.message, "message");
      equal(save().disabled, !canSave, "disabled");
    });
  });

  [[9.5, 2], [13.9, 4], [14.0, 7], [18.0, 10]].forEach(([goal, warn]) => {
    test(`goal ${goal} warns at ${warn}h`, () => equal(NS.getStrainBound(goal).warnBelowHours, warn));
  });

  test("uses the exact row 3, 4 and 5 messages", () => {
    equal(
      NS.evaluateFit(scheduleWithHours(7), 12).message,
      "You have 7h free. A strain goal of 12.0 usually takes about 4h a week.",
    );
    equal(
      NS.evaluateFit(scheduleWithHours(3), 14).message,
      "A strain goal of 14.0 usually takes about 7h a week. With 3h free, it may be hard to reach.",
    );
    equal(
      NS.evaluateFit(scheduleWithHours(1), 21).message,
      "A strain goal of 21.0 isn't realistic with 1h free. Add more time or lower your goal.",
    );
  });

  test("only row 5 is success toned", () => {
    equal(NS.evaluateFit(scheduleWithHours(7), 12).tone, "success");
    equal(NS.evaluateFit(scheduleWithHours(3), 14).tone, "warning");
  });

  test("selects the bound regardless of table order", () => {
    equal(NS.getStrainBound(15, [...NS.strainBounds].reverse()).minGoal, 14);
  });

  // Validation.
  test("empty time error comes first", () => {
    equal(NS.getBlockErrors([{ start: "", end: "07:00" }]), ["Pick a start and end time."]);
  });

  test("end at or before start is an error", () => {
    const message = "End time must be after the start time.";
    equal(NS.getBlockErrors([{ start: "07:00", end: "07:00" }]), [message]);
    equal(NS.getBlockErrors([{ start: "08:00", end: "07:00" }]), [message]);
  });

  test("backwards and incomplete blocks do not cause overlap", () => {
    const errors = NS.getBlockErrors([
      { start: "06:00", end: "08:00" },
      { start: "09:00", end: "05:00" },
      { start: "07:00", end: "" },
    ]);
    equal(errors[0], null);
  });

  // New block defaults.
  test("new block on an empty day is 06:00 to 07:00", () => {
    equal(NS.createNewBlock([]), { start: "06:00", end: "07:00" });
  });
  test("new block with no last end is 12:00 to 13:00", () => {
    equal(NS.createNewBlock([{ start: "06:00", end: "" }]), { start: "12:00", end: "13:00" });
  });
  test("new block follows the last listed block, not the latest", () => {
    equal(
      NS.createNewBlock([
        { start: "18:00", end: "19:00" },
        { start: "06:00", end: "07:00" },
      ]),
      { start: "08:00", end: "09:00" },
    );
  });

  // Formatting and schema.
  test("formats hours", () => {
    equal([1, 2.5, 80 / 60].map(NS.formatHours), ["1h", "2.5h", "1.3h"]);
  });
  test("schema accepts the sample data", () => NS.assertValidPayload(sample));
  test("schema rejects bad payloads", () => {
    throws(() => NS.assertValidPayload({ ...sample, extra: 1 }), "extra property");
    throws(() => NS.assertValidPayload({ ...sample, strainGoal: 22 }), "goal above 21");
    throws(() => NS.assertValidPayload({ ...sample, freeHours: 0 }), "zero hours");
    throws(
      () =>
        NS.assertValidPayload({
          ...sample,
          schedule: { ...sample.schedule, sunday: [{ start: "24:00", end: "25:00" }] },
        }),
      "bad time",
    );
  });

  // Page interactions.
  test("sample data shows totals, names and goal", () => {
    pageWith();
    ok(text().includes("4 days free"), "days free");
    equal(button("Wednesday, 2.5h free").getAttribute("aria-pressed"), "true", "Wednesday pressed");
    equal(button("Tuesday, no free time").getAttribute("aria-pressed"), "false", "Tuesday pressed");
    ok(text().includes("Weekly avg strain goal: 12.0"), "goal pill");
    equal(save().disabled, false, "save");
  });

  test("uses the singular day label", () => {
    pageWith({ initialSchedule: withDay("monday", [{ start: "06:00", end: "16:00" }]) });
    ok(text().includes("1 day free"), "1 day free");
  });

  test("back button calls onBack", () => {
    const calls = pageWith();
    button("Back to weekly strain goal").click();
    equal(calls.back, 1);
  });

  test("empty day shows empty state and disables Copy", () => {
    pageWith();
    button("Tuesday, no free time").click();
    ok(!fixture.querySelector(".bs-empty").hidden, "empty text");
    equal(fixture.querySelector(".bs-editor-hours").textContent, "No time added");
    equal(copy().disabled, true);
  });

  test("end before start shows error, adds 0 hours and blocks Save", () => {
    pageWith();
    setTime("Wednesday block 2 end time", "17:00");
    equal(visibleErrors("End time must be after the start time."), 1);
    ok(hasButton("Wednesday, 1h free"), "hours");
    equal(statusText(), "Fix the time block on Wednesday before saving.");
    equal(save().disabled, true);
  });

  test("errors on Tuesday and Friday name Tuesday", () => {
    const bad = [{ start: "08:00", end: "07:00" }];
    pageWith({ initialSchedule: { ...NS.emptySchedule(), tuesday: bad, friday: bad } });
    equal(statusText(), "Fix the time block on Tuesday before saving.");
  });

  test("overlapping blocks both show the error", () => {
    pageWith({
      initialSchedule: withDay("wednesday", [
        { start: "06:00", end: "08:00" },
        { start: "07:00", end: "09:00" },
      ]),
    });
    equal(visibleErrors("This overlaps another time block."), 2);
  });

  test("touching blocks do not overlap", () => {
    pageWith({
      initialSchedule: withDay("wednesday", [
        { start: "06:00", end: "07:00" },
        { start: "07:00", end: "08:00" },
      ]),
    });
    equal(visibleErrors("This overlaps another time block."), 0);
  });

  test("Add is disabled at 3 blocks", () => {
    pageWith();
    equal(add().disabled, false);
    add().click();
    equal(add().disabled, true);
  });

  test("new block after 18:00 is 19:00 to 20:00", () => {
    pageWith({ initialSchedule: withDay("wednesday", [{ start: "17:00", end: "18:00" }]) });
    add().click();
    equal(input("Wednesday block 2 start time").value, "19:00");
    equal(input("Wednesday block 2 end time").value, "20:00");
  });

  test("new block after 23:30 is 23:00 to 23:59", () => {
    pageWith({ initialSchedule: withDay("wednesday", [{ start: "22:00", end: "23:30" }]) });
    add().click();
    equal(input("Wednesday block 2 start time").value, "23:00");
    equal(input("Wednesday block 2 end time").value, "23:59");
  });

  test("Copy to all makes 7 independent copies", () => {
    pageWith();
    copy().click();
    ok(text().includes("7 days free"), "7 days");
    equal(buttons().filter((b) => nameOf(b).endsWith(", 2.5h free")).length, 7);
    button("Friday, 2.5h free").click();
    setTime("Friday block 1 end time", "08:00");
    ok(hasButton("Friday, 3.5h free"), "Friday changed");
    ok(hasButton("Monday, 2.5h free"), "Monday unchanged");
    ok(hasButton("Wednesday, 2.5h free"), "Wednesday unchanged");
  });

  test("Copy to all includes blocks with errors", () => {
    pageWith({ initialSchedule: withDay("wednesday", [{ start: "08:00", end: "07:00" }]) });
    copy().click();
    equal(statusText(), "Fix the time block on Monday before saving.");
  });

  test("removing every block shows row 2 and blocks Save", () => {
    pageWith({ initialSchedule: withDay("wednesday", [{ start: "06:00", end: "16:00" }]) });
    button("Remove Wednesday block 1").click();
    equal(statusText(), "Add at least one time block to save your schedule.");
    equal(save().disabled, true);
  });

  test("editing keeps the same input element so focus is not lost", () => {
    pageWith();
    const element = input("Wednesday block 1 end time");
    setTime("Wednesday block 1 end time", "07:30");
    ok(element === input("Wednesday block 1 end time"), "input was replaced");
  });

  test("Save sends the payload, edit resets, day selection does not", async () => {
    const calls = pageWith();
    save().click();
    await tick();
    equal(save().textContent, "SCHEDULE SAVED");
    equal(calls.saved, [sample], "payload");
    button("Monday, 1h free").click();
    equal(save().textContent, "SCHEDULE SAVED");
    setTime("Monday block 1 end time", "07:30");
    equal(save().textContent, "SAVE SCHEDULE");
  });

  test("warning case saves normally without a dialog", async () => {
    const calls = pageWith({ initialSchedule: withDay("monday", [{ start: "06:00", end: "08:00" }]) });
    ok(statusText().includes("it may be hard to reach"), "row 4");
    save().click();
    await tick();
    equal(save().textContent, "SCHEDULE SAVED");
    equal(calls.saved.length, 1);
    ok(!fixture.querySelector("dialog, [role=dialog]"), "dialog");
  });

  test("failed save keeps entries and label", async () => {
    const failure = new Error("network");
    const calls = pageWith({ onSave: () => Promise.reject(failure) });
    save().click();
    await tick();
    equal(calls.errors.length, 1);
    equal(save().textContent, "SAVE SCHEDULE");
    equal(input("Wednesday block 2 end time").value, "19:30");
  });

  test("edit during an in-flight save does not show saved", async () => {
    let finish;
    pageWith({ onSave: () => new Promise((resolve) => (finish = resolve)) });
    save().click();
    setTime("Wednesday block 1 end time", "07:30");
    finish();
    await tick();
    equal(save().textContent, "SAVE SCHEDULE");
  });

  test("has no workout frequency control", () => {
    pageWith();
    ok(!/how many times|workouts? per week|(minimum|maximum) workouts?/i.test(text()), "copy");
    ok(!/only schedule workouts/i.test(text()), "out of scope copy");
  });

  async function run() {
    const results = document.getElementById("results");
    const failures = [];
    for (const { name, fn } of tests) {
      const item = document.createElement("li");
      try {
        await fn();
        item.textContent = `PASS ${name}`;
      } catch (error) {
        failures.push(`${name}: ${error.message}`);
        item.textContent = `FAIL ${name}: ${error.message}`;
        item.className = "fail";
      }
      results.append(item);
    }
    fixture.replaceChildren();
    document.getElementById("summary").textContent =
      `${tests.length - failures.length} of ${tests.length} passed`;
    window.testResults = { total: tests.length, failures };
  }

  run();
})();
