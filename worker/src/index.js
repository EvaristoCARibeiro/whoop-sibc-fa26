const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API_BASE = "https://api.prod.whoop.com/developer/";
// WHOOP's edge can reject requests that have no recognisable User-Agent.
const USER_AGENT = "Mozilla/5.0 (compatible; PulseAuth/1.0)";

const ALLOWED_PATHS = [
  /^v2\/user\/profile\/basic$/,
  /^v2\/cycle$/,
  /^v2\/cycle\/[A-Za-z0-9-]+\/(recovery|sleep)$/,
  /^v2\/activity\/sleep$/,
  /^v2\/activity\/workout$/,
];

export function isAllowedPath(path) {
  return ALLOWED_PATHS.some((re) => re.test(path));
}

function json(body, status, origin) {
  const headers = { "Content-Type": "application/json", Vary: "Origin" };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}

async function readField(request, field) {
  try {
    const body = await request.json();
    return typeof body?.[field] === "string" && body[field] ? body[field] : null;
  } catch {
    return null;
  }
}

async function tokenRequest(env, params, origin) {
  let upstream;
  try {
    upstream = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      body: new URLSearchParams({
        ...params,
        client_id: env.WHOOP_CLIENT_ID,
        client_secret: env.WHOOP_CLIENT_SECRET,
      }),
    });
  } catch {
    return json({ error: "upstream_unavailable" }, 502, origin);
  }
  // WHOOP's error body is deliberately not relayed; the status is enough for the client.
  if (!upstream.ok) return json({ error: "token_request_failed" }, upstream.status, origin);
  const { access_token, refresh_token, expires_in } = await upstream.json();
  return json({ access_token, refresh_token, expires_in }, 200, origin);
}

async function forwardApi(request, path, search, origin) {
  const authorization = request.headers.get("Authorization");
  if (!authorization) return json({ error: "missing_authorization" }, 401, origin);
  let upstream;
  try {
    upstream = await fetch(API_BASE + path + search, {
      headers: { Authorization: authorization, Accept: "application/json", "User-Agent": USER_AGENT },
    });
  } catch {
    return json({ error: "upstream_unavailable" }, 502, origin);
  }
  const headers = { "Content-Type": "application/json", Vary: "Origin", "Access-Control-Allow-Origin": origin };
  return new Response(upstream.body, { status: upstream.status, headers });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean);
    if (!origin || !allowed.includes(origin)) return json({ error: "forbidden_origin" }, 403);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          "Access-Control-Max-Age": "86400",
          Vary: "Origin",
        },
      });
    }

    const url = new URL(request.url);

    if (url.pathname === "/auth/token" && request.method === "POST") {
      const code = await readField(request, "code");
      if (!code) return json({ error: "invalid_request" }, 400, origin);
      return tokenRequest(env, { grant_type: "authorization_code", code, redirect_uri: env.REDIRECT_URI }, origin);
    }

    if (url.pathname === "/auth/refresh" && request.method === "POST") {
      const refreshToken = await readField(request, "refreshToken");
      if (!refreshToken) return json({ error: "invalid_request" }, 400, origin);
      return tokenRequest(env, { grant_type: "refresh_token", refresh_token: refreshToken, scope: "offline" }, origin);
    }

    if (url.pathname.startsWith("/api/")) {
      const path = url.pathname.slice("/api/".length);
      if (request.method === "GET" && isAllowedPath(path)) return forwardApi(request, path, url.search, origin);
    }

    return json({ error: "not_found" }, 404, origin);
  },
};
