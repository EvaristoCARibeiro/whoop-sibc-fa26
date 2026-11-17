// Hash routing. GitHub Pages is static and the OAuth redirect stays the site root, so views live in the hash.

const ROUTES = {
  "": "home",
  "#": "home",
  "#/": "home",
  "#/plans": "plans",
  "#/plans/custom": "plan-details",
  "#/plans/custom/activities": "activity-goal",
  "#/plan": "plan-progress",
  "#/daily": "daily",
};

const PARENTS = {
  plans: "#/",
  "plan-details": "#/plans",
  "activity-goal": "#/plans/custom",
  "plan-progress": "#/",
  daily: "#/",
};

export function parseRoute(hash) {
  const path = (hash ?? "").split("?")[0];
  // Only the daily report takes a query (?day=YYYY-MM-DD).
  if (path !== hash && path !== "#/daily") return "home";
  return ROUTES[path] ?? "home";
}

// The ?day= date if it is a real date inside the current week (Monday to Sunday), else today.
// weekDates: the seven YYYY-MM-DD keys of this week. Returns a YYYY-MM-DD key.
export function parseDayParam(hash, todayKey, weekDates) {
  const query = (hash ?? "").split("?")[1] ?? "";
  const day = new URLSearchParams(query).get("day");
  return day && weekDates.includes(day) ? day : todayKey;
}

export function parentHash(route) {
  return PARENTS[route] ?? "#/";
}

// In-memory record of hashes visited inside the app, so a back arrow knows whether
// history.back() stays in the app. A move to the entry just below the top is a pop.
export function updateStack(stack, hash) {
  if (stack.length > 1 && stack[stack.length - 2] === hash) return stack.slice(0, -1);
  if (stack[stack.length - 1] === hash) return stack;
  return [...stack, hash];
}

// "history" when the previous screen was reached inside the app; otherwise the parent hash.
// Plan Progress always goes Home: it is usually entered by saving, and history would reopen the builder.
export function backAction(stack, route) {
  if (route === "plan-progress") return "#/";
  return stack.length > 1 ? "history" : parentHash(route);
}
