// DOM for the Plan Progress page (#/plan). Widths only via element.style (CSP).
import { progressBlock } from "./plan-render.js";
import { renderEntryList, renderEntryGroups } from "./entry-row.js";
import { createRing } from "./render.js";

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

function ring(card) {
  const r = 19;
  const c = 2 * Math.PI * r;
  const root = el("span", "goal-ring");
  root.setAttribute("role", "img");
  root.setAttribute("aria-label", card.ringLabel);
  const graphic = svg("svg", { viewBox: "0 0 44 44", "aria-hidden": "true" });
  const base = { cx: 22, cy: 22, r, fill: "none", "stroke-width": 3, transform: "rotate(-90 22 22)" };
  graphic.append(svg("circle", { ...base, class: "dash-grey" }));
  if (card.progress > 0) graphic.append(svg("circle", { ...base, class: "dash-green", "stroke-linecap": "round", "stroke-dasharray": `${card.progress * c} ${c}` }));
  root.append(graphic, el("span", "goal-ring-value", card.ring));
  return root;
}

function timeCard(card) {
  const root = el("article", "card time-card");
  const head = el("div", "time-card-head");
  head.append(el("h3", "time-card-name", card.name), ring(card));
  const values = el("div", "time-card-values");
  values.append(el("span", "time-so-far", card.soFar), el("span", "time-target", card.target));
  const bar = el("div", "time-bar");
  const fill = el("div", "time-bar-fill");
  bar.append(fill);
  requestAnimationFrame(() => { fill.style.width = `${card.progress * 100}%`; });
  root.append(head, values, bar);
  if (card.message) root.append(el("p", "time-card-message", card.message));
  if (card.pace) {
    const block = el("div", "pace");
    block.append(el("span", `pace-pill is-${card.pace.tone}`, card.pace.status));
    block.append(el("p", "pace-sentence", card.pace.sentence));
    root.append(block);
  }
  return root;
}

const FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function dayRing(outcome) {
  const ring = el("span", `day-ring is-${outcome}`);
  if (outcome === "done") {
    const check = svg("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" });
    check.append(svg("path", { d: "M3.5 8.5l3 3 6-7" }));
    ring.append(check);
  }
  return ring;
}

// Week strip. With onSelect: the Daily Report's day picker; otherwise links to each day's report.
export function renderStrip(container, strip, { onSelect } = {}) {
  container.replaceChildren(...strip.map((d) => {
    let node;
    if (onSelect) {
      node = el("button", "strip-day");
      node.type = "button";
      node.setAttribute("aria-pressed", String(Boolean(d.selected)));
      node.setAttribute("aria-label", `${FULL[d.day]}, ${d.word}`);
      node.addEventListener("click", () => onSelect(d.key));
    } else {
      node = el("a", "strip-day");
      node.href = d.href;
      node.setAttribute("aria-label", `${FULL[d.day]}, ${d.word}. Open daily report.`);
    }
    if (d.isToday) node.classList.add("is-today");
    if (d.selected) node.classList.add("is-selected");
    const abbr = el("span", "strip-abbr", d.abbr);
    abbr.setAttribute("aria-hidden", "true");
    const ring = dayRing(d.outcome);
    ring.setAttribute("aria-hidden", "true");
    node.append(abbr, ring);
    return node;
  }));
}

let predictedRing = null;

// Home's strain ring, smaller, labelled PREDICTED STRAIN, not a link.
function renderPredicted(predicted) {
  const box = document.getElementById("daily-predicted");
  box.hidden = !predicted.show;
  if (!predicted.show) return;
  if (!predictedRing) {
    predictedRing = createRing("strain", "PREDICTED STRAIN", { arrow: false, className: "ring-predicted" });
    predictedRing.root.setAttribute("role", "img");
    box.replaceChildren(predictedRing.root);
  }
  predictedRing.root.setAttribute("aria-label", predicted.ariaLabel);
  predictedRing.set({ value: predicted.value, display: predicted.display }, 21);
}

export function renderDaily(vm, onSelect) {
  renderPredicted(vm.predicted);
  document.getElementById("daily-date").textContent = vm.dateLine;
  renderStrip(document.getElementById("daily-strip"), vm.strip, { onSelect });
  document.getElementById("daily-percent").replaceChildren(progressBlock(vm.percent, "OF DAILY GOALS"));
  const verdict = document.getElementById("daily-verdict");
  verdict.hidden = !vm.verdict;
  verdict.textContent = vm.verdict ?? "";
  document.getElementById("daily-counts").textContent = vm.counts;
  renderEntryList(document.getElementById("daily-activities"), vm.activities, "Nothing planned or logged for this day.");
}

export function renderProgress(vm) {
  document.getElementById("week-range").textContent = vm.range;
  renderStrip(document.getElementById("week-strip"), vm.strip);
  document.getElementById("summary-tiles").replaceChildren(...vm.tiles.map((t) => {
    const tile = el("div", "card summary-tile");
    tile.append(el("span", "tile-label", t.label), el("span", "tile-value", t.value), el("span", "tile-line", t.line));
    return tile;
  }));
  document.getElementById("progress-bars").replaceChildren(
    progressBlock(vm.weekly, "OF WEEKLY GOALS"),
    progressBlock(vm.daily, "OF DAILY GOALS"),
  );
  document.getElementById("time-cards").replaceChildren(...vm.cards.map(timeCard));
  renderEntryGroups(document.getElementById("suggestions"), vm.groups, "No activities planned yet this week.");
}
