const SVG_NS = "http://www.w3.org/2000/svg";
const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const ICONS = {
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgEl(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function icon(name) {
  const svg = svgEl("svg", { viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true" });
  svg.append(svgEl("path", { d: ICONS[name] }));
  return svg;
}

export function createRing(kind, label) {
  const root = el("div", "ring");
  const dial = el("div", "ring-dial");
  const svg = svgEl("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
  const circle = { cx: 50, cy: 50, r: RADIUS, fill: "none" };
  const track = svgEl("circle", { ...circle, class: "ring-track" });
  const fill = svgEl("circle", {
    ...circle,
    class: `ring-fill ring-${kind}`,
    transform: "rotate(-90 50 50)",
    "stroke-dasharray": `0 ${CIRCUMFERENCE}`,
  });
  svg.append(track, fill);
  const value = el("div", "ring-value", "—");
  dial.append(svg, value);
  root.append(dial, el("div", "ring-label", `${label} ›`));

  return {
    root,
    set({ value: amount, display, band }, max) {
      value.textContent = display;
      fill.setAttribute("class", `ring-fill ring-${kind}${band ? ` band-${band}` : ""}`);
      const fraction = amount === null ? 0 : Math.min(Math.max(amount / max, 0), 1);
      // The next frame lets the CSS transition run from the current value.
      requestAnimationFrame(() => {
        const length = fraction * CIRCUMFERENCE;
        fill.setAttribute("stroke-dasharray", `${length} ${CIRCUMFERENCE - length}`);
        fill.classList.toggle("is-empty", fraction === 0);
      });
    },
  };
}

// The person-figure used for recovery (same drawing as the plan pages).
function seated() {
  const svg = svgEl("svg", { viewBox: "0 0 24 24", class: "icon icon-line", "aria-hidden": "true" });
  svg.append(svgEl("circle", { cx: 12, cy: 5, r: 2.2 }), svgEl("path", { d: "M12 8v6M12 10l-5 3M12 10l5 3M4 19c3-3 13-3 16 0M7 17l5 2 5-2" }));
  return svg;
}

// Start above end, then a vertical bar with a dot at each end in the badge's color.
function times(start, end) {
  const box = el("div", "times");
  const text = el("div", "time-text");
  text.append(el("span", null, start));
  if (end) text.append(el("span", null, end));
  box.append(text);
  if (end) box.append(el("span", "rail"));
  return box;
}

// A suggested session from the plan that has not happened yet (or was missed). Not tappable.
function plannedRow(activity) {
  const missed = activity.state === "missed";
  const row = el("li", `activity is-ghost${missed ? " is-missed" : ""}`);
  row.setAttribute("aria-label", activity.ariaLabel);
  const badge = el("div", "badge badge-ghost");
  badge.append(activity.type === "recovery" ? seated() : icon("bolt"), el("span", null, activity.badge));
  row.append(badge, el("div", "activity-label", activity.label), times(activity.start, activity.end));
  for (const child of row.children) child.setAttribute("aria-hidden", "true");
  return row;
}

function activityRow(activity) {
  if (activity.kind === "planned") return plannedRow(activity);
  const workout = activity.kind === "workout";
  const row = el("li", `activity ${workout ? "is-workout" : "is-sleep"}`);
  const badge = el("div", `badge badge-${workout ? "workout" : "sleep"}`);
  const glyph = workout ? (activity.type === "recovery" ? seated() : icon("bolt")) : icon("moon");
  badge.append(glyph, el("span", null, activity.badge));
  row.append(badge, el("div", "activity-label", activity.label), times(activity.start, activity.end));
  return row;
}

export function renderActivities(list, activities) {
  list.replaceChildren(
    ...(activities.length ? activities.map(activityRow) : [el("li", "empty", "No activities yet today.")]),
  );
}

export function renderLoadingRows(list) {
  list.replaceChildren(el("li", "placeholder"), el("li", "placeholder"));
}
