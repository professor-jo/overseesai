import axios from "axios";

const REQUEST_TIMEOUT_MS = 150000;

function normalizeBaseUrl(url) {
  if (url == null) return "";
  return String(url).trim().replace(/\/$/, "");
}

function isLocalHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function normalizeRequestPath(url) {
  if (typeof url !== "string") return url;
  return url.replace(/^\/+/, "");
}


const CONFIGURED_BASE_URL = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL);

function resolveApiBaseUrl() {
  if (CONFIGURED_BASE_URL) return CONFIGURED_BASE_URL;

  if (typeof window === "undefined") return "http://127.0.0.1:8000";

  const { hostname, protocol, origin } = window.location;

  // In hosted environments (non-localhost), backend is often reverse-proxied
  // on the same origin, sometimes under /api.
  if (!isLocalHost(hostname)) {
    return normalizeBaseUrl(origin);
  }

  const scheme = protocol === "https:" ? "https" : "http";
  return `${scheme}://${hostname}:8000`;
}

function getFallbackBaseUrls(primaryBaseUrl) {
  // Deployed: the backend address is known, so never guess. The website's own
  // host answers any GET with index.html (200), which would look like a working
  // backend and leave every later POST failing with 405.
  if (CONFIGURED_BASE_URL) return [CONFIGURED_BASE_URL];

  if (typeof window === "undefined") return ["http://127.0.0.1:8000"];

  const { hostname, protocol, origin } = window.location;
  const isHttps = protocol === "https:";

  const candidates = [
    normalizeBaseUrl(primaryBaseUrl),
    normalizeBaseUrl(`${origin}/api`),
    normalizeBaseUrl(origin),
    normalizeBaseUrl(`${isHttps ? "https" : "http"}://${hostname}:8000`),
    normalizeBaseUrl(`http://${hostname}:8000`),
    normalizeBaseUrl("http://localhost:8000"),
    normalizeBaseUrl("http://127.0.0.1:8000"),
  ];

  return [...new Set(candidates.filter(Boolean))];
}

let preferredBaseUrl = resolveApiBaseUrl();

// ── Waking a sleeping backend ───────────────────────────────────────────────
// The host stops the backend after ~15 idle minutes and takes up to a minute to
// start it again. Wait for /health before sending anything, so a request isn't
// lost (or a trip saved twice by blind retries) while it starts.
const AWAKE_FOR_MS = 10 * 60 * 1000;
const WAKE_LIMIT_MS = 120 * 1000;
let lastSeenAwake = 0;
let waking = null;

// Lets the UI explain the wait (see components/WakingNotice.jsx).
let wakingSince = 0;
const wakingListeners = new Set();
function setWakingSince(value) {
  wakingSince = value;
  wakingListeners.forEach((notify) => notify());
}
export const getWakingSince = () => wakingSince;
export function subscribeWaking(notify) {
  wakingListeners.add(notify);
  return () => wakingListeners.delete(notify);
}

async function pollHealth() {
  const deadline = Date.now() + WAKE_LIMIT_MS;
  while (Date.now() < deadline) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const res = await fetch(`${CONFIGURED_BASE_URL}/health`, { signal: ctrl.signal, cache: "no-store" });
      if (res.ok) { lastSeenAwake = Date.now(); return true; }
    } catch { /* still starting */ } finally { clearTimeout(timer); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

/** Resolves true once the backend answers, false if it never does. */
export function ensureBackendAwake() {
  if (!CONFIGURED_BASE_URL || Date.now() - lastSeenAwake < AWAKE_FOR_MS) return Promise.resolve(true);
  if (!waking) {
    setWakingSince(Date.now());
    waking = pollHealth().finally(() => { waking = null; setWakingSince(0); });
  }
  return waking;
}

function getAuthHeaders() {
  const token = localStorage.getItem("tp_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function requestWithFallback(config) {
  if (!(await ensureBackendAwake())) {
    // Already waited the full limit: fail now instead of waiting again.
    throw Object.assign(new Error("Backend unreachable"), { code: "ERR_NETWORK" });
  }
  try {
    const response = await sendRequest(config);
    lastSeenAwake = Date.now();
    return response;
  } catch (error) {
    const status = error?.response?.status;
    const down = !error?.response || status === 502 || status === 503 || status === 504;
    if (!CONFIGURED_BASE_URL || !down) throw error;
    lastSeenAwake = 0; // check again before the next request
    // Reads are safe to repeat; writes may already have gone through.
    if (config.method !== "get" || !(await ensureBackendAwake())) throw error;
    return sendRequest(config);
  }
}

async function sendRequest(config) {
  const candidateBases = getFallbackBaseUrls(preferredBaseUrl);
  let lastError;

  const authHeaders = getAuthHeaders();
  const mergedConfig = {
    ...config,
    headers: { ...authHeaders, ...(config.headers || {}) },
  };

  for (const baseURL of candidateBases) {
    try {
      const response = await axios.request({
        ...mergedConfig,
        url: normalizeRequestPath(mergedConfig.url),
        baseURL,
        timeout: REQUEST_TIMEOUT_MS,
      });
      preferredBaseUrl = baseURL;
      return response;
    } catch (error) {
      lastError = error;
      const status = error?.response?.status;
      if (status === 401) {
        localStorage.removeItem("tp_token");
        localStorage.removeItem("tp_user");
        window.dispatchEvent(new CustomEvent("auth:expired"));
      }
      const isRetryable = error?.code === "ERR_NETWORK" || !error?.response || status === 404;
      if (!isRetryable) throw error;
    }
  }

  throw lastError;
}

export function getBaseUrl() {
  return preferredBaseUrl;
}

const api = {
  request: requestWithFallback,
  get: (url, config) => requestWithFallback({ ...config, method: "get", url }),
  post: (url, data, config) => requestWithFallback({ ...config, method: "post", url, data }),
  put: (url, data, config) => requestWithFallback({ ...config, method: "put", url, data }),
  patch: (url, data, config) => requestWithFallback({ ...config, method: "patch", url, data }),
  delete: (url, config) => requestWithFallback({ ...config, method: "delete", url }),
};

export default api;