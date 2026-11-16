// View model -> DOM for the My Plan card and the Plan Details metric cards.
// The CSP blocks style attributes, so widths and heights are set through element.style only.
import { EMPTY_PLAN_COPY } from "./constants.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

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

function iconSvg(viewBox, className, ...children) {
  const root = svg("svg", { viewBox, class: className, "aria-hidden": "true" });
  root.append(...children);
  return root;
}

const chevronDown = () => iconSvg("0 0 24 24", "plan-chevron", svg("path", { d: "M5 9l7 7 7-7" }));
const arrowRight = () => iconSvg("0 0 22 12", "plan-cta-arrow", svg("path", { d: "M0 6h20M15 1l5 5-5 5" }));

// A ring of `count` dashes, the first `green` of them green. Decorative.
function dashedRing(cx, cy, r, count, green) {
  const group = svg("g");
  const circumference = 2 * Math.PI * r;
  const segment = circumference / count;
  for (let i = 0; i < count; i++) {
    group.append(svg("circle", {
      cx, cy, r, fill: "none", "stroke-width": 3,
      class: i < green ? "dash-green" : "dash-grey",
      "stroke-dasharray": `${segment * 0.6} ${circumference - segment * 0.6}`,
      "stroke-dashoffset": -i * segment,
      transform: `rotate(-90 ${cx} ${cy})`,
    }));
  }
  return group;
}

function badge(cx, cy, r, greenShare, glyph) {
  const group = svg("g");
  const dashes = Math.max(8, Math.round(r / 2));
  group.append(
    svg("circle", { cx, cy, r: r - 4, class: "illus-disc" }),
    dashedRing(cx, cy, r - 1.5, dashes, Math.round(dashes * greenShare)),
    glyph,
  );
  return group;
}

function illustration() {
  const root = svg("svg", { viewBox: "0 0 100 90", class: "plan-illustration", "aria-hidden": "true" });
  const glyph = (d) => svg("path", { d, class: "illus-glyph" });
  root.append(
    badge(58, 26, 24, 0.9, glyph("M62 16a10 10 0 1 0 6 16 8 8 0 0 1-6-16zM48 15v4M46 17h4M70 34v3M68.5 35.5h3")),
    badge(17, 46, 15, 0.2, glyph("M17 53l-7-7a4 4 0 0 1 7-4 4 4 0 0 1 7 4z")),
    badge(83, 50, 15, 0.7, glyph("M78 45h10v12H78zM79 42h8v3h-8M81 50l2 2M85 50l-2 2")),
    badge(50, 69, 20, 0.6, glyph("M41 58h18M44 56v4M56 56v4M50 63a2 2 0 1 0 0-.1M50 65v7M50 60l-4-2M50 60l4-2M50 72l-3 6M50 72l3 6")),
  );
  return root;
}

function renderEmpty(container) {
  const link = el("a", "plan-empty");
  link.href = "#/plans";
  link.setAttribute("aria-label", "Explore plans");
  const text = el("div", "plan-empty-text");
  const cta = el("span", "plan-cta", EMPTY_PLAN_COPY.cta);
  cta.append(arrowRight());
  text.append(el("span", "plan-empty-title", EMPTY_PLAN_COPY.title), el("span", "plan-empty-body", EMPTY_PLAN_COPY.body), cta);
  link.append(text, illustration());
  container.replaceChildren(link);
}

export function progressBlock(block, label) {
  const root = el("span", "plan-progress");
  const number = el("span", "plan-progress-number");
  const value = el("span", "plan-progress-value", block.display);
  number.append(value);
  if (block.value !== null) number.append(el("span", "plan-progress-unit", "%"));
  number.append(el("span", "plan-progress-label", label));
  const bar = el("span", "plan-bar");
  const fill = el("span", "plan-bar-fill");
  bar.append(fill);
  root.append(number, bar);
  // Width set after a frame so the CSS transition animates from 0.
  requestAnimationFrame(() => {
    fill.style.width = `${block.value ?? 0}%`;
  });
  return root;
}

function goalRing(goal) {
  const size = 44;
  const r = 19;
  const c = 2 * Math.PI * r;
  const root = el("span", "goal-ring");
  const ring = svg("svg", { viewBox: `0 0 ${size} ${size}`, "aria-hidden": "true" });
  const base = { cx: 22, cy: 22, r, fill: "none", "stroke-width": 3, transform: "rotate(-90 22 22)" };
  if (goal.kind === "days-count") {
    const segment = c / 7;
    for (let i = 0; i < 7; i++) {
      ring.append(svg("circle", {
        ...base,
        class: i < goal.filled ? "dash-green" : "dash-grey",
        "stroke-dasharray": `${segment - 3} ${c - segment + 3}`,
        "stroke-dashoffset": -i * segment,
      }));
    }
  } else {
    ring.append(svg("circle", { ...base, class: "dash-grey" }));
    if (goal.kind === "cumulative" && goal.progress > 0) {
      ring.append(svg("circle", { ...base, class: "dash-green", "stroke-linecap": "round", "stroke-dasharray": `${goal.progress * c} ${c}` }));
    }
  }
  root.append(ring, el("span", "goal-ring-value", goal.display));
  return root;
}

function setExpanded(header, body, expanded) {
  header.setAttribute("aria-expanded", String(expanded));
  if (reducedMotion()) {
    body.hidden = !expanded;
    body.style.height = "";
    return;
  }
  if (expanded) {
    body.hidden = false;
    body.style.height = "0px";
    requestAnimationFrame(() => {
      body.style.height = `${body.scrollHeight}px`;
    });
  } else {
    body.style.height = `${body.scrollHeight}px`;
    requestAnimationFrame(() => {
      body.style.height = "0px";
    });
  }
  body.addEventListener("transitionend", function done(event) {
    if (event.target !== body) return;
    body.removeEventListener("transitionend", done);
    if (header.getAttribute("aria-expanded") === "true") body.style.height = "";
    else body.hidden = true;
  });
}

function renderPlan(container, vm) {
  const card = el("section", "card plan-card");
  const header = el("button", "plan-header");
  header.type = "button";
  header.setAttribute("aria-expanded", "false");
  header.setAttribute("aria-controls", "plan-goals");
  const nameRow = el("span", "plan-name-row");
  nameRow.append(el("span", "plan-name", vm.name.toUpperCase()), chevronDown());
  header.append(
    nameRow,
    el("span", "plan-subtitle", vm.daysLeft),
    progressBlock(vm.weekly, "OF WEEKLY GOALS"),
    progressBlock(vm.daily, "OF DAILY GOALS"),
  );

  const body = el("div", "plan-body");
  body.id = "plan-goals";
  body.hidden = true;
  if (vm.goals.length) {
    const list = el("ul", "goal-list");
    for (const goal of vm.goals) {
      const row = el("li", "goal-row");
      row.append(el("span", "goal-label", goal.label), goalRing(goal));
      list.append(row);
    }
    body.append(list);
  } else {
    body.append(el("p", "goal-empty", "No goals yet"));
  }
  const view = el("a", "plan-view-button", "VIEW MY PLAN");
  view.href = "#/plan";
  body.append(view);

  header.addEventListener("click", () => setExpanded(header, body, header.getAttribute("aria-expanded") !== "true"));
  card.append(header, body);
  container.replaceChildren(card);
}

export function renderPlanCard(container, badgeEl, vm) {
  badgeEl.hidden = vm.mode !== "plan";
  if (vm.mode === "plan") renderPlan(container, vm);
  else renderEmpty(container);
}

const METRIC_ICONS = {
  strain: () => iconSvg("0 0 24 24", "metric-icon", svg("path", { d: "M13 2 4 14h7l-1 8 9-12h-7z" })),
  recovery: () => seatedFigure("metric-icon metric-icon-line"),
};

export function seatedFigure(className) {
  return iconSvg("0 0 24 24", className,
    svg("circle", { cx: 12, cy: 5, r: 2.2 }),
    svg("path", { d: "M12 8v6M12 10l-5 3M12 10l5 3M4 19c3-3 13-3 16 0M7 17l5 2 5-2" }));
}

function chevrons() {
  const root = svg("svg", { viewBox: "0 0 40 16", class: "metric-arrows", "aria-hidden": "true" });
  ["arrow-dim", "arrow-mid", "arrow-light"].forEach((cls, i) => root.append(svg("path", { d: `M${4 + i * 12} 2l6 6-6 6`, class: cls })));
  return root;
}

function metricValue(value, label) {
  const root = el("div", "metric-value");
  root.append(el("span", "metric-number", value), el("span", "metric-label", label));
  return root;
}

export function renderMetrics(container, countEl, vm) {
  countEl.textContent = `(${vm.count})`;
  container.replaceChildren(...vm.cards.map((card) => {
    const root = el("article", "card metric-card");
    const name = el("h3", "metric-name");
    name.append(METRIC_ICONS[card.type](), el("span", null, card.name));
    const values = el("div", "metric-values");
    values.append(metricValue(card.average, "4-WEEK AVG."), chevrons(), metricValue(card.target, "THIS WEEK'S TARGET"));
    root.append(name, values);
    return root;
  }));
}
