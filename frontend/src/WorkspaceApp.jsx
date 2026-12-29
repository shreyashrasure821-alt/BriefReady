import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate as useRouterNavigate } from "react-router-dom";
import {
  Activity, ArrowDownRight, ArrowRight, AudioLines, Bell, BookOpenCheck,
  Check, CheckCheck, CheckCircle2, ChevronDown, CircleHelp, ClipboardCheck,
  ClipboardList, Copy, FileCheck2, FileText, Gauge, Info,
  LayoutDashboard, Menu, Monitor, Moon, Palette, Pencil, Plus, ScanLine, Settings,
  Save, ShieldCheck, Sparkles, Sun, Trash2, Type, X,
} from "lucide-react";
import { checkBackendHealth, analyzeProjectRequest } from "./services/api";
import { templates } from "./data/templates";
import { loadBriefs, storeBriefs } from "./services/briefStorage";
import { buildRefinedBrief } from "./services/refinedBrief";
import { listBriefs, createBrief, updateBrief, deleteBrief as deleteBriefRequest } from "./services/briefApi";
import { useAuth } from "./context/AuthContext";
import {
  getApproximateStorageBytes, loadNotifications, loadPreferences,
  saveNotifications, savePreferences,
} from "./services/preferences";

const WORKSPACE_KEY = "briefready.currentWorkspace";
const BRIEFS_KEY = "briefready.savedBriefs";
const NOTIFICATIONS_KEY = "briefready.notifications";
const APP_VERSION = "1.0.0";
const emptyWorkspace = () => ({ request: "", analysis: null, answers: {}, refined: "", briefId: null, title: "", notes: "", checklist: [] });
const examples = [
  "Build a modern e-commerce website for my clothing brand.",
  "Create a portfolio website for a freelance photographer.",
  "Develop a student management system for a college.",
];

function normalizeAnalysis(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    ...value,
    confirmed_requirements: Array.isArray(value.confirmed_requirements) ? value.confirmed_requirements : [],
    unclear_requirements: Array.isArray(value.unclear_requirements) ? value.unclear_requirements : [],
    missing_information: Array.isArray(value.missing_information) ? value.missing_information : [],
    deliverables_checklist: Array.isArray(value.deliverables_checklist) ? value.deliverables_checklist : [],
    validation: value.validation && typeof value.validation === "object" ? value.validation : {},
    completeness: value.completeness && typeof value.completeness === "object"
      ? value.completeness
      : { mapped_requirements: 0, total_confirmed_requirements: 0 },
  };
}

function readWorkspace() {
  try {
    const saved = JSON.parse(localStorage.getItem(WORKSPACE_KEY) || "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return emptyWorkspace();
    return {
      ...emptyWorkspace(),
      request: typeof saved.request === "string" ? saved.request : "",
      analysis: normalizeAnalysis(saved.analysis),
      answers: saved.answers && typeof saved.answers === "object" && !Array.isArray(saved.answers)
        ? Object.fromEntries(Object.entries(saved.answers).filter(([, answer]) => typeof answer === "string"))
        : {},
      refined: typeof saved.refined === "string" ? saved.refined : "",
      briefId: typeof saved.briefId === "string" || typeof saved.briefId === "number" ? saved.briefId : null,
      title: typeof saved.title === "string" ? saved.title : "",
      notes: typeof saved.notes === "string" ? saved.notes : "",
      checklist: Array.isArray(saved.checklist) ? saved.checklist : [],
    };
  } catch { return emptyWorkspace(); }
}

function getQuestions(analysis) {
  return [
    ...(Array.isArray(analysis?.unclear_requirements) ? analysis.unclear_requirements : [])
      .filter((item) => item && typeof item === "object")
      .map((item, index) => ({
        id: `unclear-${index}`, category: "Unclear requirement",
        text: item.clarification_question || item.ambiguity || item.description || "Clarify this requirement",
        detail: item.description, priority: item.priority,
      })),
    ...(Array.isArray(analysis?.missing_information) ? analysis.missing_information : [])
      .filter((item) => item && typeof item === "object")
      .map((item, index) => ({
        id: `missing-${index}`, category: "Missing information",
        text: item.clarification_question || item.topic || "Clarify missing information",
        detail: item.reason, priority: item.priority,
      })),
  ];
}

function optionsFor(question) {
  const source = `${question.text} ${question.detail || ""}`.toLowerCase();
  if (/budget|cost|price|spend/.test(source)) return ["Under $1,000", "$1,000–$5,000", "Over $5,000", "Not decided"];
  if (/timeline|deadline|when|delivery date/.test(source)) return ["Within 1 month", "1–3 months", "More than 3 months", "Not decided"];
  if (/platform|device|ios|android|web app/.test(source)) return ["Web", "iOS", "Android", "Web and mobile"];
  if (/payment|checkout/.test(source)) return ["Card payments", "Digital wallets", "Other", "Not decided"];
  return [];
}

const isResolved = (answer) => typeof answer === "string"
  && answer.trim() !== ""
  && !/^(not decided|not sure yet)$/i.test(answer.trim());
const navItems = [
  { name: "Dashboard", icon: LayoutDashboard, number: "01" },
  { name: "My Briefs", icon: FileText, number: "02" },
  { name: "Templates", icon: ClipboardList, number: "03" },
  { name: "Settings", icon: Settings, number: "04" },
];

function WorkspaceApp() {
  const { user, logout, updateProfile, changePassword, deleteAccount } = useAuth();
  const routerNavigate = useRouterNavigate();
  const [workspace, setWorkspace] = useState(readWorkspace);
  const { request, analysis, answers, refined, briefId } = workspace;
  const [preferences, setPreferences] = useState(loadPreferences);
  const [page, setPage] = useState(() => loadPreferences().defaultLandingPage);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeMenu, setActiveMenu] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [backendStatus, setBackendStatus] = useState("checking");
  const [briefs, setBriefs] = useState(loadBriefs);
  const [briefsLoading, setBriefsLoading] = useState(true);
  const legacyImportStarted = useRef(false);
  const [notifications, setNotifications] = useState(loadNotifications);
  const [savedNotice, setSavedNotice] = useState("");
  const [toast, setToast] = useState(null);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true);
  const [systemReducedMotion, setSystemReducedMotion] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const menuAreaRef = useRef(null);
  const answerNotificationTimer = useRef(null);
  const questions = useMemo(() => getQuestions(analysis), [analysis]);
  const resolved = questions.filter((question) => isResolved(answers[question.id])).length;
  const unreadCount = notifications.filter((notification) => !notification.read).length;
  const effectiveTheme = preferences.theme === "system" ? (systemDark ? "dark" : "light") : preferences.theme;
  const mobileViewport = window.matchMedia?.("(max-width: 1023px)").matches ?? false;

  useEffect(() => {
    const themeQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const syncSystem = () => setSystemDark(themeQuery?.matches ?? true);
    const syncMotion = () => setSystemReducedMotion(motionQuery?.matches ?? false);
    themeQuery?.addEventListener?.("change", syncSystem);
    motionQuery?.addEventListener?.("change", syncMotion);
    return () => {
      themeQuery?.removeEventListener?.("change", syncSystem);
      motionQuery?.removeEventListener?.("change", syncMotion);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme;
    document.documentElement.dataset.accent = preferences.accent;
    document.documentElement.dataset.density = preferences.density;
    document.documentElement.dataset.fontSize = preferences.fontSize;
    document.documentElement.dataset.highContrast = String(preferences.highContrast);
    document.documentElement.dataset.largerText = String(preferences.largerText);
    document.documentElement.dataset.reduceMotion = String(preferences.reduceMotion ?? systemReducedMotion);
  }, [effectiveTheme, preferences, systemReducedMotion]);

  useEffect(() => { savePreferences(preferences); }, [preferences]);
  useEffect(() => { saveNotifications(notifications); }, [notifications]);
  useEffect(() => {
    let active = true;
    listBriefs()
      .then((items) => { if (active) setBriefs(items.map((item) => ({ ...item, updatedAt: item.updated_at }))); })
      .catch((loadError) => { if (active) setError(loadError.message || "Saved briefs could not be loaded."); })
      .finally(() => { if (active) setBriefsLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (briefsLoading || legacyImportStarted.current) return;
    legacyImportStarted.current = true;
    if (briefs.length || !loadBriefs().length) return;
    const legacy = loadBriefs();
    (async () => {
      try {
        const imported = [];
        for (const brief of legacy) {
          imported.push(await createBrief({
            title: brief.title || "Imported brief",
            request: brief.request || "",
            analysis: brief.analysis || null,
            answers: brief.answers || {},
            refined: brief.refined || "",
          }));
        }
        setBriefs(imported.map((item) => ({ ...item, updatedAt: item.updated_at })));
        showToast("Local briefs added to your private workspace");
      } catch (importError) {
        setError(importError.message || "Local briefs could not be migrated to your account.");
      }
    })();
  }, [briefs, briefsLoading]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!activeMenu) return undefined;
    const closeOutside = (event) => { if (!menuAreaRef.current?.contains(event.target)) setActiveMenu(null); };
    const closeOnEscape = (event) => { if (event.key === "Escape") setActiveMenu(null); };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [activeMenu]);

  useEffect(() => {
    const persistedWorkspace = preferences.autoSaveAnswers ? workspace : { ...workspace, answers: {}, refined: "" };
    try {
      if (!persistedWorkspace.request && !persistedWorkspace.analysis && !Object.keys(persistedWorkspace.answers).length && !persistedWorkspace.refined && !persistedWorkspace.briefId) localStorage.removeItem(WORKSPACE_KEY);
      else localStorage.setItem(WORKSPACE_KEY, JSON.stringify(persistedWorkspace));
    }
    catch { /* Explicit saves report storage errors to the user. */ }
    if (workspace.briefId) {
      const next = loadBriefs().map((brief) => {
        if (brief.id !== workspace.briefId) return brief;
        return {
          ...brief,
          request: workspace.request,
          analysis: workspace.analysis,
          ...(preferences.autoSaveAnswers ? { answers: workspace.answers, refined: workspace.refined } : {}),
          updatedAt: new Date().toISOString(),
        };
      });
      storeBriefs(next);
    }
  }, [workspace, preferences.autoSaveAnswers]);
  useEffect(() => {
    if (typeof workspace.briefId !== "number") return undefined;
    const timer = setTimeout(() => {
      const words = workspace.request.trim().split(/\s+/).filter(Boolean);
      updateBrief(workspace.briefId, {
        title: workspace.title || words.slice(0, 8).join(" ") || "Untitled brief",
        request: workspace.request,
        analysis: workspace.analysis,
        answers: workspace.answers,
        refined: workspace.refined,
        notes: workspace.notes,
        checklist: workspace.checklist,
      }).then((item) => {
        setBriefs((current) => current.map((brief) => brief.id === item.id ? { ...item, updatedAt: item.updated_at } : brief));
      }).catch((syncError) => setError(syncError.message || "Changes could not be synced."));
    }, 450);
    return () => clearTimeout(timer);
  }, [workspace]);

  useEffect(() => {
    let mounted = true;
    let checking = false;

    const delay = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms));

    const check = async () => {
      if (!mounted || checking) return;

      checking = true;

      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await checkBackendHealth();

            if (mounted) setBackendStatus("connected");
            return;
          } catch (error) {
            if (attempt === 2) throw error;
            await delay((attempt + 1) * 3000);
          }
        }
      } catch {
        if (mounted) setBackendStatus("disconnected");
      } finally {
        checking = false;
      }
    };

    check();
    const timer = setInterval(check, 30000);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const updateWorkspace = (updates) => setWorkspace((current) => ({ ...current, ...updates }));
  const updatePreferences = (updates) => setPreferences((current) => ({ ...current, ...updates }));
  const showToast = (message, tone = "success") => setToast({ id: Date.now(), message, tone });
  const pushNotification = (kind, title, message, destination = "Dashboard") => {
    if (!preferences.notificationsEnabled || preferences.notificationEvents[kind] === false) return;
    const notification = {
      id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
      kind, title, message, destination, createdAt: new Date().toISOString(), read: false,
    };
    setNotifications((current) => [notification, ...current].slice(0, 100));
  };
  const navigate = (next) => {
  setPage(next);
  setSidebarOpen(false);
  setActiveMenu(null);
  setError("");
};
  const toggleNavigation = () => {
    if (window.matchMedia?.("(max-width: 1023px)").matches) setSidebarOpen((open) => !open);
    else setSidebarCollapsed((collapsed) => !collapsed);
  };
  const newBrief = () => {
    setWorkspace(emptyWorkspace());
    setError("");
    setSavedNotice("");
    navigate("Dashboard");
  };
  const analyze = async () => {
    if (request.trim().length < 20) {
      setError("Project request must contain at least 20 characters.");
      return;
    }
    setLoading(true);
    setError("");
    setSavedNotice("");
    updateWorkspace({ analysis: null, answers: {}, refined: "" });
    try {
      const result = normalizeAnalysis(await analyzeProjectRequest(request.trim()));
      if (!result) throw new Error("The analysis service returned an invalid response.");
      updateWorkspace({ analysis: result, answers: {}, refined: "", briefId: null });
      pushNotification("analysis", "Analysis completed", "Your request has been checked for requirements, ambiguity, and evidence.", "Dashboard");
      showToast("Analysis completed");
    } catch (err) {
      const message = err.message || "Analysis failed. Please try again.";
      setError(message);
      pushNotification("errors", "Analysis failed", message, "Dashboard");
      showToast("Analysis failed", "error");
    } finally {
      setLoading(false);
    }
  };
  const saveBrief = async () => {
    if (!request.trim()) {
      setError("Add a project request before saving this brief.");
      return;
    }
    const words = request.trim().split(/\s+/);
    const payload = {
      title: workspace.title || words.slice(0, 8).join(" ") + (words.length > 8 ? "…" : ""),
      request,
      analysis,
      answers,
      refined,
      notes: workspace.notes,
      checklist: workspace.checklist,
    };
    try {
      const entry = typeof briefId === "number"
        ? await updateBrief(briefId, payload)
        : await createBrief(payload);
      const normalized = { ...entry, updatedAt: entry.updated_at };
      const next = [normalized, ...briefs.filter((item) => item.id !== entry.id)];
      if (!storeBriefs(next)) setSavedNotice("Saved to your account; local backup unavailable");
      setBriefs(next);
      updateWorkspace({ briefId: entry.id });
      setSavedNotice("Brief saved to your private workspace");
      setError("");
      pushNotification("saved", "Brief saved", entry.title, "My Briefs");
      showToast("Brief saved to your account");
    } catch (saveError) {
      setError(saveError.message || "Brief could not be saved to your account.");
      showToast("Brief could not be saved", "error");
    }
  };
  const openBrief = (brief) => {
    setWorkspace({ ...emptyWorkspace(), ...brief, analysis: normalizeAnalysis(brief.analysis) });
    setError("");
    setSavedNotice("");
    navigate("Dashboard");
  };
  const deleteBrief = async (id) => {
    if (preferences.confirmDelete && !window.confirm("Delete this saved brief? This cannot be undone.")) return;
    try {
      await deleteBriefRequest(id);
      const next = briefs.filter((item) => item.id !== id);
      storeBriefs(next);
      setBriefs(next);
      if (workspace.briefId === id) updateWorkspace({ briefId: null });
      showToast("Brief deleted");
    } catch (deleteError) {
      setError(deleteError.message || "The brief could not be deleted.");
    }
  };
  const renameBrief = async (brief, title) => {
    const value = title.trim();
    if (!value || value === brief.title) return;
    try {
      const item = await updateBrief(brief.id, { title: value });
      setBriefs((current) => current.map((saved) => saved.id === item.id ? { ...item, updatedAt: item.updated_at } : saved));
      if (workspace.briefId === brief.id) updateWorkspace({ title: value });
    } catch (renameError) {
      setError(renameError.message || "The brief could not be renamed.");
    }
  };
  const useTemplate = (template) => {
    setWorkspace({ ...emptyWorkspace(), request: template.description });
    setError("");
    setSavedNotice(`${template.name} template selected`);
    navigate("Dashboard");
  };
  const setAnswer = (id, value) => {
    updateWorkspace({ answers: { ...answers, [id]: value }, refined: "" });
    if (preferences.notificationsEnabled && preferences.notificationEvents.answers) {
      clearTimeout(answerNotificationTimer.current);
      answerNotificationTimer.current = setTimeout(() => {
        pushNotification("answers", "Clarification answers updated", "A clarification answer was updated in this workspace.", "Dashboard");
      }, 950);
    }
  };
  const generateRefined = () => {
    updateWorkspace({ refined: buildRefinedBrief(request, analysis, answers) });
    pushNotification("refined", "Refined brief generated", "The refined brief is ready to review or copy.", "Dashboard");
    showToast("Refined brief generated");
  };
  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setSavedNotice(`${label} copied`);
      setError("");
      pushNotification("copy", "Clipboard copy successful", `${label} copied to the clipboard.`, "Dashboard");
      showToast(`${label} copied`);
    } catch {
      setError("Clipboard access is unavailable in this browser.");
      pushNotification("errors", "Clipboard copy failed", "Clipboard access is unavailable in this browser.", "Dashboard");
      showToast("Clipboard access is unavailable", "error");
    }
  };
  const markNotificationRead = (id) => setNotifications((current) => current.map((item) => item.id === id ? { ...item, read: true } : item));
  const markAllNotificationsRead = () => setNotifications((current) => current.map((item) => ({ ...item, read: true })));
  const clearNotifications = () => {
    if (!window.confirm("Clear all BriefReady notifications? This cannot be undone.")) return;
    setNotifications([]);
    setActiveMenu(null);
  };
  const openNotification = (notification) => {
    markNotificationRead(notification.id);
    navigate(navItems.some((item) => item.name === notification.destination) ? notification.destination : "Dashboard");
  };
  const clearWorkspaceData = () => {
    const confirmed = window.confirm("Clear BriefReady workspace data? This deletes saved briefs, the current workspace, and BriefReady notifications from this browser. Preferences and unrelated browser data will remain.");
    if (!confirmed) return;
    try {
      localStorage.removeItem(BRIEFS_KEY);
      localStorage.removeItem(WORKSPACE_KEY);
      localStorage.removeItem(NOTIFICATIONS_KEY);
      setBriefs([]);
      setNotifications([]);
      setWorkspace(emptyWorkspace());
      setSavedNotice("");
      setError("");
      setActiveMenu(null);
      showToast("BriefReady workspace data cleared");
    } catch {
      setError("Browser storage could not be cleared.");
      showToast("Workspace data could not be cleared", "error");
    }
  };
  const signOut = async () => {
    try { await logout(); }
    finally { routerNavigate("/login", { replace: true }); }
  };

  return (
    <div className="app-shell min-h-screen text-slate-100">
      {sidebarOpen && <button aria-label="Close navigation" className="app-backdrop fixed inset-0 z-40 bg-black/65 backdrop-blur-sm lg:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside id="app-sidebar" aria-hidden={mobileViewport && !sidebarOpen} inert={mobileViewport && !sidebarOpen} className={`app-sidebar fixed inset-y-0 left-0 z-50 flex flex-col border-r p-5 transition-transform lg:translate-x-0 ${sidebarCollapsed ? "sidebar-collapsed w-[78px]" : "w-[278px]"} ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="mb-10 flex items-center justify-between">
          <a href="#dashboard" onClick={(event) => { event.preventDefault(); navigate("Dashboard"); }} className="flex items-center gap-3 text-inherit no-underline">
            <div className="brand-mark flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-300 text-[#03120c]"><ShieldCheck size={21} strokeWidth={2.4} /></div>
            <span className="brand-copy text-lg font-semibold tracking-tight">Brief<span className="text-emerald-300">Ready</span><small className="mt-0.5 block text-[9px] font-medium uppercase tracking-[.23em] text-slate-500">Intelligence workspace</small></span>
          </a>
          <button aria-label="Close navigation" className="sidebar-close mobile-only-close" onClick={() => setSidebarOpen(false)}><X size={19} /></button>
        </div>

        <button onClick={newBrief} title={sidebarCollapsed ? "New brief" : undefined} className="new-brief-button mb-9 flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-sm font-semibold">
          <span className="new-brief-label flex items-center gap-2.5"><Plus size={17} /><span className="new-brief-text">New brief</span></span>
        </button>

        <div className="sidebar-section-label mb-3 flex items-center justify-between px-2">
          <span className="eyebrow">Workspace</span><span className="text-[9px] font-mono text-slate-600">NAV / 04</span>
        </div>
        <nav className="sidebar-nav space-y-1.5" aria-label="Workspace navigation">
          {navItems.map(({ name, icon: Icon, number }) => (
            <button key={name} title={sidebarCollapsed ? name : undefined} aria-current={page === name ? "page" : undefined} onClick={() => navigate(name)} className="sidebar-link group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm">
              <span className="nav-indicator" />
              <Icon size={17} strokeWidth={1.8} />
              <span className="nav-label flex-1">{name}</span>
              <span className="nav-number font-mono text-[9px]">{number}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer flex-1" />
        <div className="system-status mb-4 rounded-xl px-3.5 py-3">
          <div className="mb-2 flex items-center justify-between"><span className="eyebrow">System status</span><span className={`status-orb ${backendStatus}`} /></div>
          <p className="text-xs font-medium text-slate-200">{backendStatus === "connected" ? "Analysis engine online" : backendStatus === "checking" ? "Connecting to engine" : "Engine unavailable"}</p>
          <p className="mt-1 text-[10px] text-slate-500">{backendStatus === "connected" ? "Secure API connection" : backendStatus === "checking" ? "Checking service health" : "Check backend connection"}</p>
        </div>
        <button className="workspace-identity flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left" onClick={() => setActiveMenu((current) => current === "profile" ? null : "profile")}>
          <div className="avatar-orbit grid h-9 w-9 place-items-center rounded-full text-xs font-semibold">{user?.full_name?.slice(0, 1)?.toUpperCase() || "U"}</div>
          <div className="workspace-copy min-w-0 flex-1"><p className="truncate text-xs font-medium text-slate-200">{user?.full_name || "Your workspace"}</p><p className="mt-0.5 text-[10px] text-slate-500">{user?.email || "Private account"}</p></div>
          <ChevronDown size={14} className="text-slate-600" />
        </button>
        <p className="sidebar-tagline mt-4 px-2 text-[9px] uppercase tracking-[.16em] text-slate-600">Turn vague ideas into clear briefs.</p>
      </aside>

      <main className={`app-main min-h-screen ${sidebarCollapsed ? "lg:ml-[78px]" : "lg:ml-[278px]"}`}>
        <header className="app-topbar sticky top-0 z-30 flex h-[68px] items-center justify-between px-5 md:px-8">
          <div className="flex items-center gap-3">
            <button aria-controls="app-sidebar" aria-label={mobileViewport ? (sidebarOpen ? "Close navigation" : "Open navigation") : (sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar")} aria-expanded={mobileViewport ? sidebarOpen : !sidebarCollapsed} className="mobile-menu" onClick={toggleNavigation}><Menu size={20} /></button>
            <div className="hidden h-7 w-px bg-white/10 sm:block" />
            <div><div className="eyebrow">BriefReady / Workspace</div><div className="mt-0.5 text-xs font-medium text-slate-200">{page}</div></div>
          </div>
          <div className="topbar-menu-area flex items-center gap-3 sm:gap-5" ref={menuAreaRef}>
            <div className="topbar-live hidden items-center gap-2.5 sm:flex"><span className={`status-orb ${backendStatus}`} /><span>{backendStatus === "connected" ? "INTELLIGENCE ONLINE" : backendStatus === "checking" ? "CONNECTING" : "SERVICE OFFLINE"}</span></div>
            <div className="topbar-divider hidden h-7 w-px sm:block" />
            <div className="topbar-menu-anchor"><button aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} aria-expanded={activeMenu === "notifications"} className="icon-button" onClick={() => setActiveMenu((current) => current === "notifications" ? null : "notifications")}><Bell size={17} strokeWidth={1.8} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? "9+" : unreadCount}</span>}</button>
              {activeMenu === "notifications" && <NotificationCenter notifications={notifications} unreadCount={unreadCount} onRead={markNotificationRead} onReadAll={markAllNotificationsRead} onClear={clearNotifications} onOpen={openNotification} onClose={() => setActiveMenu(null)} />}
            </div>
            <div className="topbar-menu-anchor"><button aria-label="Open workspace menu" aria-expanded={activeMenu === "profile"} className="topbar-avatar" onClick={() => setActiveMenu((current) => current === "profile" ? null : "profile")}>S<ChevronDown size={12} /></button>
              {activeMenu === "profile" && <ProfileMenu user={user} briefCount={briefs.length} notificationCount={notifications.length} onSettings={() => navigate("Settings")} onLogout={signOut} />}
            </div>
          </div>
        </header>

        <div className="app-content mx-auto max-w-[1240px] px-5 pb-10 pt-8 sm:px-7 md:px-10 md:pt-11">
          {page === "Dashboard" && <Dashboard
            request={request} analysis={analysis} answers={answers} questions={questions} resolved={resolved}
            loading={loading} error={error} savedNotice={savedNotice} refined={refined} autoSaveAnswers={preferences.autoSaveAnswers}
            onRequest={(value) => { updateWorkspace({ request: value, analysis: null, answers: {}, refined: "" }); setError(""); }}
            onExample={(value) => updateWorkspace({ request: value, analysis: null, answers: {}, refined: "" })}
            onAnalyze={analyze} onSave={saveBrief} onCopy={copyText} onAnswer={setAnswer}
            onGenerate={generateRefined}
          />}
          {page === "My Briefs" && <BriefsPage briefs={briefs} loading={briefsLoading} error={error} onOpen={openBrief} onDelete={deleteBrief} onRename={renameBrief} />}
          {page === "Templates" && <TemplatesPage onUse={useTemplate} />}
          {page === "Settings" && <SettingsPage preferences={preferences} updatePreferences={updatePreferences} briefCount={briefs.length} notificationCount={notifications.length} onClearData={clearWorkspaceData} systemReducedMotion={systemReducedMotion} user={user} onUpdateProfile={updateProfile} onChangePassword={changePassword} onDeleteAccount={deleteAccount} onLogout={signOut} />}
          <footer className="app-footer mt-16 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
            <span>BRIEFREADY <span className="text-slate-600">/</span> Turn vague ideas into clear briefs.</span>
            <span>DESIGNED FOR BETTER DECISIONS <span className="ml-2 text-emerald-400">●</span></span>
          </footer>
        </div>
      </main>
      {toast && <Toast toast={toast} onDismiss={() => setToast(null)} />}
    </div>
  );
}

function SectionHeading({ index, eyebrow, title, description, aside }) {
  return <div className="section-heading mb-6 flex flex-wrap items-end justify-between gap-4">
    <div><div className="mb-2 flex items-center gap-2.5"><span className="section-index">{index}</span><span className="eyebrow">{eyebrow}</span></div><h2>{title}</h2>{description && <p>{description}</p>}</div>
    {aside}
  </div>;
}

function Notice({ error, savedNotice }) {
  if (!error && !savedNotice) return null;
  return <div className={`notice-line ${error ? "notice-error" : "notice-success"}`} role={error ? "alert" : "status"}>
    {error ? <CircleHelp size={15} /> : <CheckCircle2 size={15} />}{error || savedNotice}
  </div>;
}

function NotificationCenter({ notifications, unreadCount, onRead, onReadAll, onClear, onOpen, onClose }) {
  return <section className="notification-popover" aria-label="Notification center">
    <div className="popover-heading"><div><span className="eyebrow">Activity / Local</span><h2>Notifications <span>{unreadCount ? `${unreadCount} new` : ""}</span></h2></div><button className="popover-close" aria-label="Close notifications" onClick={onClose}>×</button></div>
    {notifications.length > 0 && <div className="notification-actions"><button onClick={onReadAll} disabled={!unreadCount}><CheckCheck size={13} /> Mark all as read</button><button className="notification-clear" onClick={onClear}>Clear all</button></div>}
    {notifications.length ? <div className="notification-list">{notifications.map((item) => <article className={`notification-item ${item.read ? "is-read" : "is-unread"}`} key={item.id}>
      <span className={`notification-kind kind-${item.kind}`}><NotificationIcon kind={item.kind} /></span>
      <button className="notification-content" onClick={() => onOpen(item)}><span className="notification-title">{item.title}</span><span className="notification-message">{item.message}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></button>
      {!item.read && <button className="mark-read" aria-label={`Mark ${item.title} as read`} onClick={() => onRead(item.id)}><span /></button>}
    </article>)}</div> : <div className="notification-empty"><div><Bell size={19} /></div><h3>All clear.</h3><p>BriefReady events will appear here when they happen.</p></div>}
  </section>;
}

function NotificationIcon({ kind }) {
  if (kind === "analysis") return <ScanLine size={14} />;
  if (kind === "saved") return <Save size={14} />;
  if (kind === "answers") return <CheckCircle2 size={14} />;
  if (kind === "refined") return <BookOpenCheck size={14} />;
  if (kind === "copy") return <Copy size={14} />;
  return <CircleHelp size={14} />;
}

function ProfileMenu({ user, briefCount, notificationCount, onSettings, onLogout }) {
  const storageBytes = getApproximateStorageBytes();
  const storageLabel = storageBytes === null ? "Unavailable" : storageBytes < 1024 ? `${storageBytes} B` : `${(storageBytes / 1024).toFixed(1)} KB`;
  return <section className="profile-popover" aria-label="Workspace menu">
    <div className="profile-menu-title"><span className="avatar-orbit">{user?.full_name?.slice(0, 1)?.toUpperCase() || "U"}</span><div><b>{user?.full_name || "Your account"}</b><small>{user?.email}</small></div></div>
    <div className="profile-facts"><div><span>Saved briefs</span><b>{briefCount}</b></div><div><span>Local activity</span><b>{notificationCount} notifications</b></div><div><span>Approx. local backup</span><b>{storageLabel}</b></div></div>
    <button className="profile-settings" onClick={onSettings}><Settings size={14} /> Preferences <ArrowRight size={13} /></button>
    <button className="profile-settings mt-2" onClick={onLogout}><span>Sign out</span><ArrowRight size={13} /></button>
    <div className="profile-about"><Info size={13} /><span>BriefReady <b>v{APP_VERSION}</b><small>Turn vague ideas into clear briefs.</small></span></div>
  </section>;
}

function Dashboard({ request, analysis, answers, questions, resolved, loading, error, savedNotice, refined, autoSaveAnswers, onRequest, onExample, onAnalyze, onSave, onCopy, onAnswer, onGenerate }) {
  const stages = ["Reading client request", "Extracting requirements", "Identifying ambiguities", "Verifying supporting evidence", "Preparing project brief"];

  return <>
    <section className="dashboard-hero mb-9 grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_250px]">
      <div className="hero-copy">
        <div className="hero-kicker"><span className="kicker-spark"><Sparkles size={13} /></span> AI REQUIREMENT INTELLIGENCE <span className="kicker-rule" /></div>
        <h1>Turn vague ideas<br />into <span>clear briefs.</span></h1>
        <p>Bring the raw idea. Leave with the decisions, evidence, and open questions your team needs to build with confidence.</p>
        <div className="hero-trust"><span><ShieldCheck size={14} /> Evidence-first analysis</span><i /> <span><Activity size={14} /> Private by default</span></div>
      </div>
      <div className="intelligence-emblem" aria-hidden="true">
        <div className="emblem-orbit orbit-one" /><div className="emblem-orbit orbit-two" /><div className="emblem-orbit orbit-three" />
        <div className="emblem-core"><AudioLines size={31} strokeWidth={1.25} /></div>
        <span className="emblem-label label-top">BR / 01</span><span className="emblem-label label-bottom">CLARITY ENGINE</span>
      </div>
    </section>

    <section className="request-console glass-surface">
      <div className="console-header flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3"><div className="console-icon"><FileText size={18} /></div><div><div className="eyebrow">Input / 001</div><h2 className="mt-1 text-base font-semibold text-slate-100">Original client request</h2><p className="mt-1 text-xs text-slate-500">Keep the source intact. Every finding traces back to this context.</p></div></div>
        <button onClick={onSave} className="secondary-action"><Save size={15} /> Save workspace</button>
      </div>
      <div className={`request-field-wrap ${loading ? "is-scanning" : ""}`}>
        <textarea aria-label="Original client project request" value={request} onChange={(event) => onRequest(event.target.value)} maxLength={5000} placeholder="Describe the project as the client described it. Paste an email, a meeting note, or a rough idea..." />
        <span className="field-corner corner-tl" /><span className="field-corner corner-br" />
      </div>
      <div className="request-meta"><span><span className="source-lock" /> Source text stays yours</span><span className={request.length > 4800 ? "text-amber-300" : ""}>{request.length.toLocaleString()} <span className="text-slate-600">/ 5,000</span></span></div>
      <div className="console-bottom flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="example-row"><span className="eyebrow">Start with a signal</span><div className="mt-2 flex flex-wrap gap-2">{examples.map((example, index) => <button key={example} onClick={() => onExample(example)} className="example-chip"><span>0{index + 1}</span> {index === 0 ? "Commerce" : index === 1 ? "Portfolio" : "Education"}</button>)}</div></div>
        <button onClick={onAnalyze} disabled={!request.trim() || loading} className="analyze-button">
          {loading ? <><span className="button-scanner" /><span>Reading signal</span><span className="button-ellipsis">···</span></> : <><Sparkles size={16} /><span>Analyse request</span><ArrowRight size={16} /></>}
        </button>
      </div>
    </section>

    <Notice error={error} savedNotice={savedNotice} />

    {loading && <section className="scanner-panel mt-7" aria-live="polite">
      <div className="scanner-visual"><div className="scanner-ring ring-a" /><div className="scanner-ring ring-b" /><div className="scanner-sweep" /><ScanLine size={26} strokeWidth={1.35} /></div>
      <div className="scanner-copy"><div className="eyebrow text-emerald-300">ANALYSIS IN PROGRESS</div><h3>Inspecting the request signal<span className="loading-dots" /></h3><p>The backend is working through these checks. Individual step completion is not reported by the service.</p>
        <ol className="scanner-stages">{stages.map((stage, index) => <li key={stage}><span>{String(index + 1).padStart(2, "0")}</span>{stage}</li>)}</ol>
      </div>
    </section>}

    {analysis && <AnalysisWorkspace analysis={analysis} questions={questions} answers={answers} resolved={resolved} refined={refined} autoSaveAnswers={autoSaveAnswers} onCopy={onCopy} onAnswer={onAnswer} onGenerate={onGenerate} onSave={onSave} />}
  </>;
}

function AnalysisWorkspace({ analysis, questions, answers, resolved, refined, autoSaveAnswers, onCopy, onAnswer, onGenerate, onSave }) {
  const confirmed = analysis.confirmed_requirements;
  const unclear = analysis.unclear_requirements;
  const missing = analysis.missing_information;
  const deliverables = analysis.deliverables_checklist;
  const mapped = analysis.completeness.mapped_requirements ?? 0;
  const total = analysis.completeness.total_confirmed_requirements ?? confirmed.length;
  const coverage = total ? Math.round((mapped / total) * 100) : 100;
  const validation = analysis.validation;

  return <div className="analysis-workspace" aria-live="polite">
    <div className="analysis-ready-bar"><span className="ready-check"><Check size={13} /></span><span><b>Analysis complete</b><small>Source checked · semantic review complete</small></span><span className="ready-code">RESULT / VERIFIED</span></div>
    <SectionHeading index="02" eyebrow="Analysis / Evidence map" title="What the request contains" description="Separate what is stated from what still needs a decision." aside={<button className="secondary-action" onClick={() => onCopy(JSON.stringify(analysis, null, 2), "Analysis")}><Copy size={14} /> Copy analysis</button>} />

    <EvidenceMap confirmed={confirmed.length} unclear={unclear.length} missing={missing.length} deliverables={deliverables.length} mapped={mapped} total={total} coverage={coverage} />

    <div className="result-grid mt-6 grid gap-4 lg:grid-cols-2">
      <ResultPanel title="Confirmed requirements" eyebrow="SUPPORTED BY SOURCE" code="A / CONFIRMED" tone="confirmed" icon={ShieldCheck} items={confirmed} />
      <ResultPanel title="Unclear requirements" eyebrow="NEEDS DEFINITION" code="B / AMBIGUOUS" tone="unclear" icon={CircleHelp} items={unclear} />
      <ResultPanel title="Missing information" eyebrow="OPEN DECISIONS" code="C / UNSPECIFIED" tone="missing" icon={ArrowDownRight} items={missing} />
      <ResultPanel title="Deliverables checklist" eyebrow="PROJECT OUTPUTS" code="D / DELIVERABLE" tone="deliverable" icon={ClipboardCheck} items={deliverables} />
    </div>

    <ValidationStrip
      validation={validation}
      completeness={analysis.completeness}
      mapped={mapped}
      total={total}
      coverage={coverage}
    />

    {!!questions.length && <ClarificationWorkspace questions={questions} answers={answers} resolved={resolved} autoSaveAnswers={autoSaveAnswers} onAnswer={onAnswer} onGenerate={onGenerate} onSave={onSave} refined={refined} onCopy={onCopy} />}
  </div>;
}

function EvidenceMap({ confirmed, unclear, missing, deliverables, mapped, total, coverage }) {
  const nodes = [
    { name: "Source request", count: "01", tone: "source" },
    { name: "Confirmed", count: String(confirmed).padStart(2, "0"), tone: "confirmed" },
    { name: "Unclear", count: String(unclear).padStart(2, "0"), tone: "unclear" },
    { name: "Missing", count: String(missing).padStart(2, "0"), tone: "missing" },
    { name: "Deliverables", count: String(deliverables).padStart(2, "0"), tone: "deliverable" },
  ];
  return <section className="evidence-map glass-surface" aria-label="Analysis categories and requirement coverage">
    <div className="map-heading"><div><span className="eyebrow">Request topology</span><h3>One source. Four perspectives.</h3></div><span className="map-note"><span /> All categories derived from this request</span></div>
    <div className="map-flow">{nodes.map((node, index) => <div className="map-flow-part" key={node.tone}>
      <div className={`map-node node-${node.tone}`}><div className="map-node-top"><span>{node.name}</span><span className="map-node-count">{node.count}</span></div><div className="map-node-line"><span /></div><small>{index === 0 ? "Original evidence" : index === 1 ? "Explicit statements" : index === 2 ? "Scope ambiguity" : index === 3 ? "Unspecified decisions" : "Supported outputs"}</small></div>
      {index < nodes.length - 1 && <div className="map-connector" aria-hidden="true"><span /></div>}
    </div>)}</div>
    <div className="map-coverage"><div className="coverage-label"><Gauge size={15} /><span>Requirement coverage</span><b>{total ? `${mapped} / ${total} mapped` : "No confirmed requirements"}</b></div><div className="coverage-track"><span style={{ width: `${coverage}%` }} /></div><span className="coverage-percent">{coverage}%</span></div>
  </section>;
}

function ResultPanel({ title, eyebrow, code, tone, icon: Icon, items }) {
  return <section className={`result-panel result-${tone}`}>
    <div className="result-panel-head"><span className="result-icon"><Icon size={17} strokeWidth={1.7} /></span><div className="min-w-0 flex-1"><span className="eyebrow">{eyebrow}</span><h3>{title}</h3></div><span className="result-count">{String(items.length).padStart(2, "0")}</span></div>
    <div className="result-panel-body">{items.length ? items.map((item, index) => {
      const description = typeof item === "string" ? item : item.description || item.topic || "Requirement details unavailable";
      return <article className="result-item" key={`${tone}-${index}`}><span className="result-item-index">{String(index + 1).padStart(2, "0")}</span><div className="min-w-0 flex-1"><p>{description}</p>{item && typeof item === "object" && item.source_quote && <blockquote><span>CLIENT EVIDENCE</span>“{item.source_quote}”</blockquote>}{item && typeof item === "object" && item.evidence_status && <span className={`evidence-status evidence-${item.evidence_status}`}>{item.evidence_status.replaceAll("_", " ")}</span>}{item && typeof item === "object" && item.validation_explanation && <p className="item-detail">{item.validation_explanation}</p>}{item && typeof item === "object" && item.ambiguity && <p className="item-detail">{item.ambiguity}</p>}{item && typeof item === "object" && item.reason && <p className="item-detail">{item.reason}</p>}{item && typeof item === "object" && item.priority && <span className={`priority-chip priority-${item.priority}`}>{item.priority} priority</span>}{item && typeof item === "object" && item.clarification_question && <p className="item-question"><CircleHelp size={13} /> {item.clarification_question}</p>}</div></article>;
    }) : <div className="result-empty"><span><Check size={15} /></span><p>No items identified in this category.</p></div>}</div>
    <div className="result-panel-foot"><span>{code}</span><span>{items.length} {items.length === 1 ? "item" : "items"}</span></div>
  </section>;
}


function ValidationStrip({ validation, completeness, mapped, total, coverage }) {
  const [showCoverage, setShowCoverage] = useState(false);

  const details = completeness?.coverage_details ?? [];
  const partial = completeness?.partially_mapped_requirements ?? 0;
  const unmapped = completeness?.unmapped_requirements?.length ?? 0;

  const stats = [
    { label: "Evidence validated", value: validation.confirmed_validated ?? 0, icon: FileCheck2 },
    { label: "Ambiguities found", value: validation.unclear_validated ?? 0, icon: CircleHelp },
    { label: "Items rejected", value: validation.semantic_rejected ?? 0, icon: ShieldCheck },
    { label: "Contradictions", value: validation.contradictions?.length ?? 0, icon: CircleHelp },
  ];

  return (
    <>
      <section className="validation-strip mt-6">
        <div className="validation-heading">
          <div>
            <span className="eyebrow">Verification / Integrity</span>
            <h3>Evidence validation</h3>
          </div>
          <span className="validation-seal"><ShieldCheck size={14} /> SEMANTIC AUDIT</span>
        </div>

        <div className="validation-stats">
          {stats.map(({ label, value, icon: Icon }) => (
            <div className="validation-stat" key={label}>
              <Icon size={15} />
              <span>{label}</span>
              <b><CountUp value={value} /></b>
            </div>
          ))}
        </div>

        {!!validation.contradictions?.length && (
          <div className="contradiction-list" role="status">
            <b>Conflicting requirements need a decision</b>
            {validation.contradictions.map((item, index) => (
              <p key={index}>{item.reason}</p>
            ))}
          </div>
        )}

        <div className="validation-coverage">
          <span>Confirmed requirements mapped to deliverables</span>
          <div>
            <div className="validation-track">
              <span style={{ width: `${coverage}%` }} />
            </div>
            <b>{mapped}/{total}</b>
          </div>
          <div className="coverage-summary">
            <span>Complete: {mapped}</span>
            <span>Partial: {partial}</span>
            <span>Unmapped: {unmapped}</span>
          </div>
        </div>
      </section>

      {!!details.length && (
        <section className="coverage-details glass-surface mt-4">
          <button
            type="button"
            className="coverage-toggle"
            aria-expanded={showCoverage}
            onClick={() => setShowCoverage(value => !value)}
          >
            <span>
              <span className="eyebrow">Requirement-level audit</span>
              <strong>Coverage breakdown ({details.length})</strong>
            </span>
            <span>{showCoverage ? "Hide details −" : "View details +"}</span>
          </button>

          {showCoverage && (
            <div className="coverage-detail-list">
              {details.map((item, index) => (
                <article className="coverage-detail-item" key={`${index}-${item.requirement}`}>
                  <div className="coverage-detail-heading">
                    <span>REQUIREMENT {String(index + 1).padStart(2, "0")}</span>
                    <span className={`coverage-status status-${item.status}`}>
                      {item.status}
                    </span>
                  </div>

                  <h4>{item.requirement}</h4>

                  {item.source_quote && (
                    <blockquote>
                      <span>CLIENT EVIDENCE</span>
                      “{item.source_quote}”
                    </blockquote>
                  )}

                  {!!item.covered_components?.length && (
                    <div className="coverage-component">
                      <b>Covered components</b>
                      <ul>
                        {item.covered_components.map((component, i) => (
                          <li key={i}>{component}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!!item.missing_components?.length && (
                    <div className="coverage-component">
                      <b>Missing components</b>
                      <ul>
                        {item.missing_components.map((component, i) => (
                          <li key={i}>{component}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!!item.matched_deliverables?.length && (
                    <div className="coverage-component">
                      <b>Matched deliverables</b>
                      <ul>
                        {item.matched_deliverables.map((deliverable, i) => (
                          <li key={i}>
                            {typeof deliverable === "string"
                              ? deliverable
                              : deliverable.description || JSON.stringify(deliverable)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {item.reason && <p className="coverage-reason">{item.reason}</p>}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}


function CountUp({ value }) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const frame = requestAnimationFrame(() => setCurrent(target));
      return () => cancelAnimationFrame(frame);
    }
    const started = performance.now();
    const duration = 480;
    let frame;
    const update = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      setCurrent(Math.round(target * (1 - ((1 - progress) ** 3))));
      if (progress < 1) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return String(current).padStart(2, "0");
}

function ClarificationWorkspace({ questions, answers, resolved, autoSaveAnswers, onAnswer, onGenerate, onSave, refined, onCopy }) {
  const percent = questions.length ? Math.round((resolved / questions.length) * 100) : 100;
  const [savedQuestion, setSavedQuestion] = useState("");
  const answerChanged = (id, value) => {
    onAnswer(id, value);
    setSavedQuestion(id);
    window.setTimeout(() => setSavedQuestion((current) => current === id ? "" : current), 1100);
  };
  const copy = (text) => onCopy(text, "Prompt");

  return <section className="clarification-workspace mt-7" aria-labelledby="clarification-heading">
    <div className="clarification-top"><div><div className="flex items-center gap-2"><span className="section-index">03</span><span className="eyebrow">Collaboration / Resolve</span></div><h2 id="clarification-heading">Close the open loops.</h2><p>Answers are your clarifications. They stay separate from client evidence.</p></div>
      <div className="progress-orbit" aria-label={`${percent}% of questions resolved`}><svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" /><circle className="progress-ring" cx="36" cy="36" r="30" style={{ strokeDasharray: `${(percent / 100) * 188.5} 188.5` }} /></svg><span><b>{percent}</b><small>%</small></span></div>
    </div>
    <div className="clarification-progress"><div className="progress-copy"><span><b>{String(resolved).padStart(2, "0")}</b> resolved</span><i /><span><b>{String(questions.length - resolved).padStart(2, "0")}</b> pending</span><span className="progress-total">of {String(questions.length).padStart(2, "0")} decisions</span></div><div className="progress-track"><span style={{ width: `${percent}%` }} /></div></div>
    <div className="question-list">{questions.map((question, index) => {
      const done = isResolved(answers[question.id]);
      const options = optionsFor(question);
      return <article className={`question-row ${done ? "question-resolved" : ""}`} key={question.id}>
        <div className="question-index">{done ? <Check size={15} /> : String(index + 1).padStart(2, "0")}</div>
        <div className="question-content"><div className="question-meta"><span>{question.category}</span>{question.priority && <span className="priority-chip">{question.priority} priority</span>}{done && <span className="resolved-chip">RESOLVED</span>}</div><h3>{question.text}</h3>{question.detail && <p>{question.detail}</p>}
          {options.length > 0 && <div className="answer-options">{options.map((option) => <button key={option} aria-pressed={answers[question.id] === option} className={answers[question.id] === option ? "option-selected" : ""} onClick={() => answerChanged(question.id, option)}>{answers[question.id] === option && <Check size={12} />}{option}</button>)}</div>}
          <label className="answer-editor"><span>{answers[question.id] ? "Your answer · edit anytime" : "Your clarification"}</span><textarea value={answers[question.id] || ""} onChange={(event) => answerChanged(question.id, event.target.value)} rows={2} placeholder="Add a decision or type a custom answer..." /></label>
        </div>
        <div className={`answer-feedback ${done ? "feedback-done" : ""}`} aria-live="polite">{savedQuestion === question.id ? autoSaveAnswers ? <><CheckCircle2 size={14} /> Autosaved</> : <><CheckCircle2 size={14} /> In memory</> : done ? autoSaveAnswers ? <><CheckCircle2 size={14} /> Saved locally</> : <><CircleHelp size={14} /> Save brief to keep</> : <><CircleHelp size={14} /> Awaiting input</>}</div>
      </article>;
    })}</div>
    <div className="clarification-actions"><div><button className="primary-action" onClick={onGenerate}><Sparkles size={15} /> Generate refined brief <ArrowRight size={15} /></button><button className="secondary-action" onClick={onSave}><Save size={14} /> Save brief</button></div><span>Unanswered questions remain open in the brief.</span></div>
    {refined && <RefinedDocument content={refined} onCopy={copy} />}
  </section>;
}

function RefinedDocument({ content, onCopy }) {
  const lines = content.split("\n");
  const title = lines.find((line) => line.startsWith("# "))?.slice(2) || "Project implementation prompt";
  const sections = [];
  let current = null;
  for (const line of lines) {
    if (line.startsWith("## ")) {
      current = { heading: line.slice(3), items: [] };
      sections.push(current);
    } else if (current && line.trim()) {
      current.items.push(line.replace(/^[-*]\s+/, ""));
    }
  }
  const structured = sections.length > 0;
  const mainSections = sections.filter((section) => !section.heading.startsWith("Pending Decisions"));
  const pendingSection = sections.find((section) => section.heading.startsWith("Pending Decisions"));
  return <section className="refined-document" aria-label="Generated refined project brief">
    <div className="document-topline"><span><BookOpenCheck size={15} /> REFINED PROMPT / READY</span><button className="document-copy" onClick={() => onCopy(content)}><Copy size={15} /> Copy Prompt</button></div>
    <div className="document-paper"><div className="document-watermark">BR</div><div className="document-heading"><span>BRIEFREADY · PROJECT DEFINITION</span><h3>{title}</h3><p>Consolidated instructions · Source distinctions preserved</p></div>
      {structured ? <div className="document-content">{mainSections.map((section, index) => <section className="document-section" key={`${section.heading}-${index}`}><h4>{section.heading}</h4>{section.items.map((item, itemIndex) => <p key={`${item.slice(0, 24)}-${itemIndex}`}>{item}</p>)}</section>)}</div> : <pre className="document-legacy">{content}</pre>}
      <div className="document-end"><span><ShieldCheck size={13} /> CLIENT SOURCE AND OWNER DECISIONS KEPT DISTINCT</span><span>BR / REF-01</span></div>
    </div>
    {pendingSection && <aside className="pending-document"><div><CircleHelp size={16} /><h4>Pending Decisions</h4></div><p>These items remain open and are not included as confirmed instructions.</p><ul>{pendingSection.items.map((item, index) => <li key={`${item.slice(0, 24)}-${index}`}>{item}</li>)}</ul></aside>}
  </section>;
}

function PageIntro({ code, eyebrow, title, description, aside }) {
  return <div className="page-intro"><div><div className="mb-3 flex items-center gap-2.5"><span className="section-index">{code}</span><span className="eyebrow">{eyebrow}</span></div><h1>{title}</h1><p>{description}</p></div>{aside}</div>;
}

function BriefsPage({ briefs, loading, error, onOpen, onDelete, onRename }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const visible = briefs.filter((brief) => {
    const matches = `${brief.title || ""} ${brief.request || ""}`.toLowerCase().includes(query.toLowerCase());
    const statusMatches = filter === "all" || (filter === "analyzed" ? Boolean(brief.analysis) : !brief.analysis);
    return matches && statusMatches;
  });
  return <section className="secondary-page">
    <PageIntro code="02" eyebrow="Archive / Local" title="Your brief library." description="Private working documents, kept on this device and ready when you are." aside={<span className="archive-count"><FileText size={16} /> {String(briefs.length).padStart(2, "0")} SAVED</span>} />
    {error && <Notice error={error} />}
    <div className="brief-library-tools"><label className="brief-search"><span className="sr-only">Search saved briefs</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search briefs…" /></label><select aria-label="Filter saved briefs" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All briefs</option><option value="analyzed">Analyzed</option><option value="draft">Drafts</option></select></div>
    {loading ? <div className="empty-library"><p>Loading your private briefs…</p></div> : visible.length ? <div className="brief-library">{visible.map((brief, index) => <article className="brief-row" key={brief.id} style={{ "--row-index": index }}>
      <span className="brief-row-number">{String(index + 1).padStart(2, "0")}</span><div className="brief-row-main"><div className="brief-row-tags"><span>{brief.analysis ? "ANALYSED" : "DRAFT"}</span><i />Updated {brief.updatedAt ? new Date(brief.updatedAt).toLocaleString() : "DATE UNAVAILABLE"} · Created {brief.created_at ? new Date(brief.created_at).toLocaleDateString() : "—"}</div><h2>{brief.title || "Untitled brief"}</h2><p>{brief.request || "No source request"}</p><div className="brief-row-stats"><span><ShieldCheck size={13} /> {(brief.analysis?.confirmed_requirements || []).length} confirmed</span><span><CircleHelp size={13} /> {(brief.analysis?.unclear_requirements || []).length + (brief.analysis?.missing_information || []).length} open questions</span><span><CheckCircle2 size={13} /> {Object.values(brief.answers || {}).filter(isResolved).length} resolved</span></div></div><div className="brief-row-actions"><button className="brief-open" onClick={() => onOpen(brief)}>Open brief <ArrowRight size={15} /></button><button aria-label={`Rename ${brief.title || "saved brief"}`} className="brief-delete" onClick={() => { const value = window.prompt("Rename brief", brief.title || "Untitled brief"); if (value !== null) onRename(brief, value); }}><Pencil size={15} /></button><button aria-label={`Delete ${brief.title || "saved brief"}`} className="brief-delete" onClick={() => onDelete(brief.id)}><Trash2 size={15} /></button></div>
    </article>)}</div> : briefs.length ? <div className="empty-library"><h2>No matching briefs.</h2><p>Try another search or filter.</p></div> : <EmptyLibrary />}
  </section>;
}

function EmptyLibrary() {
  return <div className="empty-library"><div className="empty-symbol"><span /><span /><span /><FileText size={28} /></div><span className="eyebrow">No saved intelligence</span><h2>Your next clear brief starts here.</h2><p>Save a workspace to keep its original request, analysis, clarifications, and refined document together.</p></div>;
}

function TemplatesPage({ onUse }) {
  return <section className="secondary-page">
    <PageIntro code="03" eyebrow="Launchpad / Patterns" title="Start with a signal." description="Use a project pattern to get moving, then make it specific to the client." aside={<span className="archive-count"><ClipboardList size={16} /> {String(templates.length).padStart(2, "0")} PATTERNS</span>} />
    <div className="template-grid">{templates.map((template, index) => <article className="template-card" key={template.name} style={{ "--card-index": index }}><div className="template-card-top"><span className="template-number">PATTERN / {String(index + 1).padStart(2, "0")}</span><span className="template-mark"><Sparkles size={15} /></span></div><div className="template-art" aria-hidden="true"><div className="template-art-orbit" /><div className="template-art-core"><span>{template.name.slice(0, 1)}</span></div><i /><i /><i /></div><div className="template-copy"><span className="eyebrow">PROJECT STARTER</span><h2>{template.name}</h2><p>{template.description}</p></div><button onClick={() => onUse(template)} className="template-use">Load into workspace <ArrowRight size={15} /></button></article>)}</div>
  </section>;
}

function SettingsPage({ preferences, updatePreferences, briefCount, notificationCount, onClearData, systemReducedMotion }) {
  const storageBytes = getApproximateStorageBytes();
  const storageText = storageBytes === null ? "Unavailable" : storageBytes < 1024 ? `${storageBytes} B` : `${(storageBytes / 1024).toFixed(1)} KB`;
  const updateEventPreference = (key, value) => updatePreferences({ notificationEvents: { ...preferences.notificationEvents, [key]: value } });
  const notificationOptions = [
    ["analysis", "Analysis completed"], ["saved", "Brief saved"],
    ["answers", "Clarification answers updated"], ["refined", "Refined brief generated"],
    ["copy", "Clipboard copy"], ["errors", "Analysis or copy errors"],
  ];
  return <section className="secondary-page settings-page">
    <PageIntro code="04" eyebrow="Preferences / Personalize" title="Make it yours." description="A considered workspace that adapts to your eyes, workflow, and privacy preferences." />
    <div className="settings-section-head"><span className="settings-section-number">01</span><div><h2>Appearance</h2><p>Set the atmosphere and reading scale for your workspace.</p></div></div>
    <section className="settings-group">
      <SettingLabel title="Theme" detail="System follows your operating system appearance." icon={preferences.theme === "light" ? Sun : preferences.theme === "dark" ? Moon : Monitor} />
      <div className="theme-choices">{[["system", "System", Monitor], ["dark", "Dark", Moon], ["light", "Light", Sun]].map(([value, label, Icon]) => <button key={value} aria-pressed={preferences.theme === value} className={`theme-choice ${preferences.theme === value ? "selected" : ""}`} onClick={() => updatePreferences({ theme: value })}><span className={`theme-preview preview-${value}`}><i /><i /><i /></span><span className="theme-choice-label"><Icon size={12} />{label}</span>{preferences.theme === value && <Check size={13} />}</button>)}</div>
      <div className="settings-divider" />
      <SettingLabel title="Accent colour" detail="Used for primary actions, focus, and active states." icon={Palette} />
      <div className="accent-choices" role="group" aria-label="Accent colour">{[["emerald", "Emerald", "#42d9a0"], ["cyan", "Glacier", "#55c9e8"], ["violet", "Iris", "#aa91ff"], ["amber", "Solar", "#f0b85d"]].map(([value, label, color]) => <button key={value} aria-label={`${label} accent colour`} aria-pressed={preferences.accent === value} className={`accent-choice ${preferences.accent === value ? "selected" : ""}`} onClick={() => updatePreferences({ accent: value })}><span style={{ "--swatch": color }} />{label}{preferences.accent === value && <Check size={12} />}</button>)}</div>
      <div className="settings-divider" />
      <SettingLabel title="Font size" detail="Changes the reading scale throughout the application." icon={Type} />
      <SegmentedControl label="Font size" value={preferences.fontSize} options={[["small", "Small"], ["medium", "Medium"], ["large", "Large"]]} onChange={(value) => updatePreferences({ fontSize: value })} />
      <div className="settings-divider" />
      <SettingLabel title="Interface density" detail="Choose more breathing room or a tighter work surface." icon={LayoutDashboard} />
      <SegmentedControl label="Interface density" value={preferences.density} options={[["comfortable", "Comfortable"], ["compact", "Compact"]]} onChange={(value) => updatePreferences({ density: value })} />
    </section>

    <div className="settings-section-head"><span className="settings-section-number">02</span><div><h2>Accessibility</h2><p>Reduce motion and tune contrast and legibility.</p></div></div>
    <section className="settings-group settings-controls">
      <PreferenceToggle title="Reduce motion" description={preferences.reduceMotion === null ? `Following system preference (${systemReducedMotion ? "on" : "off"}).` : "Reduce interface animation and movement."} checked={preferences.reduceMotion ?? systemReducedMotion} onChange={(checked) => updatePreferences({ reduceMotion: checked })} />
      <PreferenceToggle title="Increased contrast" description="Strengthen text, borders, and control contrast." checked={preferences.highContrast} onChange={(checked) => updatePreferences({ highContrast: checked })} />
      <PreferenceToggle title="Larger text" description="Increase interface text for easier reading." checked={preferences.largerText} onChange={(checked) => updatePreferences({ largerText: checked })} />
      <div className="keyboard-guidance"><div><span className="eyebrow">KEYBOARD NAVIGATION</span><p>Use Tab and Shift+Tab to move between controls, Enter or Space to activate, and Escape to close menus.</p></div><kbd>Tab</kbd><kbd>↵</kbd><kbd>Esc</kbd></div>
    </section>

    <div className="settings-section-head"><span className="settings-section-number">03</span><div><h2>Workspace behaviour</h2><p>Choose how BriefReady keeps and protects your work.</p></div></div>
    <section className="settings-group settings-controls">
      <PreferenceToggle title="Confirm before deleting a brief" description="Show a confirmation dialog before a saved brief is removed." checked={preferences.confirmDelete} onChange={(checked) => updatePreferences({ confirmDelete: checked })} />
      <PreferenceToggle title="Auto-save clarification answers" description="Save answers to this browser as you edit them. Turn off to keep edits in memory until you save the brief." checked={preferences.autoSaveAnswers} onChange={(checked) => updatePreferences({ autoSaveAnswers: checked })} />
      <div className="preference-row"><div><b>Default landing page</b><p>Open this section when BriefReady starts.</p></div><select aria-label="Default landing page" value={preferences.defaultLandingPage} onChange={(event) => updatePreferences({ defaultLandingPage: event.target.value })}>{navItems.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></div>
    </section>

    <div className="settings-section-head"><span className="settings-section-number">04</span><div><h2>Notifications</h2><p>Only real BriefReady events are recorded. Choose which ones to keep.</p></div></div>
    <section className="settings-group settings-controls notification-preferences">
      <PreferenceToggle title="Notification center" description="Record enabled events in the top-bar notification center." checked={preferences.notificationsEnabled} onChange={(checked) => updatePreferences({ notificationsEnabled: checked })} />
      <div className={`notification-preference-grid ${preferences.notificationsEnabled ? "" : "preferences-disabled"}`}>{notificationOptions.map(([key, title]) => <PreferenceToggle key={key} title={title} checked={preferences.notificationEvents[key]} onChange={(checked) => updateEventPreference(key, checked)} disabled={!preferences.notificationsEnabled} compact />)}</div>
    </section>

    <div className="settings-section-head"><span className="settings-section-number">05</span><div><h2>Data and storage</h2><p>Review local usage and remove only BriefReady workspace data.</p></div></div>
    <section className="settings-group data-settings">
      <div className="storage-stat-grid"><StorageStat label="Saved briefs" value={briefCount} /><StorageStat label="Notifications" value={notificationCount} /><StorageStat label="Approx. localStorage" value={storageText} /></div>
      <div className="clear-data-row"><div><b>Clear workspace data</b><p>Removes saved briefs, the current workspace, and notifications. Preferences and unrelated browser data remain.</p></div><button onClick={onClearData}><Trash2 size={14} /> Clear data</button></div>
    </section>
  </section>;
}

function SettingLabel({ title, detail, icon: Icon }) {
  return <div className="setting-label"><span className="setting-icon"><Icon size={15} /></span><div><b>{title}</b><p>{detail}</p></div></div>;
}

function SegmentedControl({ label, value, options, onChange }) {
  return <div className="segmented-control" role="group" aria-label={label}>{options.map(([option, title]) => <button key={option} aria-pressed={value === option} className={value === option ? "selected" : ""} onClick={() => onChange(option)}>{title}</button>)}</div>;
}

function PreferenceToggle({ title, description, checked, onChange, disabled = false, compact = false }) {
  return <label className={`preference-row ${compact ? "preference-compact" : ""} ${disabled ? "preference-disabled" : ""}`}><span className="preference-copy"><b>{title}</b>{description && <p>{description}</p>}</span><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /><span className="switch-track" aria-hidden="true"><i /></span></label>;
}

function StorageStat({ label, value }) {
  return <div className="storage-stat"><span>{label}</span><b>{value}</b></div>;
}

function Toast({ toast, onDismiss }) {
  return <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite"><span>{toast.tone === "error" ? <CircleHelp size={15} /> : <CheckCircle2 size={15} />}</span><b>{toast.message}</b><button aria-label="Dismiss notification" onClick={onDismiss}><X size={14} /></button></div>;
}

export default WorkspaceApp;
