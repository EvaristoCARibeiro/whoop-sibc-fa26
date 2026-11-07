import { test } from "node:test";
import assert from "node:assert/strict";
import { createAuth, SignedOutError } from "../site/js/auth.js";
import { createApi } from "../site/js/api.js";

const config = { workerUrl: "https://w", whoopClientId: "id", redirectUri: "https://x/", scopes: "offline" };

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
}
const res = (status, body = {}) => new Response(JSON.stringify(body), { status });
const stored = (over = {}) => memStorage({ "pulse.tokens": JSON.stringify({ accessToken: "old", refreshToken: "r1", expiresAt: 0, ...over }) });
const fresh = { access_token: "new", refresh_token: "r2", expires_in: 3600 };

test("concurrent callers trigger one refresh and the newest token is stored", async () => {
  let calls = 0;
  const auth = createAuth({ config, storage: stored(), now: () => 1000, fetchFn: async () => { calls++; return res(200, fresh); } });
  const tokens = await Promise.all([auth.accessToken(), auth.accessToken(), auth.accessToken()]);
  assert.equal(calls, 1);
  assert.deepEqual(tokens, ["new", "new", "new"]);
  assert.equal(auth.getTokens().refreshToken, "r2");
  assert.equal(auth.getTokens().expiresAt, 1000 + 3600000);
});

test("rejected refresh clears tokens; a server error keeps them", async () => {
  const rejected = createAuth({ config, storage: stored(), fetchFn: async () => res(400) });
  await assert.rejects(rejected.accessToken(), SignedOutError);
  assert.equal(rejected.getTokens(), null);
  const flaky = createAuth({ config, storage: stored(), fetchFn: async () => res(503) });
  await assert.rejects(flaky.accessToken(), (e) => !(e instanceof SignedOutError));
  assert.equal(flaky.getTokens().refreshToken, "r1");
});

test("sign-in state is 8 alphanumerics and must match", async () => {
  let calls = 0;
  const auth = createAuth({ config, storage: memStorage(), fetchFn: async () => { calls++; return res(200, fresh); } });
  const state = new URL(auth.signInUrl()).searchParams.get("state");
  assert.match(state, /^[A-Za-z0-9]{8}$/);
  assert.equal(await auth.completeSignIn("c", "wrongwrg"), false);
  assert.equal(calls, 0);
  const again = new URL(auth.signInUrl()).searchParams.get("state");
  assert.equal(await auth.completeSignIn("c", again), true);
  assert.equal(auth.getTokens().accessToken, "new");
});

test("parallel 401s refresh once and each retries once", async () => {
  let refreshes = 0;
  const seen = [];
  const fetchFn = async (url, init) => {
    if (url.endsWith("/auth/refresh")) { refreshes++; return res(200, fresh); }
    const token = init.headers.Authorization;
    seen.push(token);
    return token === "Bearer new" ? res(200, { records: [] }) : res(401);
  };
  const auth = createAuth({ config, storage: stored({ expiresAt: Date.now() + 3600000 }), fetchFn });
  const api = createApi({ auth, workerUrl: "https://w", fetchFn });
  await api.loadToday();
  assert.equal(refreshes, 1);
  assert.equal(seen.length, 4);
});

test("404 from recovery or sleep is not an error", async () => {
  const fetchFn = async (url) => {
    if (/\/(recovery|sleep)$/.test(url) && url.includes("/cycle/")) return res(404);
    if (url.includes("v2/cycle")) return res(200, { records: [{ id: 7, start: "2026-11-07T01:00:00.000Z" }] });
    return res(200, { records: [] });
  };
  const auth = createAuth({ config, storage: stored({ expiresAt: Date.now() + 3600000 }), fetchFn });
  const data = await createApi({ auth, workerUrl: "https://w", fetchFn }).loadToday();
  assert.equal(data.recovery, null);
  assert.equal(data.sleep, null);
});
