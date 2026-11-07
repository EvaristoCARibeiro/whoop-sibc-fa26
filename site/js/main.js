import { CONFIG } from "../config.js";
import { createAuth, SignedOutError } from "./auth.js";
import { createApi } from "./api.js";
import { buildViewModel } from "./today.js";
import { createRing, renderActivities, renderLoadingRows } from "./render.js";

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

let loading = false;
let hasRendered = false;
let hiddenAt = null;

function showSignIn(message = "") {
  hasRendered = false;
  $("dashboard").hidden = true;
  $("signin").hidden = false;
  $("signin-error").textContent = message;
}

function showDashboard() {
  $("signin").hidden = true;
  $("dashboard").hidden = false;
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
  showDashboard();
  if (!hasRendered) {
    $("dashboard").classList.add("is-loading");
    renderLoadingRows($("activities"));
  }
  try {
    render(buildViewModel(await api.loadToday()));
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

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
  } else if (hiddenAt !== null && Date.now() - hiddenAt > STALE_AFTER_MS && auth.getTokens()) {
    load();
  }
});

boot();
