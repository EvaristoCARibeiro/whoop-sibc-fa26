export function createApi({ auth, workerUrl, fetchFn = (...a) => fetch(...a) }) {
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

  return {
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
