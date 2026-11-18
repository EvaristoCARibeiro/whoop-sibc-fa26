// The shared activity row: its look per kind, and static checks on the CSS and code.
const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;
const { readFileSync, readdirSync } = await import("node:fs");
const { rowLook } = await import("../site/js/entry-row.js");

const site = new URL("../site/", import.meta.url);
const css = readFileSync(new URL("styles.css", site), "utf8");
const jsFiles = readdirSync(new URL("js/", site)).filter((f) => f.endsWith(".js"));
const js = Object.fromEntries(jsFiles.map((f) => [f, readFileSync(new URL(`js/${f}`, site), "utf8")]));

test("each kind gets the right classes and icon", () => {
  assert.deepEqual(rowLook({ kind: "sleep" }), { classes: ["entry-row", "is-sleep"], icon: "moon" });
  assert.deepEqual(rowLook({ kind: "nap" }).icon, "moon");
  assert.deepEqual(rowLook({ kind: "workout", type: "strain" }), { classes: ["entry-row", "is-workout"], icon: "bolt" });
  assert.equal(rowLook({ kind: "workout", type: "recovery" }).icon, "seated");
  for (const state of ["planned", "awaiting", "pending"]) {
    assert.deepEqual(rowLook({ kind: "planned", type: "strain", state }).classes, ["entry-row", "is-ghost", "is-dashed"], state);
  }
  const missed = rowLook({ kind: "planned", type: "recovery", state: "missed" });
  assert.deepEqual(missed, { classes: ["entry-row", "is-ghost", "is-missed"], icon: "seated" }, "missed: no outline");
});

test("labels never break inside a word", () => {
  const rule = css.match(/\.entry-label \{[^}]*\}/)[0];
  for (const part of ["overflow-wrap: normal", "word-break: normal", "hyphens: none"]) assert.ok(rule.includes(part), part);
});

test("row markup lives only in entry-row.js; row styles only in its CSS block", () => {
  const builders = jsFiles.filter((f) => /"entry-(row|badge|rail|times)/.test(js[f]));
  assert.deepEqual(builders, ["entry-row.js"]);
  for (const old of ["suggestion-day", "suggestion-title", "badge-ghost", "activities-card", "\"tick\""]) {
    assert.ok(!css.includes(old.replace(/"/g, "")) || old === "\"tick\"", `old CSS ${old} is gone`);
    for (const f of jsFiles) assert.ok(!js[f].includes(old), `${f} still uses ${old}`);
  }
  const defs = css.match(/^[^\n{]*\.entry-row[^\n{]*\{/gm) ?? [];
  const blockStart = css.indexOf("/* The one activity row");
  assert.ok(blockStart > 0);
  for (const d of defs) assert.ok(css.indexOf(d) > blockStart, `entry-row style outside its block: ${d}`);
});

test("no raw colors outside the :root token block (CSS and JS)", () => {
  const roots = css.match(/:root \{[\s\S]*?\n\}/g) ?? [];
  assert.equal(roots.length, 1, "one :root block");
  const rest = css.replace(roots[0], "");
  assert.deepEqual(rest.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) ?? [], []);
  for (const f of jsFiles) assert.deepEqual(js[f].match(/#[0-9a-fA-F]{6}\b|rgba?\(/g) ?? [], [], f);
});

test("pace texts that were removed stay removed", () => {
  for (const f of jsFiles) for (const s of ["Still needed", "Sessions ahead", "To get there"]) assert.ok(!js[f].includes(s), `${f}: ${s}`);
});
