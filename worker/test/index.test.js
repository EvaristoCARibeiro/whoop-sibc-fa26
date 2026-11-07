import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker, { isAllowedPath } from "../src/index.js";

const SECRET = "s3cr3t-value";
const ORIGIN = "https://whoop.evaristocaribeiro.com";
const env = { WHOOP_CLIENT_ID: "cid", WHOOP_CLIENT_SECRET: SECRET, REDIRECT_URI: `${ORIGIN}/`, ALLOWED_ORIGINS: `${ORIGIN},http://localhost:8080` };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function call(path, { method = "GET", origin = ORIGIN, body, headers = {} } = {}) {
  const h = { ...headers };
  if (origin) h.Origin = origin;
  return worker.fetch(new Request(`https://w.dev${path}`, { method, headers: h, body: body && JSON.stringify(body) }), env);
}
function mock(status, body) {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify(body), { status }); };
  return calls;
}

test("allowlist", () => {
  for (const ok of ["v2/user/profile/basic", "v2/cycle", "v2/cycle/123/recovery", "v2/cycle/a-b/sleep", "v2/activity/sleep", "v2/activity/workout"]) assert.ok(isAllowedPath(ok), ok);
  for (const bad of ["", "v2/cycle/1", "v2/cycle/1/workout", "v2/cycle/../recovery", "v1/cycle", "v2/user/measurement/body", "v2/cycle/", "v2/cycle\n", "https://evil.com/v2/cycle", "x/v2/cycle"]) assert.ok(!isAllowedPath(bad), bad);
});

test("unknown or missing origin gets 403 and no CORS header", async () => {
  const calls = mock(200, {});
  for (const origin of ["https://evil.com", null]) {
    const r = await call("/api/v2/cycle", { origin, headers: { Authorization: "Bearer t" } });
    assert.equal(r.status, 403);
    assert.equal(r.headers.get("Access-Control-Allow-Origin"), null);
  }
  assert.equal(calls.length, 0);
});

test("preflight", async () => {
  const r = await call("/api/v2/cycle", { method: "OPTIONS" });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(r.headers.get("Access-Control-Allow-Headers"), /Authorization, Content-Type/);
});

test("token exchange sends the right form and returns only three fields", async () => {
  const calls = mock(200, { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "x", extra: SECRET });
  const r = await call("/auth/token", { method: "POST", body: { code: "abc" } });
  assert.deepEqual(await r.json(), { access_token: "a", refresh_token: "r", expires_in: 3600 });
  assert.equal(calls[0].url, "https://api.prod.whoop.com/oauth/oauth2/token");
  const form = Object.fromEntries(calls[0].init.body);
  assert.deepEqual(form, { grant_type: "authorization_code", code: "abc", redirect_uri: `${ORIGIN}/`, client_id: "cid", client_secret: SECRET });
});

test("refresh sends the right form", async () => {
  const calls = mock(200, { access_token: "a", refresh_token: "r", expires_in: 3600 });
  await call("/auth/refresh", { method: "POST", body: { refreshToken: "old" } });
  assert.deepEqual(Object.fromEntries(calls[0].init.body), { grant_type: "refresh_token", refresh_token: "old", scope: "offline", client_id: "cid", client_secret: SECRET });
});

test("token failure passes status and never leaks the secret", async () => {
  mock(400, { error: "invalid_grant", echoed: SECRET });
  const r = await call("/auth/refresh", { method: "POST", body: { refreshToken: "x" } });
  assert.equal(r.status, 400);
  assert.ok(!(await r.text()).includes(SECRET));
});

test("missing code is 400 without calling WHOOP", async () => {
  const calls = mock(200, {});
  assert.equal((await call("/auth/token", { method: "POST", body: {} })).status, 400);
  assert.equal(calls.length, 0);
});

test("API forwards allowed GETs with auth and query", async () => {
  const calls = mock(200, { records: [] });
  const r = await call("/api/v2/cycle?limit=1", { headers: { Authorization: "Bearer t" } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(calls[0].url, "https://api.prod.whoop.com/developer/v2/cycle?limit=1");
  assert.equal(calls[0].init.headers.Authorization, "Bearer t");
});

test("API passes through a 404", async () => {
  mock(404, {});
  assert.equal((await call("/api/v2/cycle/1/recovery", { headers: { Authorization: "Bearer t" } })).status, 404);
});

test("API refuses non-GET, unknown paths and traversal", async () => {
  const calls = mock(200, {});
  const headers = { Authorization: "Bearer t" };
  for (const [path, opt] of [
    ["/api/v2/cycle", { method: "POST", body: {} }],
    ["/api/v2/cycle", { method: "DELETE" }],
    ["/api/v2/user/measurement/body", {}],
    ["/api/v2/cycle/../../oauth/oauth2/token", {}],
    ["/api/v2/cycle/%2e%2e/%2e%2e/secret", {}],
    ["/api//evil.com/v2/cycle", {}],
    ["/other", {}],
  ]) {
    assert.equal((await call(path, { ...opt, headers })).status, 404, path);
  }
  assert.equal(calls.length, 0);
});
