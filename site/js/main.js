import { CONFIG } from "../config.js";
import { createAuth, SignedOutError } from "./auth.js";
import { createApi } from "./api.js";
import { buildViewModel, activityEntries } from "./today.js";
import { plannedEntries, mergePlannedRows, mergeWorkouts } from "./planned-rows.js";
import { createRing, renderActivities, renderLoadingRows } from "./render.js";
import { PLAN_NAME, METRICS } from "./constants.js";
import { parseRoute, parseDayParam, updateStack, backAction } from "./route.js";
import { readPlan, writePlan, removePlan } from "./plan-store.js";
import { draftActivities, detailsActions, createWorkingCopy, canSaveWorkingCopy, activitiesFromWorkingCopy, buildActivitiesViewModel, buildSavedPlan } from "./activity-goal.js";
import { renderActivityGoal, renderActivitiesSection } from "./activity-render.js";
import { buildPlanCardViewModel } from "./plan-card.js";
import { buildMetricsViewModel } from "./metrics.js";
import { renderPlanCard, renderMetrics } from "./plan-render.js";
import { fourWeekWindow, weekStart, dateKey, startOfDay, weekdayIndex } from "./time.js";
import { readSchedule, writeSchedule, ensureSchedule } from "./schedule.js";
import { buildProgressViewModel, buildDayViewModel } from "./progress.js";
import { weekDates } from "./week-view.js";
import { deriveStatuses, dailyPercent, lastSyncAt } from "./status.js";
import { renderProgress, renderDaily } from "./progress-render.js";
import { sumSeconds } from "./metrics.js";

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

const VIEWS = { home: "dashboard", plans: "view-plans", "plan-details": "view-plan-details", "activity-goal": "view-activity-goal", "plan-progress": "view-plan-progress", daily: "view-daily" };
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
// The plan being built. In memory only until START PLAN; a reload starts over.
const draft = { metrics: METRICS, activities: [] };
// The Activity Goal page edits a copy; back discards it, SAVE ACTIVITIES writes it to the draft.
let work = null;
const confirmState = { open: null };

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

// This week's workouts, through the shared loader and its 5-minute cache. null on failure.
async function loadWeekWorkouts(now) {
  try {
    return await api.workoutsBetween(weekStart(now));
  } catch (error) {
    if (error instanceof SignedOutError) showSignIn();
    return null;
  }
}

let homeRequest = 0;
async function renderHomePlan() {
  const request = ++homeRequest;
  const now = new Date();
  const savedPlan = readPlan(localStorage, userId);
  const draw = (weekMinutes, daily = null) =>
    renderPlanCard($("plan-card"), $("plan-badge"), buildPlanCardViewModel({ sample: SAMPLE_MODE, savedPlan, now, weekMinutes, daily }));
  draw(null);
  if (SAMPLE_MODE || !savedPlan) return;
  const workouts = await loadWeekWorkouts(now);
  // Redraw only if Home is still showing and the card is collapsed, so a tap is never undone.
  const expanded = $("plan-card").querySelector('[aria-expanded="true"]');
  if (!workouts || request !== homeRequest || currentRoute !== "home" || expanded) return;
  const ws = weekStart(now);
  const schedule = readSchedule(localStorage, userId);
  const types = savedPlan.activities.map((a) => a.type);
  const daily = schedule?.weekStart === dateKey(ws)
    ? dailyPercent(deriveStatuses(schedule.items, workouts, now, null, { types, ws }), now, ws)
    : null;
  // Whole minutes, rounded down, so Home matches the Plan Progress ring.
  draw({ strain: Math.floor(sumSeconds(workouts, "strain", ws) / 60), recovery: Math.floor(sumSeconds(workouts, "recovery", ws) / 60) }, daily);
}

let progressRequest = 0;
async function showProgress() {
  const request = ++progressRequest;
  const now = new Date();
  const plan = readPlan(localStorage, userId);
  const { schedule, changed } = ensureSchedule(readSchedule(localStorage, userId), plan, now);
  if (changed) writeSchedule(localStorage, userId, schedule);
  $("suggestions-error").hidden = true;
  $("summary-error").hidden = true;
  renderProgress(buildProgressViewModel({ plan, schedule, workouts: null, now }));
  // The sync marker is optional: if it fails, nothing turns MISSED (due items wait as AWAITING SYNC).
  const [workouts, cycle] = await Promise.all([loadWeekWorkouts(now), api.latestCycle().catch(() => null)]);
  if (request !== progressRequest || currentRoute !== "plan-progress") return;
  $("suggestions-error").hidden = workouts !== null;
  $("summary-error").hidden = workouts !== null;
  if (workouts) renderProgress(buildProgressViewModel({ plan, schedule, workouts, now, syncAt: lastSyncAt(cycle, workouts) }));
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

// The draft mirrors the saved plan whenever one is running (on boot, after save, after end).
function resetDraft() {
  draft.activities = draftActivities(readPlan(localStorage, userId));
}

function renderDetailsActivities() {
  const vm = buildActivitiesViewModel(draft.activities);
  renderActivitiesSection($("details-activities"), $("activities-count"), vm);
  const actions = detailsActions(draft.activities, readPlan(localStorage, userId));
  $("current-plan-label").hidden = !actions.running;
  $("start-plan").hidden = actions.running;
  $("running-actions").hidden = !actions.running;
  $("start-plan").disabled = !actions.canStart;
  $("save-plan").disabled = !actions.canSave;
  $("start-error").textContent = "";
}

function renderWork() {
  renderActivityGoal($("activity-rows"), work, { onChange: renderWork, confirmState });
  $("save-activities").disabled = !canSaveWorkingCopy(work);
}

function goBack() {
  // Leaving Plan Details drops unsaved edits (Activity Goal -> Plan Details keeps them).
  if (currentRoute === "plan-details") resetDraft();
  const action = backAction(navStack, currentRoute);
  if (action === "history") history.back();
  else replaceTo(action);
}

function replaceTo(hash) {
  navStack = [hash];
  location.replace(hash);
}

// The Daily Report. Day changes replace the hash (no history pile-up) and never refetch:
// the week's workouts come from the shared 5-minute cache.
let dailyRequest = 0;
async function showDaily() {
  const request = ++dailyRequest;
  const now = new Date();
  const plan = readPlan(localStorage, userId);
  $("daily-noplan").hidden = Boolean(plan);
  $("daily-content").hidden = !plan;
  if (!plan) {
    $("daily-date").textContent = "";
    return;
  }
  const dayKey = parseDayParam(location.hash, dateKey(now), weekDates(weekStart(now)));
  const { schedule, changed } = ensureSchedule(readSchedule(localStorage, userId), plan, now);
  if (changed) writeSchedule(localStorage, userId, schedule);
  const select = (key) => {
    const hash = `#/daily?day=${key}`;
    navStack[navStack.length - 1] = hash;
    location.replace(hash);
  };
  $("daily-error").hidden = true;
  renderDaily(buildDayViewModel({ plan, schedule, workouts: null, now, dayKey }), select);
  const [workouts, cycle] = await Promise.all([loadWeekWorkouts(now), api.latestCycle().catch(() => null)]);
  if (request !== dailyRequest || currentRoute !== "daily") return;
  $("daily-error").hidden = workouts !== null;
  if (workouts) renderDaily(buildDayViewModel({ plan, schedule, workouts, now, syncAt: lastSyncAt(cycle, workouts), dayKey }), select);
}

function showRoute() {
  if (!signedIn) return;
  const route = parseRoute(location.hash);
  if (route === "plan-progress") {
    // The saved plan is keyed by user id, which arrives with the profile; decide once it is known.
    if (userId === null) return;
    if (!hasSavedPlan()) return replaceTo("#/");
  }
  if (route === currentRoute) {
    // Picking another day on the Daily Report changes only the query.
    if (route === "daily") showDaily();
    return;
  }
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
  if (route === "plan-details") {
    renderDetailsActivities();
    loadMetrics();
  }
  if (route === "plan-progress") showProgress();
  if (route === "daily" && userId !== null) showDaily();
  if (route === "activity-goal") {
    work = createWorkingCopy(draft.activities);
    confirmState.open = null;
    renderWork();
  }
}

// Today's real rows plus ghost rows for today's suggested sessions (plan mode only).
// todayWorkouts: workouts since local midnight, or null while loading or after a failure.
function homeRows(data, vm, todayWorkouts) {
  const plan = readPlan(localStorage, userId);
  if (!plan || SAMPLE_MODE) return activityEntries(data, undefined, new Date()).map((e) => e.row);
  const now = new Date();
  const { schedule, changed } = ensureSchedule(readSchedule(localStorage, userId), plan, now);
  if (changed) writeSchedule(localStorage, userId, schedule);
  const workouts = todayWorkouts ? mergeWorkouts(todayWorkouts, data.workouts) : null;
  const ghosts = plannedEntries({
    items: schedule.items,
    workouts,
    now,
    syncAt: workouts ? lastSyncAt(data.cycle, workouts) : null,
    types: plan.activities.map((a) => a.type),
    ws: weekStart(now),
  });
  return mergePlannedRows(activityEntries(data, undefined, new Date()), ghosts);
}

function markJournalToday() {
  const today = weekdayIndex(new Date());
  [...$("journal-week").children].forEach((li, i) => li.classList.toggle("is-today", i === today));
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
  markJournalToday();
  // Since-midnight workouts, only for matching ghost rows; started alongside the other calls.
  const todayWorkouts = api.workoutsBetween(startOfDay(new Date())).catch(() => null);
  try {
    const data = await api.loadToday();
    const firstId = userId === null;
    userId = data.profile?.user_id ?? null;
    if (firstId) {
      resetDraft();
      // A page opened directly was drawn before the saved plan could be read; redraw it.
      if (currentRoute === "plan-details") renderDetailsActivities();
      if (currentRoute === "daily") showDaily();
      if (currentRoute === "activity-goal") {
        work = createWorkingCopy(draft.activities);
        renderWork();
      }
    }
    if (currentRoute !== parseRoute(location.hash)) showRoute();
    const vm = buildViewModel(data);
    render({ ...vm, activities: homeRows(data, vm, null) });
    todayWorkouts.then((workouts) => {
      if (workouts) renderActivities($("activities"), homeRows(data, vm, workouts));
    });
    if (currentRoute === "home") renderHomePlan();
    hasRendered = true;
    $("notice").hidden = true;
  } catch (error) {
    if (error instanceof SignedOutError) return showSignIn();
    if (currentRoute === null) replaceTo("#/");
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
  button.addEventListener("click", goBack);
}

$("save-activities").addEventListener("click", () => {
  if (!work || !canSaveWorkingCopy(work)) return;
  draft.activities = activitiesFromWorkingCopy(work);
  goBack();
});

// START PLAN and SAVE PLAN: write the plan, keep this week's past suggestions, replace later ones.
function savePlan() {
  if (!writePlan(localStorage, userId, buildSavedPlan(draft.activities, new Date()))) {
    $("start-error").textContent = "Couldn't save your plan on this device. Try again.";
    return;
  }
  const plan = readPlan(localStorage, userId);
  const now = new Date();
  writeSchedule(localStorage, userId, ensureSchedule(readSchedule(localStorage, userId), plan, now, { restart: true }).schedule);
  resetDraft();
  replaceTo("#/plan");
}
$("start-plan").addEventListener("click", savePlan);
$("save-plan").addEventListener("click", savePlan);

// END PLAN, behind a confirm dialog.
let dialogReturn = null;
function closeEndDialog() {
  $("end-dialog").hidden = true;
  dialogReturn?.focus();
}
$("end-plan").addEventListener("click", () => {
  dialogReturn = document.activeElement;
  $("end-dialog").hidden = false;
  $("end-cancel").focus();
});
$("end-cancel").addEventListener("click", closeEndDialog);
$("end-dialog").addEventListener("click", (event) => {
  if (event.target === $("end-dialog")) closeEndDialog();
});
$("end-dialog").addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeEndDialog();
  if (event.key === "Tab") {
    // Keep focus inside the two buttons.
    const first = $("end-confirm");
    const last = $("end-cancel");
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
$("end-confirm").addEventListener("click", () => {
  $("end-dialog").hidden = true;
  if (!removePlan(localStorage, userId)) {
    $("start-error").textContent = "Couldn't end your plan on this device. Try again.";
    return;
  }
  resetDraft();
  api.clearCache();
  replaceTo("#/");
});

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
