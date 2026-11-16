import { CONFIG } from "../config.js";
import { createAuth, SignedOutError } from "./auth.js";
import { createApi } from "./api.js";
import { buildViewModel } from "./today.js";
import { createRing, renderActivities, renderLoadingRows } from "./render.js";
import { PLAN_NAME } from "./constants.js";
import { parseRoute, updateStack, backAction } from "./route.js";
import { readPlan } from "./plan-store.js";
import { buildPlanCardViewModel } from "./plan-card.js";
import { buildMetricsViewModel } from "./metrics.js";
import { renderPlanCard, renderMetrics } from "./plan-render.js";
import { fourWeekWindow } from "./time.js";

const STALE_AFTER_MS = 5 * 60 * 1000;
const $ = (id) => document.getElementById(id);

const auth = createAuth({ config: CONFIG, storage: localStorage });
const api = createApi({ auth, workerUrl: CONFIG.workerUrl });

const rings = {
  sleep: createRing("sleep", "Sleep"),
  recovery: createRing("recovery", "Recovery"),
  strain: createRing("strain", "Strain"),
};
$("rings").append(rings.sleep.root, rings.recovery.root, rings.strain.root);
for (const node of document.querySelectorAll("[data-app-name]")) node.textContent = CONFIG.appName;
for (const node of document.querySelectorAll("[data-plan-name]")) node.textContent = PLAN_NAME;

const VIEWS = { home: "dashboard", plans: "view-plans", "plan-details": "view-plan-details" };
// Preview of plan mode with sample data; nothing is saved.
const SAMPLE_MODE = new URLSearchParams(location.search).get("plan") === "sample";

let loading = false;
let hasRendered = false;
let hiddenAt = null;
let signedIn = false;
let userId = null;
let currentRoute = null;
let homeScroll = 0;
let navStack = [normalizeHash(location.hash)];

function normalizeHash(hash) {
  return hash && hash !== "#" ? hash : "#/";
}

function showSignIn(message = "") {
  signedIn = false;
  hasRendered = false;
  currentRoute = null;
  for (const id of Object.values(VIEWS)) $(id).hidden = true;
  $("signin").hidden = false;
  $("signin-error").textContent = message;
}

function hasSavedPlan() {
  return Boolean(readPlan(localStorage, userId));
}

function renderHomePlan() {
  const vm = buildPlanCardViewModel({ sample: SAMPLE_MODE, savedPlan: readPlan(localStorage, userId), now: new Date() });
  renderPlanCard($("plan-card"), $("plan-badge"), vm);
}

let metricsRequest = 0;
async function loadMetrics() {
  const request = ++metricsRequest;
  const now = new Date();
  renderMetrics($("metrics"), $("metrics-count"), buildMetricsViewModel(null, now));
  const { start, end } = fourWeekWindow(now);
  let workouts = null;
  try {
    workouts = await api.workoutsBetween(start, end);
  } catch (error) {
    if (error instanceof SignedOutError) return showSignIn();
  }
  if (request === metricsRequest && currentRoute === "plan-details") {
    renderMetrics($("metrics"), $("metrics-count"), buildMetricsViewModel(workouts, now));
  }
}

function replaceTo(hash) {
  navStack = [hash];
  location.replace(hash);
}

function showRoute() {
  if (!signedIn) return;
  const route = parseRoute(location.hash);
  // The Plan Progress page arrives in a later step; with no saved plan it always goes Home.
  if (route === "plan-progress") {
    if (!hasSavedPlan()) return replaceTo("#/");
  }
  if (route === currentRoute) return;
  if (currentRoute === "home") homeScroll = scrollY;
  currentRoute = route;

  const viewId = VIEWS[route] ?? VIEWS.home;
  $("signin").hidden = true;
  for (const id of Object.values(VIEWS)) $(id).hidden = id !== viewId;

  if (route === "home") {
    renderHomePlan();
    scrollTo(0, homeScroll);
    return;
  }
  scrollTo(0, 0);
  $(viewId).querySelector("h1").focus({ preventScroll: true });
  if (route === "plan-details") loadMetrics();
}

function render(vm) {
  $("initials").textContent = vm.initials;
  rings.sleep.set(vm.sleep, 100);
  rings.recovery.set(vm.recovery, 100);
  rings.strain.set(vm.strain, 21);
  renderActivities($("activities"), vm.activities);
}

async function load() {
  if (loading) return;
  loading = true;
  signedIn = true;
  showRoute();
  if (!hasRendered) {
    $("dashboard").classList.add("is-loading");
    renderLoadingRows($("activities"));
  }
  try {
    const data = await api.loadToday();
    userId = data.profile?.user_id ?? null;
    render(buildViewModel(data));
    if (currentRoute === "home") renderHomePlan();
    hasRendered = true;
    $("notice").hidden = true;
  } catch (error) {
    if (error instanceof SignedOutError) return showSignIn();
    if (!hasRendered) $("activities").replaceChildren();
    $("notice").hidden = false;
  } finally {
    $("dashboard").classList.remove("is-loading");
    loading = false;
  }
}

async function boot() {
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  const state = params.get("state");
  const oauthError = params.get("error");
  if (code || oauthError) history.replaceState(null, "", location.pathname);

  if (oauthError) return showSignIn("Sign-in was cancelled or failed. Please try again.");
  if (code) {
    let ok = false;
    try {
      ok = await auth.completeSignIn(code, state);
    } catch {
      // Network failure: same message as a rejected exchange.
    }
    if (!ok) return showSignIn("Couldn't finish signing in. Please try again.");
  }
  if (!auth.getTokens()) return showSignIn();
  load();
}

$("signin-button").addEventListener("click", () => location.assign(auth.signInUrl()));

for (const button of document.querySelectorAll("[data-back]")) {
  button.addEventListener("click", () => {
    const action = backAction(navStack, currentRoute);
    if (action === "history") history.back();
    else replaceTo(action);
  });
}

addEventListener("hashchange", () => {
  navStack = updateStack(navStack, normalizeHash(location.hash));
  showRoute();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
  } else if (hiddenAt !== null && Date.now() - hiddenAt > STALE_AFTER_MS && auth.getTokens()) {
    load();
  }
});

boot();
