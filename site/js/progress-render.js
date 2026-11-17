// DOM for the Plan Progress page (#/plan). Widths only via element.style (CSP).
import { progressBlock } from "./plan-render.js";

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
    for (const line of card.pace.lines) block.append(el("p", "pace-line", line));
    block.append(el("p", "pace-sentence", card.pace.sentence));
    root.append(block);
  }
  return root;
}

function suggestion(item) {
  const li = el("li", `card suggestion is-${item.style}`);
  li.setAttribute("aria-label", item.label);
  const text = el("div", "suggestion-text");
  text.append(el("span", "suggestion-title", item.title), el("span", "suggestion-sub", item.subtitle));
  li.append(el("span", "suggestion-day", item.day), text, el("span", "suggestion-status", item.status));
  for (const child of li.children) child.setAttribute("aria-hidden", "true");
  return li;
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

export function renderActivityList(container, activities, emptyText) {
  if (activities.length) {
    const ul = el("ul", "suggestion-list");
    ul.append(...activities.map(suggestion));
    container.replaceChildren(ul);
  } else {
    container.replaceChildren(el("p", "suggestion-empty", emptyText));
  }
}

export function renderDaily(vm, onSelect) {
  document.getElementById("daily-date").textContent = vm.dateLine;
  renderStrip(document.getElementById("daily-strip"), vm.strip, { onSelect });
  document.getElementById("daily-percent").replaceChildren(progressBlock(vm.percent, "OF DAILY GOALS"));
  const verdict = document.getElementById("daily-verdict");
  verdict.hidden = !vm.verdict;
  verdict.textContent = vm.verdict ?? "";
  document.getElementById("daily-counts").textContent = vm.counts;
  renderActivityList(document.getElementById("daily-activities"), vm.activities, "Nothing planned or logged for this day.");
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
  renderActivityList(document.getElementById("suggestions"), vm.activities, "No activities planned yet this week.");
}
