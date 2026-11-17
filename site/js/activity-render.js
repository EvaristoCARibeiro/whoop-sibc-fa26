// DOM for the Activity Goal page and the Plan Details activities section.
// All state lives in the caller's working copy; every change calls onChange() and the page re-renders.
// Focus is kept across re-renders through data-focus keys.
import {
  DAYS, DAY_LETTERS, DAY_NAMES, ACTIVITY_TYPES, ACTIVITY_LABELS, blockErrors, dayMinutes, freeTimeLabel,
  daysFreeLabel, nextBlock, sortBlocks, copyToAll, copyNeedsConfirm, minutesToTime, timeToMinutes,
  stepperState, stepSessions, sessionWord,
} from "./activity-goal.js";
import { seatedFigure } from "./plan-render.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

export function starJump(className) {
  const root = svg("svg", { viewBox: "0 0 24 24", class: className, "aria-hidden": "true" });
  root.append(svg("circle", { cx: 12, cy: 4, r: 2.2 }), svg("path", { d: "M12 7.5v7M12 9 5 4M12 9l7-5M12 14.5 7 21M12 14.5l5 6.5" }));
  return root;
}

export function activityIcon(type, className) {
  return type === "strain" ? starJump(className) : seatedFigure(className);
}

function button(className, label, onClick, { disabled = false, aria = null, focus = null } = {}) {
  const node = el("button", className, label);
  node.type = "button";
  node.disabled = disabled;
  if (aria) node.setAttribute("aria-label", aria);
  if (focus) node.dataset.focus = focus;
  node.addEventListener("click", onClick);
  return node;
}

function timeField(value, label, focus, onCommit, invalid) {
  const input = el("input", invalid ? "time-input is-invalid" : "time-input");
  input.type = "time";
  input.value = minutesToTime(value);
  input.setAttribute("aria-label", label);
  input.dataset.focus = focus;
  input.addEventListener("change", () => {
    const minutes = timeToMinutes(input.value);
    if (minutes !== null) onCommit(minutes);
  });
  return input;
}

// --- the page

export function renderActivityGoal(container, work, { onChange, confirmState }) {
  const active = document.activeElement?.dataset?.focus ?? null;
  container.replaceChildren(...ACTIVITY_TYPES.map((type) => activityRow(type, work, onChange, confirmState)));
  if (active) container.querySelector(`[data-focus="${CSS.escape(active)}"]`)?.focus({ preventScroll: true });
}

function activityRow(type, work, onChange, confirmState) {
  const entry = work[type];
  const card = el("section", entry.enabled ? "card activity-row is-on" : "card activity-row");
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", ACTIVITY_LABELS[type]);

  const head = el("div", "activity-row-head");
  const name = el("span", "activity-row-name", ACTIVITY_LABELS[type]);
  name.id = `activity-name-${type}`;
  const toggle = el("button", "switch");
  toggle.type = "button";
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", String(entry.enabled));
  toggle.setAttribute("aria-labelledby", name.id);
  toggle.dataset.focus = `${type}-switch`;
  toggle.append(el("span", "switch-knob"));
  const flip = () => { entry.enabled = !entry.enabled; onChange(); };
  toggle.addEventListener("click", (event) => { event.stopPropagation(); flip(); });
  head.addEventListener("click", flip); // the whole row toggles
  head.append(activityIcon(type, "activity-row-icon"), name, toggle);
  card.append(head);

  if (entry.enabled) card.append(whenFree(type, entry, onChange, confirmState), howMany(type, entry, onChange));
  return card;
}

function whenFree(type, entry, onChange, confirmState) {
  const box = el("div", "subcard");
  const top = el("div", "subcard-head");
  top.append(el("h3", "subcard-title", "WHEN ARE YOU FREE?"), el("span", "subcard-note", daysFreeLabel(entry.availability)));
  box.append(top);

  const pills = el("div", "free-days");
  DAYS.forEach((day, i) => {
    const minutes = dayMinutes(entry.availability[day]);
    const pill = el("button", "free-day");
    pill.type = "button";
    pill.dataset.focus = `${type}-day-${day}`;
    if (minutes > 0) pill.classList.add("has-time");
    if (entry.selectedDay === day) pill.classList.add("is-selected");
    pill.setAttribute("aria-pressed", String(entry.selectedDay === day));
    pill.setAttribute("aria-label", `${DAY_NAMES[i]}, ${minutes > 0 ? `${freeTimeLabel(minutes)} free` : "no time"}`);
    pill.append(el("span", "day-letter", DAY_LETTERS[i]), el("span", "day-time", freeTimeLabel(minutes)));
    pill.addEventListener("click", () => { entry.selectedDay = day; confirmState.open = null; onChange(); });
    pills.append(pill);
  });
  box.append(pills, dayEditor(type, entry, onChange, confirmState));
  return box;
}

function dayEditor(type, entry, onChange, confirmState) {
  const day = entry.selectedDay;
  const dayName = DAY_NAMES[DAYS.indexOf(day)];
  const blocks = entry.availability[day];
  const errors = blockErrors(blocks);
  const editor = el("div", "day-editor");
  editor.append(el("div", "day-editor-title", dayName.toUpperCase()));

  if (!blocks.length) editor.append(el("p", "day-editor-empty", "No free time added."));
  const list = el("ul", "time-blocks");
  blocks.forEach((block, i) => {
    const item = el("li", "time-block");
    const row = el("div", "time-block-row");
    const commit = (key) => (minutes) => {
      block[key] = minutes;
      entry.availability[day] = sortBlocks(blocks);
      onChange();
    };
    row.append(
      timeField(block.start, `${dayName} block ${i + 1} start`, `${type}-${day}-${i}-start`, commit("start"), Boolean(errors[i])),
      el("span", "time-dash", "–"),
      timeField(block.end, `${dayName} block ${i + 1} end`, `${type}-${day}-${i}-end`, commit("end"), Boolean(errors[i])),
      button("remove-block", "✕", () => { blocks.splice(i, 1); onChange(); }, { aria: `Remove ${dayName} block ${i + 1}` }),
    );
    item.append(row);
    if (errors[i]) item.append(el("p", "block-error", errors[i]));
    list.append(item);
  });
  editor.append(list);

  const next = nextBlock(blocks);
  const actions = el("div", "day-editor-actions");
  actions.append(
    button("text-button", "+ ADD TIME BLOCK", () => { blocks.push(next); onChange(); }, { disabled: !next, focus: `${type}-add` }),
    button("text-button", "COPY TO ALL", () => {
      if (copyNeedsConfirm(entry.availability, day)) { confirmState.open = type; onChange(); }
      else { entry.availability = copyToAll(entry.availability, day); onChange(); }
    }, { focus: `${type}-copy` }),
  );
  editor.append(actions);

  if (confirmState.open === type) {
    const confirm = el("div", "copy-confirm");
    confirm.setAttribute("role", "alert");
    const choices = el("div", "copy-confirm-actions");
    choices.append(
      button("text-button", "CANCEL", () => { confirmState.open = null; onChange(); }, { focus: `${type}-cancel` }),
      button("text-button is-danger", "REPLACE", () => {
        entry.availability = copyToAll(entry.availability, day);
        confirmState.open = null;
        onChange();
      }, { focus: `${type}-replace` }),
    );
    confirm.append(el("p", null, "Replace times on the other 6 days?"), choices);
    editor.append(confirm);
  }
  return editor;
}

function howMany(type, entry, onChange) {
  const box = el("div", "subcard");
  box.append(el("h3", "subcard-title", "HOW MANY TIMES A WEEK?"));
  const state = stepperState(entry);
  const grid = el("div", "steppers");
  for (const [which, label] of [["min", "MINIMUM"], ["max", "MAXIMUM"]]) {
    const value = which === "min" ? entry.minSessions : entry.maxSessions;
    const step = (delta) => () => { Object.assign(entry, stepSessions(entry, which, delta)); onChange(); };
    const group = el("div", "stepper");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", label.toLowerCase());
    const controls = el("div", "stepper-controls");
    const out = el("output", "stepper-value", String(value));
    out.setAttribute("aria-live", "polite");
    controls.append(
      button("stepper-button", "−", step(-1), { disabled: !state[`${which}Down`], aria: `Fewer ${label.toLowerCase()} sessions`, focus: `${type}-${which}-down` }),
      out,
      button("stepper-button", "+", step(1), { disabled: !state[`${which}Up`], aria: `More ${label.toLowerCase()} sessions`, focus: `${type}-${which}-up` }),
    );
    group.append(el("span", "stepper-label", label), controls, el("span", "stepper-unit", sessionWord(value)));
    grid.append(group);
  }
  box.append(grid);
  return box;
}

// --- Plan Details activities section

export function renderActivitiesSection(container, countEl, vm) {
  countEl.textContent = `(${vm.count})`;
  const link = (className) => {
    const a = el("a", className);
    a.href = "#/plans/custom/activities";
    return a;
  };
  if (vm.mode === "empty") {
    const card = el("section", "card activities-select");
    const add = link("add-button");
    const plus = svg("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" });
    plus.append(svg("path", { d: "M8 1v14M1 8h14" }));
    add.append(plus, document.createTextNode("ADD ACTIVITIES"));
    card.append(el("h3", "select-label", "SELECT YOUR ACTIVITIES"), add);
    container.replaceChildren(card);
    return;
  }
  const edit = link("edit-link");
  edit.setAttribute("aria-label", "Edit activities");
  const pencil = svg("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" });
  pencil.append(svg("path", { d: "M2 14l1-4 8-8 3 3-8 8zM10 3l3 3" }));
  edit.append(pencil, document.createTextNode("EDIT"));
  const list = el("ul", "activity-cards");
  for (const card of vm.cards) {
    const item = el("li", "card activity-card");
    const text = el("div", "activity-card-text");
    text.append(el("span", "activity-card-name", card.name), el("span", "activity-card-sessions", card.sessions));
    item.append(activityIcon(card.type, "activity-card-icon"), text);
    list.append(item);
  }
  const wrap = el("div", "activities-populated");
  wrap.append(edit, list);
  container.replaceChildren(wrap);
}
