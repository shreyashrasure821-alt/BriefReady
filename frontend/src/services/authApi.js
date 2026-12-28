const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");

const pendingVerifications = new Map();

async function authRequest(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("Server returned an unreadable response.");
  }

  if (!response.ok) {
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : "Authentication request failed."
    );
  }

  return data;
}

export function signup(payload) {
  return authRequest("/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function login(email, password) {
  return authRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function getProfile(token) {
  return authRequest("/auth/me", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export function verifyEmail(token) {
  const pending = pendingVerifications.get(token);
  if (pending) return pending;

  const request = authRequest(
    `/auth/verify-email?token=${encodeURIComponent(token)}`,
    { method: "GET" }
  );

  pendingVerifications.set(token, request);
  request.then(
    () => {
      if (pendingVerifications.get(token) === request) {
        pendingVerifications.delete(token);
      }
    },
    () => {
      if (pendingVerifications.get(token) === request) {
        pendingVerifications.delete(token);
      }
    }
  );
  return request;
}

export function resendVerification(email) {
  return authRequest("/auth/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}
