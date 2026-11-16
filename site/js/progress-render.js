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

export function renderProgress(vm) {
  document.getElementById("progress-bars").replaceChildren(
    progressBlock(vm.weekly, "OF WEEKLY GOALS"),
    progressBlock(vm.daily, "OF DAILY GOALS"),
  );
  document.getElementById("time-cards").replaceChildren(...vm.cards.map(timeCard));
  const list = document.getElementById("suggestions");
  if (vm.activities.length) {
    const ul = el("ul", "suggestion-list");
    ul.append(...vm.activities.map(suggestion));
    list.replaceChildren(ul);
  } else {
    list.replaceChildren(el("p", "suggestion-empty", "No activities planned yet this week."));
  }
}
