// The one activity row, used on Home, the Daily Report and Plan Progress. No other module
// builds row markup. Row model: { kind: "sleep" | "nap" | "workout" | "planned", type, state,
// label, badge, start, end, caption?: { text, tone }, ariaLabel? }.
const SVG_NS = "http://www.w3.org/2000/svg";
const PATHS = {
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

function glyph(name) {
  if (name === "seated") {
    const svg = svgEl("svg", { viewBox: "0 0 24 24", class: "is-line", "aria-hidden": "true" });
    svg.append(svgEl("circle", { cx: 12, cy: 5, r: 2.2 }), svgEl("path", { d: "M12 8v6M12 10l-5 3M12 10l5 3M4 19c3-3 13-3 16 0M7 17l5 2 5-2" }));
    return svg;
  }
  const svg = svgEl("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
  svg.append(svgEl("path", { d: PATHS[name] }));
  return svg;
}

// Pure: the classes and icon for a row (exported for tests).
export function rowLook(row) {
  if (row.kind === "planned") {
    const missed = row.state === "missed";
    return { classes: ["entry-row", "is-ghost", ...(missed ? ["is-missed"] : ["is-dashed"])], icon: row.type === "recovery" ? "seated" : "bolt" };
  }
  if (row.kind === "workout") return { classes: ["entry-row", "is-workout"], icon: row.type === "recovery" ? "seated" : "bolt" };
  return { classes: ["entry-row", "is-sleep"], icon: "moon" };
}

export function renderEntryRow(row) {
  const look = rowLook(row);
  const li = el("li", look.classes.join(" "));
  const badge = el("div", "entry-badge");
  badge.append(glyph(look.icon), el("span", null, row.badge));
  const text = el("div", "entry-text");
  text.append(el("span", "entry-label", row.label));
  if (row.caption) text.append(el("span", `entry-caption${row.caption.tone ? ` is-${row.caption.tone}` : ""}`, row.caption.text));
  const times = el("div", "entry-times");
  times.append(el("span", null, row.start));
  if (row.end) times.append(el("span", null, row.end));
  li.append(badge, text, times);
  if (row.end) li.append(el("span", "entry-rail"));
  if (row.ariaLabel) {
    li.setAttribute("aria-label", row.ariaLabel);
    for (const child of li.children) child.setAttribute("aria-hidden", "true");
  }
  return li;
}

export function renderEntryList(container, rows, emptyText) {
  if (!rows.length) {
    container.replaceChildren(el("p", "entry-empty", emptyText));
    return;
  }
  const ul = el("ul", "entry-list entry-list-plain");
  ul.append(...rows.map(renderEntryRow));
  container.replaceChildren(ul);
}

// Home's list element: rows go straight into the existing <ul>.
export function renderEntryItems(list, rows, emptyText) {
  list.replaceChildren(...(rows.length ? rows.map(renderEntryRow) : [el("li", "entry-empty", emptyText)]));
}

export function renderEntryPlaceholders(list) {
  list.replaceChildren(el("li", "entry-placeholder"), el("li", "entry-placeholder"));
}

// Plan Progress: day headings, each followed by that day's rows.
export function renderEntryGroups(container, groups, emptyText) {
  if (!groups.length) {
    container.replaceChildren(el("p", "entry-empty", emptyText));
    return;
  }
  const nodes = [];
  for (const group of groups) {
    nodes.push(el("h3", "entry-day", group.heading));
    const ul = el("ul", "entry-list entry-list-plain");
    ul.append(...group.rows.map(renderEntryRow));
    nodes.push(ul);
  }
  container.replaceChildren(...nodes);
}
