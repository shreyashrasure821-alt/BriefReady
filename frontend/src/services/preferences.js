const PREFERENCES_KEY = "briefready.preferences";
const NOTIFICATIONS_KEY = "briefready.notifications";

export const defaultPreferences = {
  theme: "system",
  accent: "emerald",
  fontSize: "medium",
  density: "comfortable",
  reduceMotion: null,
  highContrast: false,
  largerText: false,
  confirmDelete: true,
  defaultLandingPage: "Dashboard",
  autoSaveAnswers: true,
  notificationsEnabled: true,
  notificationEvents: {
    analysis: true,
    saved: true,
    answers: true,
    refined: true,
    copy: true,
    errors: true,
  },
};

export function loadPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) || "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return defaultPreferences;
    const allowed = {
      theme: ["system", "dark", "light"],
      accent: ["emerald", "cyan", "violet", "amber"],
      fontSize: ["small", "medium", "large"],
      density: ["comfortable", "compact"],
      defaultLandingPage: ["Dashboard", "My Briefs", "Templates", "Settings"],
    };
    const result = { ...defaultPreferences, ...saved };
    for (const [key, options] of Object.entries(allowed)) {
      if (!options.includes(result[key])) result[key] = defaultPreferences[key];
    }
    result.notificationEvents = {
      ...defaultPreferences.notificationEvents,
      ...(saved.notificationEvents && typeof saved.notificationEvents === "object" ? saved.notificationEvents : {}),
    };
    for (const key of Object.keys(result.notificationEvents)) result.notificationEvents[key] = result.notificationEvents[key] !== false;
    result.highContrast = saved.highContrast === true;
    result.largerText = saved.largerText === true;
    result.confirmDelete = saved.confirmDelete !== false;
    result.autoSaveAnswers = saved.autoSaveAnswers !== false;
    result.notificationsEnabled = saved.notificationsEnabled !== false;
    result.reduceMotion = typeof saved.reduceMotion === "boolean" ? saved.reduceMotion : null;
    return result;
  } catch { return defaultPreferences; }
}

export function savePreferences(preferences) {
  try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences)); return true; }
  catch { return false; }
}

export function loadNotifications() {
  try {
    const saved = JSON.parse(localStorage.getItem(NOTIFICATIONS_KEY) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((item) => item && typeof item.id === "string" && typeof item.title === "string")
      .slice(0, 100)
      .map((item) => ({
        id: item.id,
        kind: typeof item.kind === "string" ? item.kind : "activity",
        title: item.title,
        message: typeof item.message === "string" ? item.message : "",
        destination: typeof item.destination === "string" ? item.destination : "Dashboard",
        createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
        read: item.read === true,
      }));
  } catch { return []; }
}

export function saveNotifications(notifications) {
  try {
    if (!notifications.length) localStorage.removeItem(NOTIFICATIONS_KEY);
    else localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(notifications.slice(0, 100)));
    return true;
  }
  catch { return false; }
}

export function getApproximateStorageBytes() {
  const keys = ["briefready.currentWorkspace", "briefready.savedBriefs", NOTIFICATIONS_KEY, PREFERENCES_KEY];
  try {
    return keys.reduce((sum, key) => {
      const value = localStorage.getItem(key);
      return sum + (value ? value.length * 2 : 0);
    }, 0);
  } catch { return null; }
}
