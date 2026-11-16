// Hash routing. GitHub Pages is static and the OAuth redirect stays the site root, so views live in the hash.

const ROUTES = {
  "": "home",
  "#": "home",
  "#/": "home",
  "#/plans": "plans",
  "#/plans/custom": "plan-details",
  "#/plans/custom/activities": "activity-goal",
  "#/plan": "plan-progress",
};

const PARENTS = {
  plans: "#/",
  "plan-details": "#/plans",
  "activity-goal": "#/plans/custom",
  "plan-progress": "#/",
};

export function parseRoute(hash) {
  return ROUTES[hash ?? ""] ?? "home";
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
