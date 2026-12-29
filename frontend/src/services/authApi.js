const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");
let accessToken = null;
const pendingVerifications = new Map();
let pendingSessionRefresh = null;

export function setAccessToken(token) {
  accessToken = token || null;
}

async function parseResponse(response) {
  if (response.status === 204) return null;
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Server returned an unreadable response.");
  }
  if (!response.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : "Request failed.");
  }
  return data;
}

export async function authRequest(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  return parseResponse(response);
}

export async function authorizedRequest(endpoint, options = {}) {
  const run = (token) => fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  let response = await run(accessToken);
  if (response.status === 401) {
    try {
      const refreshed = await authRequest("/auth/refresh", { method: "POST" });
      setAccessToken(refreshed.access_token);
      response = await run(accessToken);
    } catch {
      setAccessToken(null);
      window.dispatchEvent(new Event("briefready:session-expired"));
      throw new Error("Your session expired. Please sign in again.");
    }
  }
  return parseResponse(response);
}

export function signup(payload) {
  return authRequest("/auth/signup", { method: "POST", body: JSON.stringify(payload) });
}

export async function login(email, password, rememberMe = false) {
  const data = await authRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password, remember_me: rememberMe }),
  });
  setAccessToken(data.access_token);
  return data;
}

export function refreshSession() {
  if (pendingSessionRefresh) return pendingSessionRefresh;
  pendingSessionRefresh = authRequest("/auth/refresh", { method: "POST" })
    .then((data) => {
      setAccessToken(data.access_token);
      return data;
    })
    .finally(() => { pendingSessionRefresh = null; });
  return pendingSessionRefresh;
}

export async function logout() {
  try {
    await authRequest("/auth/logout", { method: "POST" });
  } finally {
    setAccessToken(null);
  }
}

export function getProfile() {
  return authorizedRequest("/auth/me");
}

export function updateProfile(payload) {
  return authorizedRequest("/auth/me", { method: "PATCH", body: JSON.stringify(payload) });
}

export function changePassword(payload) {
  return authorizedRequest("/auth/change-password", { method: "POST", body: JSON.stringify(payload) });
}

export function deleteAccount(password) {
  return authorizedRequest("/auth/me", { method: "DELETE", body: JSON.stringify({ password }) });
}

export function forgotPassword(email) {
  return authRequest("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });
}

export function resetPassword(payload) {
  return authRequest("/auth/reset-password", { method: "POST", body: JSON.stringify(payload) });
}

export function verifyEmail(token) {
  if (pendingVerifications.has(token)) return pendingVerifications.get(token);
  const request = authRequest(`/auth/verify-email?token=${encodeURIComponent(token)}`, { method: "GET" });
  pendingVerifications.set(token, request);
  request.then(
    () => pendingVerifications.delete(token),
    () => pendingVerifications.delete(token),
  );
  return request;
}

export function resendVerification(email) {
  return authRequest("/auth/resend-verification", { method: "POST", body: JSON.stringify({ email }) });
}
