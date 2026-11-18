const WORKOUT_PAGE_LIMIT = 10;
const CYCLE_PAGE_LIMIT = 4;
const WORKOUT_CACHE_MS = 5 * 60 * 1000;

export function createApi({ auth, workerUrl, fetchFn = (...a) => fetch(...a), now = Date.now }) {
  // key -> { at, promise }. A pending or fresh entry is reused; a failed one is dropped.
  const workoutCache = new Map();
  async function get(path) {
    const send = (token) =>
      fetchFn(`${workerUrl}/api/${path}`, { headers: { Authorization: `Bearer ${token}` } });
    const token = await auth.accessToken();
    const res = await send(token);
    return res.status === 401 ? send(await auth.replaceRejected(token)) : res;
  }

  async function getJson(path) {
    const res = await get(path);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  }

  // 404 means "not available yet" for a cycle's recovery or sleep.
  async function getOptional(path) {
    const res = await get(path);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  }

  async function fetchPages(path, start, end, pageLimit) {
    const records = [];
    let nextToken = null;
    for (let page = 0; page < pageLimit; page++) {
      const params = new URLSearchParams({ start: start.toISOString(), limit: "25" });
      if (end) params.set("end", end.toISOString());
      if (nextToken) params.set("nextToken", nextToken);
      const body = await getJson(`${path}?${params}`);
      records.push(...(body.records ?? []));
      nextToken = body.next_token;
      if (!nextToken) return records;
    }
    throw new Error(`${path} history exceeded the page limit`);
  }

  const fetchWorkoutPages = (start, end) => fetchPages("v2/activity/workout", start, end, WORKOUT_PAGE_LIMIT);

  let cycleCache = null;
  const cycleHistoryCache = new Map();

  return {
    // END PLAN: forget cached workouts so nothing from the old plan's week lingers.
    clearCache() {
      workoutCache.clear();
      cycleCache = null;
      cycleHistoryCache.clear();
    },

    // The most recent cycle record, used only as a sync marker (its updated_at). Cached for 5 minutes.
    latestCycle() {
      if (cycleCache && now() - cycleCache.at < WORKOUT_CACHE_MS) return cycleCache.promise;
      const promise = getJson("v2/cycle?limit=1").then((body) => body.records?.[0] ?? null);
      cycleCache = { at: now(), promise };
      promise.catch(() => { cycleCache = null; });
      return promise;
    },

    // Every cycle that started since start, across up to 4 pages. Cached for 5 minutes.
    cyclesSince(start) {
      const key = start.toISOString();
      const cached = cycleHistoryCache.get(key);
      if (cached && now() - cached.at < WORKOUT_CACHE_MS) return cached.promise;
      const promise = fetchPages("v2/cycle", start, null, CYCLE_PAGE_LIMIT);
      cycleHistoryCache.set(key, { at: now(), promise });
      promise.catch(() => cycleHistoryCache.delete(key));
      return promise;
    },

    // Every workout that started in [start, end), across all pages. Cached for 5 minutes.
    workoutsBetween(start, end) {
      const key = `${start.toISOString()}|${end?.toISOString() ?? ""}`;
      const cached = workoutCache.get(key);
      if (cached && now() - cached.at < WORKOUT_CACHE_MS) return cached.promise;
      const promise = fetchWorkoutPages(start, end);
      workoutCache.set(key, { at: now(), promise });
      promise.catch(() => workoutCache.delete(key));
      return promise;
    },

    async loadToday() {
      const [profile, cycles] = await Promise.all([
        getJson("v2/user/profile/basic"),
        getJson("v2/cycle?limit=1"),
      ]);
      const cycle = cycles.records?.[0] ?? null;
      if (!cycle) return { profile, cycle: null };
      const start = encodeURIComponent(cycle.start);
      const [recovery, sleep, sleeps, workouts] = await Promise.all([
        getOptional(`v2/cycle/${cycle.id}/recovery`),
        getOptional(`v2/cycle/${cycle.id}/sleep`),
        getJson(`v2/activity/sleep?start=${start}&limit=25`),
        getJson(`v2/activity/workout?start=${start}&limit=25`),
      ]);
      return { profile, cycle, recovery, sleep, sleeps: sleeps.records, workouts: workouts.records };
    },
  };
}
