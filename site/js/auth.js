const TOKENS_KEY = "pulse.tokens";
const STATE_KEY = "pulse.oauthState";
const AUTHORIZE_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const STATE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

// Refresh was rejected: the user has to sign in again.
export class SignedOutError extends Error {}

function randomState() {
  // Rejection sampling keeps the characters uniform.
  const out = [];
  const limit = 256 - (256 % STATE_CHARS.length);
  while (out.length < 8) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte < limit && out.length < 8) out.push(STATE_CHARS[byte % STATE_CHARS.length]);
    }
  }
  return out.join("");
}

export function createAuth({ config, storage, fetchFn = (...a) => fetch(...a), now = Date.now }) {
  let refreshing = null;

  function getTokens() {
    try {
      return JSON.parse(storage.getItem(TOKENS_KEY));
    } catch {
      return null;
    }
  }

  function clearTokens() {
    storage.removeItem(TOKENS_KEY);
  }

  function saveTokens(body, previousRefreshToken) {
    const tokens = {
      accessToken: body.access_token,
      refreshToken: body.refresh_token ?? previousRefreshToken,
      expiresAt: now() + body.expires_in * 1000,
    };
    storage.setItem(TOKENS_KEY, JSON.stringify(tokens));
    return tokens;
  }

  function postJson(path, body) {
    return fetchFn(`${config.workerUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  function refresh() {
    // Concurrent callers share one refresh: WHOOP rotates the refresh token on use.
    refreshing ??= (async () => {
      const current = getTokens();
      if (!current?.refreshToken) throw new SignedOutError();
      const res = await postJson("/auth/refresh", { refreshToken: current.refreshToken });
      if (res.status === 400 || res.status === 401) {
        clearTokens();
        throw new SignedOutError();
      }
      if (!res.ok) throw new Error(`refresh failed: ${res.status}`);
      return saveTokens(await res.json(), current.refreshToken);
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  return {
    getTokens,
    clearTokens,
    refresh,

    signInUrl() {
      const state = randomState();
      storage.setItem(STATE_KEY, state);
      const params = new URLSearchParams({
        response_type: "code",
        client_id: config.whoopClientId,
        redirect_uri: config.redirectUri,
        scope: config.scopes,
        state,
      });
      return `${AUTHORIZE_URL}?${params}`;
    },

    // Returns true when the sign-in completed. The saved state is single use.
    async completeSignIn(code, state) {
      const saved = storage.getItem(STATE_KEY);
      storage.removeItem(STATE_KEY);
      if (!saved || saved !== state) return false;
      const res = await postJson("/auth/token", { code });
      if (!res.ok) return false;
      saveTokens(await res.json());
      return true;
    },

    async accessToken() {
      const tokens = getTokens();
      if (!tokens) throw new SignedOutError();
      if (tokens.expiresAt - 60000 < now()) return (await refresh()).accessToken;
      return tokens.accessToken;
    },

    // After a 401: refresh unless a parallel request already replaced the rejected token.
    async replaceRejected(rejectedToken) {
      const tokens = getTokens();
      if (tokens && tokens.accessToken !== rejectedToken) return tokens.accessToken;
      return (await refresh()).accessToken;
    },
  };
}
