import { renderEntryItems, renderEntryPlaceholders } from "./entry-row.js";
const SVG_NS = "http://www.w3.org/2000/svg";
const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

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

// options.arrow: false drops the "›" (a ring that is not a link). options.className sizes it.
export function createRing(kind, label, { arrow = true, className = "" } = {}) {
  const root = el("div", className ? `ring ${className}` : "ring");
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
  root.append(dial, el("div", "ring-label", arrow ? `${label} ›` : label));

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

// Today's Activities uses the shared row (entry-row.js).
export function renderActivities(list, activities) {
  renderEntryItems(list, activities, "No activities yet today.");
}

export function renderLoadingRows(list) {
  renderEntryPlaceholders(list);
}
