"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Boxes,
  Camera,
  Check,
  CheckCircle2,
  Code2,
  Compass,
  Container,
  Database,
  DownloadCloud,
  Eye,
  EyeOff,
  FileText,
  Film,
  Flame,
  Gauge,
  GitBranch,
  Globe,
  GripVertical,
  Home,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Moon,
  Network,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  Terminal,
  Tv,
  Wallet,
  Wrench,
} from "lucide-react";
import type {
  DashboardPayload,
  ServiceIconName,
  UpdaterStack,
  WidgetId,
  WidgetSpan,
} from "@/lib/types";
import { BuildLogModal } from "./BuildLogModal";
import {
  SemaphoreTaskModal,
  type SemaphoreModalTarget,
} from "./SemaphoreTaskModal";
import { SettingsDrawer, type SettingsTab } from "./SettingsDrawer";
import { SuiteBar } from "./SuiteBar";
import { TopologyView } from "./TopologyView";

const DEFAULT_WIDGET_ORDER_CLIENT: WidgetId[] = [
  "briefing",
  "budget",
  "garage",
  "travel",
  "merchant",
  "services",
  "proxmox",
  "adguard",
  "docker",
  "vpn",
  "jellyfin",
  "ops",
];

const WIDGET_META: Record<WidgetId, { label: string; defaultSpan: WidgetSpan }> = {
  briefing: { label: "Daily Briefing", defaultSpan: "full" },
  budget: { label: "Budget", defaultSpan: "third" },
  garage: { label: "GarageLog", defaultSpan: "third" },
  travel: { label: "PinAtlas", defaultSpan: "third" },
  merchant: { label: "Untitled Merchant", defaultSpan: "full" },
  services: { label: "Homelab Services", defaultSpan: "full" },
  proxmox: { label: "Proxmox VE", defaultSpan: "third" },
  adguard: { label: "AdGuard Home", defaultSpan: "third" },
  docker: { label: "Docker Containers", defaultSpan: "third" },
  vpn: { label: "Downloads & VPN", defaultSpan: "half" },
  jellyfin: { label: "Jellyfin Media", defaultSpan: "half" },
  ops: { label: "Security & Ops", defaultSpan: "full" },
};

const SPAN_CYCLE: WidgetSpan[] = ["third", "half", "full"];
const SPAN_LABELS: Record<WidgetSpan, string> = {
  third: "1/3",
  half: "1/2",
  full: "Full",
};

function formatMoney(value: number | null | undefined, symbol = "$"): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const neg = value < 0 ? "-" : "";
  return `${neg}${symbol}${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCompactMoney(value: number, symbol = "$"): string {
  const neg = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `${neg}${symbol}${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 10_000) {
    return `${neg}${symbol}${(abs / 1_000).toFixed(1)}k`;
  }
  return formatMoney(value, symbol);
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n >= 100 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "0 B/s";
  return `${formatBytes(bytesPerSec)}/s`;
}

function formatUptime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function formatDistance(km: number, unit: "mi" | "km"): string {
  const val = unit === "mi" ? km * 0.621371 : km;
  return `${Math.round(val).toLocaleString("en-US")} ${unit}`;
}

function getHostnameLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  } catch {
    return url;
  }
}

function renderServiceIcon(name: ServiceIconName) {
  switch (name) {
    case "home":
      return <Home size={16} />;
    case "tv":
      return <Tv size={16} />;
    case "camera":
      return <Camera size={16} />;
    case "boxes":
      return <Boxes size={16} />;
    case "server":
      return <Server size={16} />;
    case "shield":
      return <Shield size={16} />;
    case "wrench":
      return <Wrench size={16} />;
    case "wallet":
      return <Wallet size={16} />;
    case "compass":
      return <Compass size={16} />;
    case "terminal":
      return <Terminal size={16} />;
    case "database":
      return <Database size={16} />;
    default:
      return <Globe size={16} />;
  }
}

function meterTone(pct: number, warnAt: number): "" | "warn" | "danger" {
  if (pct >= Math.min(95, warnAt + 10)) return "danger";
  if (pct >= warnAt) return "warn";
  return "";
}

function semaphoreStatusDot(
  status: string | null | undefined
): "ok" | "warn" | "danger" | "muted" {
  const s = (status || "").toLowerCase();
  if (s === "success") return "ok";
  if (s === "error") return "danger";
  if (s === "running" || s === "waiting" || s === "stopped") return "warn";
  return "muted";
}

function formatShortTimestamp(
  iso: string | null | undefined,
  refIso?: string
): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const refMs = refIso ? new Date(refIso).getTime() : d.getTime();
  const diffMs = Number.isFinite(refMs) ? refMs - d.getTime() : 0;
  const mins = Math.floor(diffMs / 60000);
  if (mins >= 0 && mins < 1) return "just now";
  if (mins >= 1 && mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs >= 1 && hrs < 24) return `${hrs}h ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function DashboardApp({
  initialData,
}: {
  initialData: DashboardPayload;
}) {
  const [data, setData] = useState<DashboardPayload>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [privacyBlur, setPrivacyBlur] = useState<boolean>(
    initialData.settings.defaultPrivacyBlur
  );

  const [activeView, setActiveView] = useState<"overview" | "topology">("overview");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("apps");
  const [dockerFilter, setDockerFilter] = useState<"all" | "running" | "issues">("all");
  const [rebuildingStack, setRebuildingStack] = useState<UpdaterStack | null>(null);
  const [semaphoreModal, setSemaphoreModal] = useState<SemaphoreModalTarget | null>(null);
  const [qbitActionBusy, setQbitActionBusy] = useState<string | null>(null);
  const [qbitActionError, setQbitActionError] = useState<string | null>(null);

  const [editLayout, setEditLayout] = useState(false);
  const [widgetOrder, setWidgetOrder] = useState<WidgetId[]>(
    initialData.settings.widgetOrder?.length
      ? initialData.settings.widgetOrder
      : DEFAULT_WIDGET_ORDER_CLIENT
  );
  const [widgetSpans, setWidgetSpans] = useState<
    Partial<Record<WidgetId, WidgetSpan>>
  >(initialData.settings.widgetSpans || {});
  const [draggingWidget, setDraggingWidget] = useState<WidgetId | null>(null);
  const [dragOverWidget, setDragOverWidget] = useState<WidgetId | null>(null);
  const [layoutSaveState, setLayoutSaveState] = useState<
    "idle" | "saving" | "saved"
  >("idle");

  // Sync saved theme, privacy preference & URL hash view from browser after hydration
  useEffect(() => {
    const mq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;

    const syncPrefs = () => {
      const storedTheme = window.localStorage.getItem("dash_theme");
      if (storedTheme === "dark" || storedTheme === "light") {
        setTheme(storedTheme);
      } else if (mq) {
        setTheme(mq.matches ? "dark" : "light");
      }
      const savedPrivacy = window.localStorage.getItem("dash_privacy_blur");
      if (savedPrivacy === "1" || savedPrivacy === "0") {
        setPrivacyBlur(savedPrivacy === "1");
      }
      if (window.location.hash === "#topology") {
        setActiveView("topology");
      }
    };
    const onSystemThemeChange = (e: MediaQueryListEvent) => {
      const storedTheme = window.localStorage.getItem("dash_theme");
      if (storedTheme !== "dark" && storedTheme !== "light") {
        setTheme(e.matches ? "dark" : "light");
      }
    };
    const onHash = () => {
      setActiveView(window.location.hash === "#topology" ? "topology" : "overview");
    };
    const frame = window.requestAnimationFrame(syncPrefs);
    window.addEventListener("hashchange", onHash);
    mq?.addEventListener("change", onSystemThemeChange);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHash);
      mq?.removeEventListener("change", onSystemThemeChange);
    };
  }, []);

  function switchView(next: "overview" | "topology") {
    setActiveView(next);
    if (next !== "overview") {
      setEditLayout(false);
    }
    const nextHash = next === "topology" ? "#topology" : "";
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash || window.location.pathname);
    }
  }

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    const osTheme =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    if (next === osTheme) {
      window.localStorage.removeItem("dash_theme");
    } else {
      window.localStorage.setItem("dash_theme", next);
    }
  }

  function togglePrivacy() {
    setPrivacyBlur((prev) => {
      const next = !prev;
      window.localStorage.setItem("dash_privacy_blur", next ? "1" : "0");
      return next;
    });
  }

  const fetchDashboard = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    try {
      const res = await fetch(
        forceRefresh ? "/api/dashboard?refresh=1" : "/api/dashboard",
        { cache: "no-store" }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const payload = (await res.json()) as DashboardPayload;
      setData(payload);
      if (payload.settings.widgetOrder?.length) {
        setWidgetOrder(payload.settings.widgetOrder);
      }
      setWidgetSpans(payload.settings.widgetSpans || {});
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load dashboard"
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  async function persistLayout(
    nextOrder: WidgetId[],
    nextSpans: Partial<Record<WidgetId, WidgetSpan>>,
    reset = false
  ) {
    setLayoutSaveState("saving");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          reset
            ? { resetWidgetLayout: true }
            : { widgetOrder: nextOrder, widgetSpans: nextSpans }
        ),
      });
      if (res.ok) {
        setLayoutSaveState("saved");
      } else {
        setLayoutSaveState("idle");
      }
    } catch {
      setLayoutSaveState("idle");
    }
  }

  function isWidgetVisible(id: WidgetId): boolean {
    if (id === "merchant") return data.settings.merchantEnabled;
    if (id === "vpn") return data.settings.vpnEnabled;
    if (id === "jellyfin") return data.settings.jellyfinEnabled;
    return true;
  }

  function getWidgetSpan(id: WidgetId): WidgetSpan {
    return widgetSpans[id] || WIDGET_META[id].defaultSpan;
  }

  function reorderWidget(fromId: WidgetId, toId: WidgetId) {
    if (fromId === toId) return;
    const fromIdx = widgetOrder.indexOf(fromId);
    const toIdx = widgetOrder.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...widgetOrder];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setWidgetOrder(next);
    void persistLayout(next, widgetSpans);
  }

  function moveWidget(id: WidgetId, direction: -1 | 1) {
    const visible = widgetOrder.filter(isWidgetVisible);
    const visIdx = visible.indexOf(id);
    const targetVisIdx = visIdx + direction;
    if (visIdx === -1 || targetVisIdx < 0 || targetVisIdx >= visible.length) {
      return;
    }
    const targetId = visible[targetVisIdx];
    reorderWidget(id, targetId);
  }

  function cycleWidgetSpan(id: WidgetId) {
    const cur = getWidgetSpan(id);
    const nextSpan = SPAN_CYCLE[(SPAN_CYCLE.indexOf(cur) + 1) % SPAN_CYCLE.length];
    const nextSpans: Partial<Record<WidgetId, WidgetSpan>> = {
      ...widgetSpans,
      [id]: nextSpan,
    };
    setWidgetSpans(nextSpans);
    void persistLayout(widgetOrder, nextSpans);
  }

  function resetLayout() {
    const nextOrder = [...DEFAULT_WIDGET_ORDER_CLIENT];
    const nextSpans: Partial<Record<WidgetId, WidgetSpan>> = {};
    setWidgetOrder(nextOrder);
    setWidgetSpans(nextSpans);
    void persistLayout(nextOrder, nextSpans, true);
  }

  async function runQbitAction(
    action: "pause_all" | "resume_all" | "toggle_alt_speed"
  ) {
    setQbitActionBusy(action);
    setQbitActionError(null);
    try {
      const res = await fetch("/api/qbit/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !body.ok) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      await fetchDashboard(true);
    } catch (err) {
      setQbitActionError(
        err instanceof Error ? err.message : "qBittorrent action failed"
      );
    } finally {
      setQbitActionBusy(null);
    }
  }

  // Auto-refresh interval
  useEffect(() => {
    const sec = data.settings.refreshIntervalSec ?? 60;
    const id = window.setInterval(() => {
      void fetchDashboard(false);
    }, Math.max(15, sec) * 1000);
    return () => window.clearInterval(id);
  }, [data.settings.refreshIntervalSec, fetchDashboard]);

  const now = new Date();
  const hour = now.getHours();
  const greetingPart =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const greetingLine = `${greetingPart} · ${now.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  })}`;

  const syncTimeStr = data.generatedAt
    ? new Date(data.generatedAt).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  function openSettings(tab: SettingsTab) {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }

  const suiteUrls = {
    dash: data.settings.dashPublicUrl || "https://dash.home.arpa",
    budget: data.settings.budgetPublicUrl || "https://budget.home.arpa",
    garage: data.settings.garagePublicUrl || "https://garage.home.arpa",
    travel: data.settings.travelPublicUrl || "https://travel.home.arpa",
    ops: data.settings.semaphorePublicUrl || "https://ops.home.arpa",
  };

  const budgetMod = data?.apps.budget;
  const garageMod = data?.apps.garage;
  const travelMod = data?.apps.travel;
  const merchantMod = data?.merchant;
  const pveMod = data?.infra.proxmox;
  const agMod = data?.infra.adguard;
  const dockerMod = data?.infra.docker;
  const updaterMod = data?.infra.updater;
  const semaphoreMod = data?.infra.semaphore;
  const vpnMod = data?.infra.vpn;
  const jellyfinMod = data?.infra.jellyfin;

  const updaterStacks = updaterMod?.data?.stacks || [];
  function findStackForName(name: string): UpdaterStack | null {
    const lower = name.toLowerCase();
    const exact = updaterStacks.find((s) => s.name.toLowerCase() === lower);
    if (exact) return exact;
    // Handle compose-prefixed container names like "wyze-bridge-1" or "hello-nginx-1"
    return (
      updaterStacks.find(
        (s) =>
          lower.startsWith(`${s.name.toLowerCase()}-`) ||
          lower.startsWith(`${s.name.toLowerCase()}_`)
      ) || null
    );
  }

  const budgetStack = findStackForName("budget");
  const garageStack = findStackForName("garage");
  const travelStack = findStackForName("travel");

  const allContainers = dockerMod.data?.containers || [];
  const filteredContainers =
    dockerFilter === "running"
      ? allContainers.filter((c) => c.state === "running")
      : dockerFilter === "issues"
        ? allContainers.filter(
            (c) => c.state !== "running" || c.health === "unhealthy"
          )
        : allContainers;

  const connectedAppsCount = [budgetMod, garageMod, travelMod].filter(
    (m) => m?.state === "ok"
  ).length;

  return (
    <div className="dash-shell">
      <SuiteBar urls={suiteUrls} />

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-wrap">
            <div className="brand-mark" aria-hidden="true">
              <LayoutDashboard size={19} />
            </div>
            <div>
              <div className="brand-title-row">
                <h1 className="brand-title">{data?.settings.title || "HomeHub"}</h1>
                <span className="brand-greeting">{greetingLine}</span>
              </div>
            </div>
          </div>

          <div className="view-switcher" role="tablist" aria-label="Dashboard view">
            <button
              id="view-overview-btn"
              type="button"
              role="tab"
              aria-selected={activeView === "overview"}
              className={`view-switch-btn ${activeView === "overview" ? "active" : ""}`}
              onClick={() => switchView("overview")}
            >
              <LayoutDashboard size={14} />
              Overview
            </button>
            <button
              id="view-topology-btn"
              type="button"
              role="tab"
              aria-selected={activeView === "topology"}
              className={`view-switch-btn ${activeView === "topology" ? "active" : ""}`}
              onClick={() => switchView("topology")}
            >
              <Network size={14} />
              Topology
            </button>
          </div>

          <div className="topbar-controls">
            {syncTimeStr && (
              <span className="sync-stamp" title="Last refreshed">
                Synced {syncTimeStr}
              </span>
            )}

            <button
              id="privacy-toggle-btn"
              type="button"
              className={`btn ${privacyBlur ? "btn-active-pill" : ""}`}
              onClick={togglePrivacy}
              title={
                privacyBlur
                  ? "Financial numbers blurred — click to reveal"
                  : "Hide financial numbers"
              }
            >
              {privacyBlur ? <EyeOff size={14} /> : <Eye size={14} />}
              {privacyBlur ? "Private" : "Visible"}
            </button>

            {activeView === "overview" && (
              <button
                id="edit-layout-btn"
                type="button"
                className={`btn ${editLayout ? "btn-active-pill" : ""}`}
                onClick={() => {
                  setEditLayout((prev) => !prev);
                  setLayoutSaveState("idle");
                }}
                title={
                  editLayout
                    ? "Finish editing dashboard layout"
                    : "Reorder or resize dashboard widgets"
                }
              >
                {editLayout ? <Check size={14} /> : <LayoutGrid size={14} />}
                {editLayout ? "Done" : "Layout"}
              </button>
            )}

            <button
              id="refresh-dash-btn"
              type="button"
              className="btn"
              disabled={refreshing}
              onClick={() => void fetchDashboard(true)}
              title="Refresh all integrations now"
            >
              <RefreshCw size={14} className={refreshing ? "spin" : ""} />
              Refresh
            </button>

            <button
              id="theme-toggle-btn"
              type="button"
              className="btn btn-icon"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
              title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            >
              {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            <button
              id="open-settings-btn"
              type="button"
              className="btn btn-primary"
              onClick={() => openSettings("apps")}
            >
              <Settings size={14} />
              Settings
            </button>
          </div>
        </div>
      </header>

      <main className={`dash-main ${activeView === "topology" ? "dash-main-wide" : ""}`}>
        {loadError && (
          <div className="module-notice error">
            <div className="module-notice-title">Unable to load dashboard</div>
            <div className="module-notice-desc">{loadError}</div>
          </div>
        )}

        {activeView === "topology" ? (
          <TopologyView
            data={data}
            onSelectRebuild={(stack) => setRebuildingStack(stack)}
            onOpenSettings={openSettings}
          />
        ) : (() => {
          const renderWidget = (id: WidgetId): React.ReactNode => {
            switch (id) {
              case "briefing":
                return data.attention.length === 0 ? (
                  <div className="briefing-nominal">
                    <div className="briefing-nominal-left">
                      <CheckCircle2 size={17} />
                      <span>All clear — nothing needs your attention right now</span>
                    </div>
                    <div className="briefing-nominal-meta mono">
                      <span>{connectedAppsCount}/3 apps synced</span>
                      {pveMod?.state === "ok" && pveMod.data && (
                        <span>
                          PVE {pveMod.data.runningGuests}/{pveMod.data.totalGuests} guests
                        </span>
                      )}
                      {dockerMod?.state === "ok" && dockerMod.data && (
                        <span>
                          Docker {dockerMod.data.running}/{dockerMod.data.total} up
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="briefing-card">
                    <div className="briefing-header">
                      <div className="briefing-header-title">
                        <AlertTriangle
                          size={15}
                          style={{ color: "var(--status-warn)" }}
                        />
                        <span>Daily Briefing · Needs Attention</span>
                        <span className="pill pill-warn">
                          {data.attention.length} item
                          {data.attention.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <span className="mono" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                        {connectedAppsCount}/3 apps synced
                      </span>
                    </div>
                    <div className="briefing-list">
                      {data.attention.map((item) => (
                        <a
                          key={item.id}
                          href={item.href || "#"}
                          className="attention-row"
                        >
                          <span className={`attention-dot ${item.severity}`} />
                          <div className="attention-body">
                            <div className="attention-top">
                              <span className="attention-source">
                                {item.sourceLabel}
                              </span>
                            </div>
                            <div className="attention-title">{item.title}</div>
                            <div className="attention-detail">{item.detail}</div>
                          </div>
                          <ArrowUpRight
                            size={14}
                            style={{ color: "var(--ink-muted)", flexShrink: 0 }}
                          />
                        </a>
                      ))}
                    </div>
                  </div>
                );
              case "budget":
                return (
                  <article className="card">
                    <div className="card-head">
                      <div className="card-title-group">
                        <div className="app-badge budget">
                          <Wallet size={17} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="card-title">Budget</h3>
                          <div className="card-sub">
                            {budgetMod?.data
                              ? budgetMod.data.currentPeriod.label
                              : "Cash Flow & Net Worth"}
                          </div>
                        </div>
                      </div>
                      <div className="card-head-actions">
                        {budgetStack && (
                          <button
                            type="button"
                            className="rebuild-btn"
                            onClick={() => setRebuildingStack(budgetStack)}
                            title="Pull latest code & rebuild Budget"
                          >
                            <DownloadCloud size={12} />
                            Update
                          </button>
                        )}
                        <a href={suiteUrls.budget} className="card-open-link">
                          Open <ArrowUpRight size={13} />
                        </a>
                      </div>
                    </div>

                    {budgetMod?.state === "ok" && budgetMod.data ? (
                      <>
                        {(() => {
                          const b = budgetMod.data;
                          const p = b.currentPeriod;
                          const sym = b.currencySymbol || "$";
                          const primaryVal =
                            p.realSafeToSpend !== null
                              ? p.realSafeToSpend
                              : p.projectedEndingBalance;
                          const primaryLabel =
                            p.realSafeToSpend !== null
                              ? "Safe to Spend"
                              : "Projected Rollover";
                          const cushion =
                            p.realSafeToSpend !== null
                              ? p.realCushionStatus
                              : p.cushionStatus;
                          const pillClass =
                            cushion === "overdraft"
                              ? "pill-danger"
                              : cushion === "low"
                                ? "pill-warn"
                                : cushion === "healthy"
                                  ? "pill-ok"
                                  : "pill-neutral";
                          const pillText =
                            cushion === "overdraft"
                              ? "Overdraft Risk"
                              : cushion === "low"
                                ? "Low Buffer"
                                : cushion === "healthy"
                                  ? "Healthy"
                                  : "No Balance Set";

                          return (
                            <>
                              <div className="kpi-row">
                                <div>
                                  <div className="kpi-label">{primaryLabel}</div>
                                  <div
                                    className={`kpi-value ${privacyBlur ? "privacy-blur" : ""}`}
                                  >
                                    {formatMoney(primaryVal, sym)}
                                  </div>
                                </div>
                                <span className={`pill ${pillClass}`}>
                                  {pillText}
                                </span>
                              </div>

                              <div className="stat-strip">
                                <div className="stat-tile">
                                  <div className="stat-tile-label">
                                    Unpaid Bills ({p.unpaidCount}/{p.billCount})
                                  </div>
                                  <div
                                    className={`stat-tile-value ${privacyBlur ? "privacy-blur" : ""}`}
                                  >
                                    {formatMoney(p.remainingUnpaidExpenses, sym)}
                                  </div>
                                </div>
                                <div className="stat-tile">
                                  <div className="stat-tile-label">
                                    Net Worth ({b.netWorth.accountCount} accts)
                                  </div>
                                  <div
                                    className={`stat-tile-value ${privacyBlur ? "privacy-blur" : ""}`}
                                  >
                                    {formatCompactMoney(b.netWorth.netWorth, sym)}
                                  </div>
                                </div>
                              </div>

                              {p.upcomingUnpaid.length > 0 ? (
                                <div className="mini-list">
                                  {p.upcomingUnpaid.slice(0, 3).map((bill) => (
                                    <div key={bill.id} className="mini-row">
                                      <div className="mini-row-left">
                                        <span className="mini-row-title">
                                          {bill.name}
                                        </span>
                                        {bill.dueDay && (
                                          <span className="mini-row-sub">
                                            Due {bill.dueDay}
                                            {bill.autopay ? " · Auto" : ""}
                                          </span>
                                        )}
                                      </div>
                                      <span
                                        className={`mini-row-right ${privacyBlur ? "privacy-blur" : ""}`}
                                      >
                                        {formatMoney(bill.amount, sym)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="card-footer-note">
                                  <span>All bills paid for {p.label}</span>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </>
                    ) : (
                      <div
                        className={`module-notice ${budgetMod?.state === "error" ? "error" : ""}`}
                      >
                        <div className="module-notice-title">
                          {budgetMod?.state === "unconfigured"
                            ? "Budget not connected"
                            : "Unable to sync Budget"}
                        </div>
                        <div className="module-notice-desc">
                          {budgetMod?.error ||
                            "Configure Budget's internal URL in Settings."}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openSettings("apps")}
                        >
                          Configure Budget
                        </button>
                      </div>
                    )}
                  </article>
                );
              case "garage":
                return (
                  <article className="card">
                    <div className="card-head">
                      <div className="card-title-group">
                        <div className="app-badge garage">
                          <Wrench size={17} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="card-title">GarageLog</h3>
                          <div className="card-sub">
                            {garageMod?.data
                              ? `${garageMod.data.vehicleCount} vehicle${garageMod.data.vehicleCount === 1 ? "" : "s"} · ${garageMod.data.recordCount} logs`
                              : "Vehicle Service Logbook"}
                          </div>
                        </div>
                      </div>
                      <div className="card-head-actions">
                        {garageStack && (
                          <button
                            type="button"
                            className="rebuild-btn"
                            onClick={() => setRebuildingStack(garageStack)}
                            title="Pull latest code & rebuild GarageLog"
                          >
                            <DownloadCloud size={12} />
                            Update
                          </button>
                        )}
                        <a href={suiteUrls.garage} className="card-open-link">
                          Open <ArrowUpRight size={13} />
                        </a>
                      </div>
                    </div>

                    {garageMod?.state === "ok" && garageMod.data ? (
                      <>
                        {(() => {
                          const g = garageMod.data;
                          const allGood =
                            g.overdueCount === 0 && g.dueSoonCount === 0;
                          return (
                            <>
                              <div className="kpi-row">
                                <div>
                                  <div className="kpi-label">Service Alerts</div>
                                  <div className="kpi-value">
                                    {g.overdueCount + g.dueSoonCount}
                                    <span className="kpi-unit">open</span>
                                  </div>
                                </div>
                                {allGood ? (
                                  <span className="pill pill-ok">All Caught Up</span>
                                ) : (
                                  <div style={{ display: "flex", gap: 6 }}>
                                    {g.overdueCount > 0 && (
                                      <span className="pill pill-danger">
                                        {g.overdueCount} overdue
                                      </span>
                                    )}
                                    {g.dueSoonCount > 0 && (
                                      <span className="pill pill-warn">
                                        {g.dueSoonCount} due soon
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {g.alerts.length > 0 ? (
                                <div className="mini-list">
                                  {g.alerts.slice(0, 3).map((al) => (
                                    <div key={al.id} className="mini-row">
                                      <div className="mini-row-left">
                                        <span
                                          className={`status-dot ${al.urgency === "overdue" ? "danger" : "warn"}`}
                                        />
                                        <div style={{ minWidth: 0 }}>
                                          <div className="mini-row-title">
                                            {al.title}
                                          </div>
                                          <div className="mini-row-sub">
                                            {al.vehicleName}
                                            {al.detail ? ` · ${al.detail}` : ""}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="stat-strip">
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Fleet Size</div>
                                    <div className="stat-tile-value">
                                      {g.vehicleCount}
                                    </div>
                                  </div>
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Total Logged</div>
                                    <div className="stat-tile-value">
                                      {formatCompactMoney(
                                        g.totalSpend,
                                        g.currencySymbol
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}

                              <div className="card-footer-note">
                                {g.recentService ? (
                                  <>
                                    <span
                                      style={{
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                      }}
                                    >
                                      Last: <strong>{g.recentService.vehicleName}</strong> ·{" "}
                                      {g.recentService.title}
                                    </span>
                                    <span className="mono" style={{ flexShrink: 0 }}>
                                      {g.recentService.serviceDate}
                                    </span>
                                  </>
                                ) : (
                                  <span>No maintenance records logged yet</span>
                                )}
                              </div>
                            </>
                          );
                        })()}
                      </>
                    ) : (
                      <div
                        className={`module-notice ${garageMod?.state === "error" ? "error" : ""}`}
                      >
                        <div className="module-notice-title">
                          {garageMod?.state === "unconfigured"
                            ? "GarageLog not connected"
                            : "Unable to sync GarageLog"}
                        </div>
                        <div className="module-notice-desc">
                          {garageMod?.error ||
                            "Configure GarageLog's internal URL in Settings."}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openSettings("apps")}
                        >
                          Configure GarageLog
                        </button>
                      </div>
                    )}
                  </article>
                );
              case "travel":
                return (
                  <article className="card">
                    <div className="card-head">
                      <div className="card-title-group">
                        <div className="app-badge travel">
                          <Compass size={17} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="card-title">
                            {travelMod?.data?.atlasTitle || "PinAtlas"}
                          </h3>
                          <div className="card-sub">World Travel Push-Pin Atlas</div>
                        </div>
                      </div>
                      <div className="card-head-actions">
                        {travelStack && (
                          <button
                            type="button"
                            className="rebuild-btn"
                            onClick={() => setRebuildingStack(travelStack)}
                            title="Pull latest code & rebuild PinAtlas"
                          >
                            <DownloadCloud size={12} />
                            Update
                          </button>
                        )}
                        <a href={suiteUrls.travel} className="card-open-link">
                          Open <ArrowUpRight size={13} />
                        </a>
                      </div>
                    </div>

                    {travelMod?.state === "ok" && travelMod.data ? (
                      <>
                        {(() => {
                          const t = travelMod.data;
                          return (
                            <>
                              <div className="kpi-row">
                                <div>
                                  <div className="kpi-label">Countries Visited</div>
                                  <div className="kpi-value">
                                    {t.countriesVisited}
                                    <span className="kpi-unit">
                                      / {t.worldTotalCountries}
                                    </span>
                                  </div>
                                </div>
                                <span className="pill pill-neutral mono">
                                  {t.worldPct}% world
                                </span>
                              </div>

                              <div className="meter-track">
                                <div
                                  className="meter-fill travel"
                                  style={{ width: `${Math.max(2, t.worldPct)}%` }}
                                />
                              </div>

                              <div className="stat-strip-3">
                                <div className="stat-tile">
                                  <div className="stat-tile-label">US States</div>
                                  <div className="stat-tile-value">
                                    {t.usStatesVisited}/{t.usStatesTotal}
                                  </div>
                                </div>
                                <div className="stat-tile">
                                  <div className="stat-tile-label">Trips</div>
                                  <div className="stat-tile-value">{t.tripCount}</div>
                                </div>
                                <div className="stat-tile">
                                  <div className="stat-tile-label">Airports</div>
                                  <div className="stat-tile-value">
                                    {t.airportCount}
                                  </div>
                                </div>
                              </div>

                              <div className="card-footer-note">
                                {t.recentTrip ? (
                                  <>
                                    <span
                                      style={{
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                      }}
                                    >
                                      Latest: <strong>{t.recentTrip.name}</strong>
                                    </span>
                                    <span className="mono" style={{ flexShrink: 0 }}>
                                      {t.totalTripDistanceKm > 0
                                        ? formatDistance(
                                            t.totalTripDistanceKm,
                                            t.distanceUnit
                                          )
                                        : `${t.pinsWishlist} wishlist`}
                                    </span>
                                  </>
                                ) : (
                                  <span>
                                    {t.pinsVisited + t.pinsLived} places pinned ·{" "}
                                    {t.pinsWishlist} on wishlist
                                  </span>
                                )}
                              </div>
                            </>
                          );
                        })()}
                      </>
                    ) : (
                      <div
                        className={`module-notice ${travelMod?.state === "error" ? "error" : ""}`}
                      >
                        <div className="module-notice-title">
                          {travelMod?.state === "unconfigured"
                            ? "PinAtlas not connected"
                            : "Unable to sync PinAtlas"}
                        </div>
                        <div className="module-notice-desc">
                          {travelMod?.error ||
                            "Configure PinAtlas's internal URL in Settings."}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openSettings("apps")}
                        >
                          Configure PinAtlas
                        </button>
                      </div>
                    )}
                  </article>
                );
              case "merchant": {
                const m = merchantMod?.data;
                const merchantTitle = m?.name || data.settings.merchantName || "Untitled Merchant";
                const fbId = m?.firebaseProjectId || data.settings.merchantFirebaseProjectId.trim() || null;
                const fbBase = fbId
                  ? `https://console.firebase.google.com/project/${encodeURIComponent(fbId)}`
                  : "https://console.firebase.google.com";
                const storeProbe = m?.storeProbe || null;
                const appProbe = m?.appProbe || null;
                const deploy = m?.deploy || null;

                return (
                    <article className="card merchant-card" aria-label={merchantTitle}>
                      <div className="card-head">
                        <div className="card-title-group">
                          <div className="app-badge merchant">
                            <Store size={17} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <h3 className="card-title">{merchantTitle}</h3>
                            <div className="card-sub">
                              Firebase · eBay · Square · Poshmark Sync
                              {storeProbe?.url ? ` · ${getHostnameLabel(storeProbe.url)}` : ""}
                            </div>
                          </div>
                        </div>
                        <div className="card-head-actions">
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => openSettings("merchant")}
                            title="Configure Production Webstore"
                          >
                            <Settings size={13} />
                            Configure
                          </button>
                          {storeProbe ? (
                            <span
                              className={`pill ${storeProbe.reachability === "online" ? "pill-ok" : "pill-danger"} mono`}
                            >
                              {storeProbe.reachability === "online"
                                ? `Online${storeProbe.latencyMs !== null ? ` · ${storeProbe.latencyMs}ms` : ""}`
                                : "Offline"}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => openSettings("merchant")}
                            >
                              Set Live URL
                            </button>
                          )}
                          {storeProbe?.url && (
                            <a
                              href={storeProbe.url}
                              target="_blank"
                              rel="noreferrer"
                              className="card-open-link"
                            >
                              Storefront <ArrowUpRight size={13} />
                            </a>
                          )}
                          {appProbe?.url && (
                            <a
                              href={appProbe.url}
                              target="_blank"
                              rel="noreferrer"
                              className="card-open-link"
                            >
                              Sync App <ArrowUpRight size={13} />
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Live Uptime, Firebase Project & Deploy Strip */}
                      <div className="merchant-status-grid">
                        {/* Tile 1: Storefront Uptime */}
                        <div className="merchant-status-tile">
                          <div className="merchant-status-top">
                            <span className="stat-tile-label">Storefront Uptime</span>
                            <span
                              className={`status-dot ${
                                storeProbe
                                  ? storeProbe.reachability === "online"
                                    ? "ok"
                                    : "danger"
                                  : "muted"
                              }`}
                            />
                          </div>
                          {storeProbe ? (
                            <>
                              <div className="merchant-status-val mono">
                                {storeProbe.reachability === "online"
                                  ? `HTTP ${storeProbe.statusCode ?? 200} · ${storeProbe.latencyMs ?? 0}ms`
                                  : storeProbe.error || "Unreachable"}
                              </div>
                              <div className="mini-row-sub mono">
                                {getHostnameLabel(storeProbe.url)}
                              </div>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="merchant-inline-cta"
                              onClick={() => openSettings("merchant")}
                            >
                              Add storefront URL for live monitoring →
                            </button>
                          )}
                        </div>

                        {/* Tile 2: Sync App Probe OR Firebase Project */}
                        {appProbe ? (
                          <div className="merchant-status-tile">
                            <div className="merchant-status-top">
                              <span className="stat-tile-label">Sync App Uptime</span>
                              <span
                                className={`status-dot ${
                                  appProbe.reachability === "online" ? "ok" : "danger"
                                }`}
                              />
                            </div>
                            <div className="merchant-status-val mono">
                              {appProbe.reachability === "online"
                                ? `HTTP ${appProbe.statusCode ?? 200} · ${appProbe.latencyMs ?? 0}ms`
                                : appProbe.error || "Unreachable"}
                            </div>
                            <div className="mini-row-sub mono">
                              {getHostnameLabel(appProbe.url)}
                            </div>
                          </div>
                        ) : (
                          <div className="merchant-status-tile">
                            <div className="merchant-status-top">
                              <span className="stat-tile-label">Firebase Project</span>
                              <Flame size={13} style={{ color: "var(--status-warn)" }} />
                            </div>
                            {fbId ? (
                              <>
                                <div className="merchant-status-val mono">{fbId}</div>
                                <div className="mini-row-sub">
                                  Console deep-links active below
                                </div>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="merchant-inline-cta"
                                onClick={() => openSettings("merchant")}
                              >
                                Add Firebase Project ID to deep-link Console →
                              </button>
                            )}
                          </div>
                        )}

                        {/* Tile 3: Deploy / GitHub CI Status */}
                        <div className="merchant-status-tile">
                          <div className="merchant-status-top">
                            <span className="stat-tile-label">Deploy Status</span>
                            {deploy ? (
                              <span
                                className={`status-dot ${
                                  deploy.status === "success"
                                    ? "ok"
                                    : deploy.status === "failure"
                                      ? "danger"
                                      : deploy.status === "running"
                                        ? "warn"
                                        : "muted"
                                }`}
                              />
                            ) : (
                              <GitBranch size={13} style={{ color: "var(--ink-muted)" }} />
                            )}
                          </div>
                          {deploy ? (
                            <a
                              href={deploy.htmlUrl || `https://github.com/${deploy.repo}`}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-deploy-link"
                            >
                              <div className="merchant-status-val mono">
                                {deploy.error
                                  ? deploy.error
                                  : [
                                      deploy.workflowName || deploy.repo,
                                      deploy.commitSha,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                              </div>
                              <div className="mini-row-sub">
                                {deploy.commitMessage || deploy.repo}
                                {deploy.updatedAt
                                  ? ` · ${formatShortTimestamp(deploy.updatedAt, data.generatedAt)}`
                                  : ""}
                              </div>
                            </a>
                          ) : (
                            <button
                              type="button"
                              className="merchant-inline-cta"
                              onClick={() => openSettings("merchant")}
                            >
                              Link GitHub repo for live deploy status →
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Live Store Metrics & Channel Sync Health (from /api/summary) */}
                      {m?.liveStats ? (
                        (() => {
                          const live = m.liveStats;
                          const inv = live.inventory;
                          const ord = live.orders;
                          const sym = live.currencySymbol || "$";
                          const kpiTiles: Array<{
                            key: string;
                            label: string;
                            value: string;
                            sub?: string;
                            blur?: boolean;
                            tone?: "ok" | "warn" | "danger";
                          }> = [];

                          if (inv) {
                            const primaryInv = inv.activeCount ?? inv.totalItems;
                            if (primaryInv !== null && primaryInv !== undefined) {
                              const invSubs: string[] = [];
                              if (inv.totalItems !== null && inv.activeCount !== null && inv.totalItems !== inv.activeCount) {
                                invSubs.push(`${inv.totalItems} total`);
                              }
                              if (inv.draftCount !== null && inv.draftCount > 0) {
                                invSubs.push(`${inv.draftCount} draft`);
                              }
                              kpiTiles.push({
                                key: "inv-active",
                                label: inv.activeCount !== null ? "Active Inventory" : "Total Inventory",
                                value: primaryInv.toLocaleString("en-US"),
                                sub: invSubs.join(" · ") || undefined,
                              });
                            }
                            if (inv.unsyncedCount !== null && inv.unsyncedCount !== undefined) {
                              kpiTiles.push({
                                key: "inv-unsynced",
                                label: "Unsynced Items",
                                value: inv.unsyncedCount.toLocaleString("en-US"),
                                tone: inv.unsyncedCount > 0 ? "warn" : "ok",
                                sub:
                                  inv.lowStockCount !== null && inv.lowStockCount > 0
                                    ? `${inv.lowStockCount} low stock`
                                    : inv.unsyncedCount === 0
                                      ? "All channels in sync"
                                      : "Needs sync",
                              });
                            } else if (inv.lowStockCount !== null && inv.lowStockCount !== undefined) {
                              kpiTiles.push({
                                key: "inv-low",
                                label: "Low Stock",
                                value: inv.lowStockCount.toLocaleString("en-US"),
                                tone: inv.lowStockCount > 0 ? "warn" : "ok",
                                sub:
                                  inv.outOfStockCount !== null && inv.outOfStockCount > 0
                                    ? `${inv.outOfStockCount} out of stock`
                                    : undefined,
                              });
                            }
                          }

                          if (ord) {
                            if (ord.pendingFulfillment !== null && ord.pendingFulfillment !== undefined) {
                              kpiTiles.push({
                                key: "ord-open",
                                label: "Pending Fulfillment",
                                value: ord.pendingFulfillment.toLocaleString("en-US"),
                                tone: ord.pendingFulfillment > 0 ? "warn" : "ok",
                                sub:
                                  ord.todayCount !== null
                                    ? `${ord.todayCount} order${ord.todayCount === 1 ? "" : "s"} today`
                                    : undefined,
                              });
                            }
                            if (ord.mtdRevenue !== null && ord.mtdRevenue !== undefined) {
                              kpiTiles.push({
                                key: "ord-rev",
                                label: "MTD Sales",
                                value: formatCompactMoney(ord.mtdRevenue, sym),
                                blur: true,
                                sub:
                                  ord.mtdCount !== null
                                    ? `${ord.mtdCount} order${ord.mtdCount === 1 ? "" : "s"} MTD`
                                    : undefined,
                              });
                            } else if (ord.mtdCount !== null && ord.mtdCount !== undefined) {
                              kpiTiles.push({
                                key: "ord-mtd",
                                label: "MTD Orders",
                                value: ord.mtdCount.toLocaleString("en-US"),
                                sub:
                                  ord.todayCount !== null
                                    ? `${ord.todayCount} today`
                                    : undefined,
                              });
                            }
                          }

                          return (
                            <div className="merchant-live-block">
                              {kpiTiles.length > 0 && (
                                <div className="merchant-kpi-grid">
                                  {kpiTiles.map((tile) => (
                                    <div key={tile.key} className="stat-tile">
                                      <div className="stat-tile-label">{tile.label}</div>
                                      <div
                                        className={`stat-tile-value ${tile.blur && privacyBlur ? "privacy-blur" : ""}`}
                                        style={
                                          tile.tone === "warn"
                                            ? { color: "var(--status-warn)" }
                                            : tile.tone === "danger"
                                              ? { color: "var(--status-danger)" }
                                              : tile.tone === "ok"
                                                ? { color: "var(--status-ok)" }
                                                : undefined
                                        }
                                      >
                                        {tile.value}
                                      </div>
                                      {tile.sub && (
                                        <div className="mini-row-sub">{tile.sub}</div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {live.channels.length > 0 && (
                                <div className="merchant-channel-wrap">
                                  <div className="ops-subhead">
                                    <span>Channel Sync Health</span>
                                    {live.generatedAt && (
                                      <span className="mono">
                                        Updated {formatShortTimestamp(live.generatedAt, data.generatedAt)}
                                      </span>
                                    )}
                                  </div>
                                  <div className="merchant-channel-grid">
                                    {live.channels.map((ch) => {
                                      const dot =
                                        ch.status === "ok"
                                          ? "ok"
                                          : ch.status === "error" || ch.status === "disconnected"
                                            ? "danger"
                                            : "warn";
                                      const pillClass =
                                        ch.status === "ok"
                                          ? "pill-ok"
                                          : ch.status === "error" || ch.status === "disconnected"
                                            ? "pill-danger"
                                            : ch.status === "syncing"
                                              ? "pill-info"
                                              : "pill-warn";
                                      const pillLabel =
                                        ch.status === "ok"
                                          ? "Synced"
                                          : ch.status === "syncing"
                                            ? "Syncing"
                                            : ch.status === "warn"
                                              ? "Warning"
                                              : ch.status === "disconnected"
                                                ? "Disconnected"
                                                : "Error";
                                      return (
                                        <div key={ch.key} className="merchant-channel-card">
                                          <div className="merchant-status-top">
                                            <div className="mini-row-left">
                                              <span className={`status-dot ${dot}`} />
                                              <span className="mini-row-title">{ch.name}</span>
                                            </div>
                                            <span className={`pill ${pillClass}`}>{pillLabel}</span>
                                          </div>
                                          <div className="merchant-channel-meta mono">
                                            <span>
                                              {ch.listedCount !== null
                                                ? `${ch.listedCount.toLocaleString("en-US")} listed`
                                                : ch.detail || "Connected"}
                                            </span>
                                            <span>
                                              {ch.errorCount && ch.errorCount > 0
                                                ? `${ch.errorCount} err`
                                                : ch.pendingCount && ch.pendingCount > 0
                                                  ? `${ch.pendingCount} pending`
                                                  : ch.lastSyncAt
                                                    ? formatShortTimestamp(ch.lastSyncAt, data.generatedAt)
                                                    : ""}
                                            </span>
                                          </div>
                                          {ch.detail && ch.listedCount !== null && (
                                            <div className="mini-row-sub">{ch.detail}</div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()
                      ) : m?.liveStatsError ? (
                        <div className="module-notice error" style={{ padding: "11px 13px" }}>
                          <div className="module-notice-title">
                            Unable to sync live metrics from Summary API
                          </div>
                          <div className="module-notice-desc">{m.liveStatsError}</div>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openSettings("merchant")}
                          >
                            Check Summary API Settings
                          </button>
                        </div>
                      ) : (
                        <div className="merchant-summary-prompt">
                          <span className="field-hint">
                            Want live inventory counts, pending orders, and Square / eBay / Poshmark sync health here?
                          </span>
                          <button
                            type="button"
                            className="merchant-inline-cta"
                            onClick={() => openSettings("merchant")}
                          >
                            Connect read-only Summary API →
                          </button>
                        </div>
                      )}

                      {/* 3-Column Launchpad: Sales Channels | Developer Portals | Firebase Ops */}
                      <div className="merchant-links-grid">
                        {/* Column 1: Sales & Sync Channels */}
                        <div className="merchant-link-col">
                          <div className="ops-subhead">
                            <span>Sales &amp; Sync Channels</span>
                          </div>
                          <div className="merchant-link-list">
                            <a
                              href={data.settings.merchantSquareDashboardUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <ShoppingBag size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">Square Dashboard</div>
                                <div className="mini-row-sub">Catalog, POS &amp; orders</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>

                            <a
                              href={data.settings.merchantEbaySellerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <Store size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">eBay Seller Hub</div>
                                <div className="mini-row-sub">Listings, inventory &amp; orders</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>

                            <a
                              href={data.settings.merchantPoshmarkUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <Globe size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">Poshmark Closet</div>
                                <div className="mini-row-sub">Cross-listings &amp; sales</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>
                          </div>
                        </div>

                        {/* Column 2: Square & eBay Developer Portals */}
                        <div className="merchant-link-col">
                          <div className="ops-subhead">
                            <span>Square &amp; eBay Dev Portals</span>
                          </div>
                          <div className="merchant-link-list">
                            <a
                              href={data.settings.merchantSquareDevUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <KeyRound size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">Square Developer Console</div>
                                <div className="mini-row-sub">Apps, OAuth tokens &amp; webhooks</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>

                            <a
                              href="https://developer.squareup.com/explorer/square"
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <Code2 size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">Square API Explorer</div>
                                <div className="mini-row-sub">Catalog, Inventory &amp; Orders API</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>

                            <a
                              href={data.settings.merchantEbayDevUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <KeyRound size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">eBay Developer Portal</div>
                                <div className="mini-row-sub">Keysets, OAuth &amp; alerts</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>

                            <a
                              href="https://developer.ebay.com/develop/apis/restful-apis"
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <BookOpen size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">eBay REST API Docs</div>
                                <div className="mini-row-sub">Inventory &amp; Fulfillment APIs</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>
                          </div>
                        </div>

                        {/* Column 3: Firebase Hosting & Backend */}
                        <div className="merchant-link-col">
                          <div className="ops-subhead">
                            <span>Firebase Console</span>
                            {fbId && <span className="mono">{fbId}</span>}
                          </div>
                          <div className="merchant-link-list">
                            <a
                              href={fbId ? `${fbBase}/overview` : fbBase}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <Flame size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">Project Overview</div>
                                <div className="mini-row-sub">Firebase Console home</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>

                            <a
                              href={fbId ? `${fbBase}/hosting/sites` : fbBase}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <Globe size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">Hosting &amp; Domains</div>
                                <div className="mini-row-sub">Releases, SSL &amp; rollbacks</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>

                            <a
                              href={fbId ? `${fbBase}/firestore/databases/-default-/data` : fbBase}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <Database size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">Cloud Firestore</div>
                                <div className="mini-row-sub">Products, sync logs &amp; rules</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>

                            <a
                              href={fbId ? `${fbBase}/functions` : fbBase}
                              target="_blank"
                              rel="noreferrer"
                              className="merchant-link-row"
                            >
                              <div className="merchant-link-icon">
                                <Terminal size={14} />
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="mini-row-title">Functions &amp; Logs</div>
                                <div className="mini-row-sub">Sync jobs &amp; webhook logs</div>
                              </div>
                              <ArrowUpRight size={13} className="service-ext" />
                            </a>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                }
              case "services":
                return (
                  <article className="card" aria-label="Homelab Services">
                    <div className="card-head">
                      <div className="card-title-group">
                        <div className="app-badge infra">
                          <Globe size={17} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="card-title">Homelab Services</h3>
                          <div className="card-sub mono">
                            .home.arpa · {data.services.length} quick-launch links
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => openSettings("services")}
                      >
                        <Plus size={13} />
                        Manage
                      </button>
                    </div>

                    <div className="services-grid">
                      {data.services.map((svc) => {
                        const dotClass =
                          svc.reachability === "online"
                            ? "ok"
                            : svc.reachability === "offline"
                              ? "danger"
                              : "muted";
                        return (
                          <a
                            key={svc.id}
                            href={svc.url}
                            target="_blank"
                            rel="noreferrer"
                            className="service-tile"
                            title={
                              svc.reachability === "online" && svc.latencyMs !== null
                                ? `${svc.url} · Online (${svc.latencyMs}ms)`
                                : svc.reachability === "offline" && svc.checkError
                                  ? `${svc.url} · Offline (${svc.checkError})`
                                  : svc.url
                            }
                          >
                            <div className="service-icon-box">
                              {renderServiceIcon(svc.icon)}
                            </div>
                            <div className="service-body">
                              <div className="service-name-row">
                                <span className="service-name">{svc.name}</span>
                              </div>
                              <div className="service-sub">
                                {svc.subtitle || getHostnameLabel(svc.url)}
                              </div>
                            </div>
                            <div className="service-meta">
                              <span
                                className={`status-dot ${dotClass}`}
                                title={
                                  svc.reachability === "offline" && svc.checkError
                                    ? `Offline: ${svc.checkError}`
                                    : svc.reachability
                                }
                              />
                              <ArrowUpRight size={13} className="service-ext" />
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  </article>
                );
              case "proxmox":
                return (
                  <article className="card">
                    <div className="card-head">
                      <div className="card-title-group">
                        <div className="app-badge infra">
                          <Server size={17} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="card-title">Proxmox VE</h3>
                          <div className="card-sub mono">
                            {pveMod?.data
                              ? `${pveMod.data.node} · up ${formatUptime(pveMod.data.uptimeSec)}`
                              : getHostnameLabel(data.settings.proxmoxUrl)}
                          </div>
                        </div>
                      </div>
                      <a
                        href={data.settings.proxmoxUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="card-open-link"
                      >
                        Console <ArrowUpRight size={13} />
                      </a>
                    </div>

                    {pveMod?.state === "ok" && pveMod.data ? (
                      <>
                        {(() => {
                          const pve = pveMod.data;
                          return (
                            <>
                              <div className="meter-list">
                                <div className="meter-row">
                                  <div className="meter-head">
                                    <span className="meter-label">
                                      CPU {pve.cpuCores > 0 ? `(${pve.cpuCores} threads)` : ""}
                                    </span>
                                    <span className="meter-val">{pve.cpuPct}%</span>
                                  </div>
                                  <div className="meter-track">
                                    <div
                                      className={`meter-fill ${meterTone(pve.cpuPct, data.settings.cpuWarnPct)}`}
                                      style={{ width: `${Math.min(100, pve.cpuPct)}%` }}
                                    />
                                  </div>
                                </div>

                                <div className="meter-row">
                                  <div className="meter-head">
                                    <span className="meter-label">Memory</span>
                                    <span className="meter-val">
                                      {formatBytes(pve.memUsedBytes)} /{" "}
                                      {formatBytes(pve.memTotalBytes)} ({pve.memPct}%)
                                    </span>
                                  </div>
                                  <div className="meter-track">
                                    <div
                                      className={`meter-fill ${meterTone(pve.memPct, data.settings.ramWarnPct)}`}
                                      style={{ width: `${Math.min(100, pve.memPct)}%` }}
                                    />
                                  </div>
                                </div>

                                <div className="meter-row">
                                  <div className="meter-head">
                                    <span className="meter-label">Root SSD</span>
                                    <span className="meter-val">
                                      {formatBytes(pve.diskUsedBytes)} /{" "}
                                      {formatBytes(pve.diskTotalBytes)} ({pve.diskPct}%)
                                    </span>
                                  </div>
                                  <div className="meter-track">
                                    <div
                                      className={`meter-fill ${meterTone(pve.diskPct, data.settings.diskWarnPct)}`}
                                      style={{ width: `${Math.min(100, pve.diskPct)}%` }}
                                    />
                                  </div>
                                </div>
                              </div>

                              <div className="guest-list">
                                {pve.guests.map((g) => (
                                  <div key={`${g.type}-${g.vmid}`} className="guest-row">
                                    <div className="mini-row-left">
                                      <span
                                        className={`status-dot ${g.status === "running" ? "ok" : "warn"}`}
                                      />
                                      <span className="type-tag">
                                        {g.type === "lxc" ? "LXC" : "VM"} {g.vmid}
                                      </span>
                                      <span className="mini-row-title">{g.name}</span>
                                    </div>
                                    <span className="mini-row-right">
                                      {g.status === "running"
                                        ? `${g.cpuPct}% · ${formatBytes(g.memUsedBytes)}`
                                        : g.status}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </>
                          );
                        })()}
                      </>
                    ) : (
                      <div
                        className={`module-notice ${pveMod?.state === "error" ? "error" : ""}`}
                      >
                        <div className="module-notice-title">
                          {pveMod?.state === "unconfigured"
                            ? "Connect Proxmox VE"
                            : "Proxmox VE error"}
                        </div>
                        <div className="module-notice-desc">
                          {pveMod?.error ||
                            "Add a read-only PVEAuditor API token in Settings."}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openSettings("infra")}
                        >
                          Configure Proxmox
                        </button>
                      </div>
                    )}
                  </article>
                );
              case "adguard":
                return (
                  <article className="card">
                    <div className="card-head">
                      <div className="card-title-group">
                        <div className="app-badge infra">
                          <Shield size={17} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="card-title">AdGuard Home</h3>
                          <div className="card-sub mono">
                            {getHostnameLabel(data.settings.adguardUrl)}
                          </div>
                        </div>
                      </div>
                      {agMod?.state === "ok" && agMod.data ? (
                        <span
                          className={`pill ${agMod.data.protectionEnabled ? "pill-ok" : "pill-warn"}`}
                        >
                          {agMod.data.protectionEnabled ? "Protected" : "Paused"}
                        </span>
                      ) : (
                        <a
                          href="http://dns.home.arpa"
                          target="_blank"
                          rel="noreferrer"
                          className="card-open-link"
                        >
                          Open <ArrowUpRight size={13} />
                        </a>
                      )}
                    </div>

                    {agMod?.state === "ok" && agMod.data ? (
                      <>
                        {(() => {
                          const ag = agMod.data;
                          return (
                            <>
                              <div className="kpi-row">
                                <div>
                                  <div className="kpi-label">DNS Queries (24h)</div>
                                  <div className="kpi-value">
                                    {ag.dnsQueries.toLocaleString("en-US")}
                                  </div>
                                </div>
                              </div>

                              <div className="meter-row">
                                <div className="meter-head">
                                  <span className="meter-label">Blocked</span>
                                  <span className="meter-val">
                                    {ag.blockedFiltering.toLocaleString("en-US")} (
                                    {ag.blockedPct}%)
                                  </span>
                                </div>
                                <div className="meter-track">
                                  <div
                                    className="meter-fill"
                                    style={{
                                      width: `${Math.min(100, ag.blockedPct)}%`,
                                    }}
                                  />
                                </div>
                              </div>

                              <div className="stat-strip">
                                <div className="stat-tile">
                                  <div className="stat-tile-label">Avg Latency</div>
                                  <div className="stat-tile-value">
                                    {ag.avgProcessingMs} ms
                                  </div>
                                </div>
                                <div className="stat-tile">
                                  <div className="stat-tile-label">Version</div>
                                  <div className="stat-tile-value">
                                    {ag.version || "—"}
                                  </div>
                                </div>
                              </div>

                              <div className="card-footer-note">
                                <span>Split DNS: *.home.arpa</span>
                                <a
                                  href="http://dns.home.arpa"
                                  target="_blank"
                                  rel="noreferrer"
                                  className="card-open-link"
                                  style={{ padding: "2px 6px" }}
                                >
                                  Admin <ArrowUpRight size={12} />
                                </a>
                              </div>
                            </>
                          );
                        })()}
                      </>
                    ) : (
                      <div
                        className={`module-notice ${agMod?.state === "error" ? "error" : ""}`}
                      >
                        <div className="module-notice-title">
                          {agMod?.state === "unconfigured"
                            ? "Connect AdGuard Home"
                            : "AdGuard Home error"}
                        </div>
                        <div className="module-notice-desc">
                          {agMod?.error ||
                            "Add your AdGuard Home credentials in Settings."}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openSettings("infra")}
                        >
                          Configure AdGuard
                        </button>
                      </div>
                    )}
                  </article>
                );
              case "docker":
                return (
                  <article className="card">
                    <div className="card-head">
                      <div className="card-title-group">
                        <div className="app-badge infra">
                          <Container size={17} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="card-title">Docker Containers</h3>
                          <div className="card-sub">
                            {dockerMod?.data
                              ? `${dockerMod.data.running} running · ${dockerMod.data.stopped} stopped`
                              : "VM 102 via read-only socket proxy"}
                          </div>
                        </div>
                      </div>
                      {dockerMod?.state === "ok" && dockerMod.data ? (
                        <div className="filter-chips" role="tablist">
                          {(["all", "running", "issues"] as const).map((f) => (
                            <button
                              key={f}
                              type="button"
                              className={`filter-chip ${dockerFilter === f ? "active" : ""}`}
                              onClick={() => setDockerFilter(f)}
                            >
                              {f === "all"
                                ? "All"
                                : f === "running"
                                  ? "Up"
                                  : "Issues"}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <a
                          href="http://dockge.home.arpa"
                          target="_blank"
                          rel="noreferrer"
                          className="card-open-link"
                        >
                          Dockge <ArrowUpRight size={13} />
                        </a>
                      )}
                    </div>

                    {dockerMod?.state === "ok" && dockerMod.data ? (
                      <>
                        {filteredContainers.length === 0 ? (
                          <div className="module-notice">
                            <div className="module-notice-title">
                              {dockerFilter === "issues"
                                ? "No container issues"
                                : "No containers matched"}
                            </div>
                            <div className="module-notice-desc">
                              {dockerFilter === "issues"
                                ? "Every container on this host is running cleanly."
                                : "Try switching the filter to All."}
                            </div>
                          </div>
                        ) : (
                          <div className="container-list">
                            {filteredContainers.map((c) => {
                              const dot =
                                c.health === "unhealthy"
                                  ? "danger"
                                  : c.state === "running"
                                    ? "ok"
                                    : "warn";
                              const stack = findStackForName(c.name);
                              return (
                                <div key={c.id} className="container-row">
                                  <div className="mini-row-left">
                                    <span className={`status-dot ${dot}`} />
                                    <div style={{ minWidth: 0 }}>
                                      <div className="mini-row-title">{c.name}</div>
                                      <div className="mini-row-sub mono">
                                        {c.image}
                                      </div>
                                    </div>
                                  </div>
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 8,
                                      flexShrink: 0,
                                    }}
                                  >
                                    <span className="mini-row-right">
                                      {c.status || c.state}
                                    </span>
                                    {stack && (
                                      <button
                                        type="button"
                                        className="rebuild-btn"
                                        onClick={() => setRebuildingStack(stack)}
                                        title={
                                          stack.mode === "git"
                                            ? `Git pull & rebuild ${stack.name}`
                                            : `Pull latest image for ${stack.name}`
                                        }
                                      >
                                        <DownloadCloud size={12} />
                                        {stack.mode === "git" ? "Rebuild" : "Pull"}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="card-footer-note">
                          {updaterMod?.state === "ok" ? (
                            <span>
                              Host Updater ready · {updaterStacks.length} stacks
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              style={{ padding: "0 6px", height: 22, fontSize: 11.5 }}
                              onClick={() => openSettings("infra")}
                            >
                              Enable Pull &amp; Rebuild →
                            </button>
                          )}
                          <a
                            href="http://dockge.home.arpa"
                            target="_blank"
                            rel="noreferrer"
                            className="card-open-link"
                            style={{ padding: "2px 6px" }}
                          >
                            Dockge <ArrowUpRight size={12} />
                          </a>
                        </div>
                      </>
                    ) : (
                      <div
                        className={`module-notice ${dockerMod?.state === "error" ? "error" : ""}`}
                      >
                        <div className="module-notice-title">
                          {dockerMod?.state === "unconfigured"
                            ? "Docker proxy disabled"
                            : "Docker Socket Proxy unreachable"}
                        </div>
                        <div className="module-notice-desc">
                          {dockerMod?.error ||
                            "Start dash with docker compose up -d to attach the read-only socket proxy."}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openSettings("infra")}
                        >
                          Configure Docker
                        </button>
                      </div>
                    )}
                  </article>
                );
              case "vpn": {
                  const vpnData = vpnMod?.data?.vpn || null;
                  const qbitData = vpnMod?.data?.qbit || null;
                  const exitLoc = vpnData
                    ? [vpnData.city, vpnData.country].filter(Boolean).join(", ")
                    : "";
                  const vpnConnected = Boolean(vpnData?.connected);

                  return (
                    <article className="card ops-card">
                      <div className="card-head">
                        <div className="card-title-group">
                          <div className={`app-badge ${vpnConnected ? "ok" : "infra"}`}>
                            <ShieldCheck size={17} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <h3 className="card-title">Downloads &amp; VPN</h3>
                            <div className="card-sub mono">
                              {vpnConnected
                                ? `Mullvad WireGuard${exitLoc ? ` · ${exitLoc}` : ""}`
                                : `Gluetun + qBittorrent · ${getHostnameLabel(data.settings.qbitPublicUrl || "https://qbit.home.arpa")}`}
                            </div>
                          </div>
                        </div>
                        <div className="card-head-actions">
                          {vpnData ? (
                            <span
                              className={`pill ${vpnConnected ? "pill-ok" : "pill-danger"}`}
                            >
                              {vpnConnected ? "Mullvad Protected" : "VPN Disconnected"}
                            </span>
                          ) : null}
                          <a
                            href={data.settings.qbitPublicUrl || "https://qbit.home.arpa"}
                            target="_blank"
                            rel="noreferrer"
                            className="card-open-link"
                          >
                            qBittorrent <ArrowUpRight size={13} />
                          </a>
                        </div>
                      </div>

                      {vpnMod?.state === "ok" && vpnData && qbitData ? (
                        <div className="ops-grid">
                          {/* Left Column: Live Mullvad WireGuard Confirmation */}
                          <div className="ops-col">
                            <div className="ops-subhead">
                              <span>Mullvad WireGuard Tunnel</span>
                              <span className="mono">
                                {vpnConnected ? "Kill-switch ON" : vpnData.status || "Offline"}
                              </span>
                            </div>

                            {vpnConnected ? (
                              <>
                                <div className="stat-strip">
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Exit Location</div>
                                    <div className="stat-tile-value" style={{ fontSize: 15 }}>
                                      {exitLoc || "Connected"}
                                    </div>
                                  </div>
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Public Exit IP</div>
                                    <div className="stat-tile-value mono" style={{ fontSize: 14 }}>
                                      {vpnData.publicIp || "—"}
                                    </div>
                                  </div>
                                </div>

                                <div className="topo-kv-list mono">
                                  <div className="topo-kv">
                                    <span>Tunnel Status</span>
                                    <strong style={{ color: "var(--status-ok)" }}>
                                      {vpnData.status || "running"} · verified
                                    </strong>
                                  </div>
                                  {vpnData.organization && (
                                    <div className="topo-kv">
                                      <span>Exit Provider</span>
                                      <strong title={vpnData.organization}>
                                        {vpnData.organization}
                                      </strong>
                                    </div>
                                  )}
                                  <div className="topo-kv">
                                    <span>DNS Leak Protection</span>
                                    <strong>DoT (encrypted)</strong>
                                  </div>
                                </div>
                              </>
                            ) : (
                              <div className="module-notice error">
                                <div className="module-notice-title">
                                  Mullvad tunnel not confirmed
                                </div>
                                <div className="module-notice-desc">
                                  {vpnData.error ||
                                    "Gluetun did not report an active exit IP. Check docker logs gluetun."}
                                </div>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => openSettings("infra")}
                                >
                                  Check Gluetun Settings
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Right Column: qBittorrent Speeds & Active Queue */}
                          <div className="ops-col">
                            <div className="ops-subhead">
                              <span>qBittorrent Activity</span>
                              {qbitData.connected && (
                                <span className="mono">
                                  {qbitData.downloadingCount} DL · {qbitData.seedingCount} seed · {qbitData.totalCount} total
                                </span>
                              )}
                            </div>

                            {qbitData.connected ? (
                              <>
                                <div className="stat-strip-3">
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Download</div>
                                    <div
                                      className="stat-tile-value mono"
                                      style={{
                                        fontSize: 14,
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 4,
                                      }}
                                    >
                                      <ArrowDown
                                        size={13}
                                        style={{ color: "var(--accent-primary)" }}
                                      />
                                      {formatSpeed(qbitData.dlSpeedBytes)}
                                    </div>
                                  </div>
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Upload</div>
                                    <div
                                      className="stat-tile-value mono"
                                      style={{
                                        fontSize: 14,
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 4,
                                      }}
                                    >
                                      <ArrowUp
                                        size={13}
                                        style={{ color: "var(--status-ok)" }}
                                      />
                                      {formatSpeed(qbitData.upSpeedBytes)}
                                    </div>
                                  </div>
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Active</div>
                                    <div className="stat-tile-value">
                                      {qbitData.activeCount}/{qbitData.totalCount}
                                    </div>
                                  </div>
                                </div>

                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6,
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <button
                                    type="button"
                                    className={`btn btn-sm ${qbitData.altSpeedEnabled ? "btn-active-pill" : ""}`}
                                    disabled={qbitActionBusy !== null}
                                    onClick={() => void runQbitAction("toggle_alt_speed")}
                                    title="Toggle qBittorrent alternative speed limits (Turtle Mode)"
                                  >
                                    <Gauge size={13} />
                                    {qbitActionBusy === "toggle_alt_speed"
                                      ? "Toggling…"
                                      : qbitData.altSpeedEnabled
                                        ? "Turtle ON"
                                        : "Turtle Mode"}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={qbitActionBusy !== null}
                                    onClick={() => void runQbitAction("pause_all")}
                                    title="Pause all torrents in qBittorrent"
                                  >
                                    <Pause size={13} />
                                    {qbitActionBusy === "pause_all" ? "Pausing…" : "Pause All"}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={qbitActionBusy !== null}
                                    onClick={() => void runQbitAction("resume_all")}
                                    title="Resume all torrents in qBittorrent"
                                  >
                                    <Play size={13} />
                                    {qbitActionBusy === "resume_all" ? "Resuming…" : "Resume All"}
                                  </button>
                                </div>

                                {qbitActionError && (
                                  <div
                                    className="field-hint"
                                    style={{ color: "var(--status-danger)" }}
                                  >
                                    {qbitActionError}
                                  </div>
                                )}

                                {qbitData.torrents.length > 0 ? (
                                  <div className="ops-list">
                                    {qbitData.torrents.slice(0, 5).map((t) => (
                                      <div key={t.hash} className="ops-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 5 }}>
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                          <div className="mini-row-title" style={{ flex: 1 }} title={t.name}>
                                            {t.name}
                                          </div>
                                          <span className="mini-row-right mono">
                                            {t.progress}%{t.dlspeed > 0 ? ` · ${formatSpeed(t.dlspeed)}` : ""}
                                          </span>
                                        </div>
                                        <div className="meter-track" style={{ height: 4 }}>
                                          <div
                                            className={`meter-fill ${t.progress >= 100 ? "ok" : ""}`}
                                            style={{ width: `${Math.max(2, t.progress)}%` }}
                                          />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="module-notice">
                                    <div className="module-notice-title">Queue is idle</div>
                                    <div className="module-notice-desc">
                                      No torrents in qBittorrent right now. All traffic is routed through Mullvad.
                                    </div>
                                  </div>
                                )}
                              </>
                            ) : qbitData.error ? (
                              <div className="module-notice error">
                                <div className="module-notice-title">qBittorrent API error</div>
                                <div className="module-notice-desc">{qbitData.error}</div>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => openSettings("infra")}
                                >
                                  Configure qBittorrent
                                </button>
                              </div>
                            ) : (
                              <div className="module-notice">
                                <div className="module-notice-title">
                                  Connect qBittorrent speeds &amp; queue
                                </div>
                                <div className="module-notice-desc">
                                  Add your qBittorrent WebUI password in Settings → Infrastructure to monitor live download speeds and active transfers here.
                                </div>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => openSettings("infra")}
                                >
                                  Add qBittorrent Login
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`module-notice ${vpnMod?.state === "error" ? "error" : ""}`}
                        >
                          <div className="module-notice-title">
                            {vpnMod?.state === "unconfigured"
                              ? "Downloads & VPN not configured"
                              : "Unable to reach Gluetun VPN"}
                          </div>
                          <div className="module-notice-desc">
                            {vpnMod?.error ||
                              "Ensure gluetun is running on the shared proxy network (http://gluetun:8000) to confirm live Mullvad VPN protection."}
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openSettings("infra")}
                          >
                            Configure Downloads &amp; VPN
                          </button>
                        </div>
                      )}
                    </article>
                  );
                }
              case "jellyfin": {
                  const jf = jellyfinMod?.state === "ok" ? jellyfinMod.data : null;
                  const streaming = Boolean(jf && jf.activeStreams > 0);
                  const jfHref =
                    data.settings.jellyfinPublicUrl || "https://jellyfin.home.arpa";

                  return (
                    <article className="card ops-card">
                      <div className="card-head">
                        <div className="card-title-group">
                          <div className={`app-badge ${streaming ? "ok" : "infra"}`}>
                            <Tv size={17} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <h3 className="card-title">Jellyfin Media</h3>
                            <div className="card-sub mono">
                              {jf
                                ? `${jf.serverName}${jf.version ? ` v${jf.version}` : ""} · ${getHostnameLabel(jfHref)}`
                                : getHostnameLabel(jfHref)}
                            </div>
                          </div>
                        </div>
                        <div className="card-head-actions">
                          {jf && (
                            <span
                              className={`pill ${streaming ? "pill-ok" : "pill-neutral"}`}
                            >
                              {streaming
                                ? `${jf.activeStreams} Streaming`
                                : "Idle"}
                            </span>
                          )}
                          <a
                            href="https://requests.home.arpa"
                            target="_blank"
                            rel="noreferrer"
                            className="card-open-link"
                          >
                            Requests <ArrowUpRight size={13} />
                          </a>
                          <a
                            href={jfHref}
                            target="_blank"
                            rel="noreferrer"
                            className="card-open-link"
                          >
                            Jellyfin <ArrowUpRight size={13} />
                          </a>
                        </div>
                      </div>

                      {jf ? (
                        <div className="ops-grid">
                          {/* Left Column: Library Counts & Now Playing */}
                          <div className="ops-col">
                            <div className="ops-subhead">
                              <span>Library &amp; Now Playing</span>
                              <span className="mono">
                                {jf.transcodingStreams > 0
                                  ? `${jf.transcodingStreams} transcoding`
                                  : streaming
                                    ? "Direct Play"
                                    : "Ready"}
                              </span>
                            </div>

                            <div className="stat-strip-3">
                              <div className="stat-tile">
                                <div className="stat-tile-label">Movies</div>
                                <div className="stat-tile-value">
                                  {jf.movieCount.toLocaleString("en-US")}
                                </div>
                              </div>
                              <div className="stat-tile">
                                <div className="stat-tile-label">Shows</div>
                                <div className="stat-tile-value">
                                  {jf.seriesCount.toLocaleString("en-US")}
                                </div>
                              </div>
                              <div className="stat-tile">
                                <div className="stat-tile-label">Episodes</div>
                                <div className="stat-tile-value">
                                  {jf.episodeCount.toLocaleString("en-US")}
                                </div>
                              </div>
                            </div>

                            {jf.sessions.length > 0 ? (
                              <div className="ops-list">
                                {jf.sessions.map((s) => (
                                  <div
                                    key={s.id}
                                    className="ops-row"
                                    style={{
                                      flexDirection: "column",
                                      alignItems: "stretch",
                                      gap: 6,
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: 8,
                                      }}
                                    >
                                      <div style={{ minWidth: 0, flex: 1 }}>
                                        <div className="mini-row-title" title={s.title}>
                                          {s.title}
                                          {s.subtitle ? ` · ${s.subtitle}` : ""}
                                        </div>
                                        <div className="mini-row-sub mono">
                                          {s.userName} · {s.deviceName} ({s.client}) · {s.progressPct}%
                                        </div>
                                      </div>
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 5,
                                          flexShrink: 0,
                                        }}
                                      >
                                        {s.isPaused && (
                                          <span className="pill pill-neutral">Paused</span>
                                        )}
                                        <span
                                          className={`pill ${s.playMethod === "Transcode" ? "pill-warn" : "pill-ok"}`}
                                        >
                                          {s.playMethod}
                                        </span>
                                      </div>
                                    </div>
                                    <div className="meter-track" style={{ height: 4 }}>
                                      <div
                                        className={`meter-fill ${s.playMethod === "Transcode" ? "warn" : ""}`}
                                        style={{ width: `${Math.max(2, s.progressPct)}%` }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="module-notice">
                                <div className="module-notice-title">No active streams</div>
                                <div className="module-notice-desc">
                                  Jellyfin is idle and ready to stream from /mnt/media.
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Right Column: Recently Added Media */}
                          <div className="ops-col">
                            <div className="ops-subhead">
                              <span>Recently Added</span>
                              <span className="mono">
                                {jf.recentItems.length > 0
                                  ? `Latest ${Math.min(5, jf.recentItems.length)}`
                                  : "Empty"}
                              </span>
                            </div>

                            {jf.recentItems.length > 0 ? (
                              <div className="ops-list">
                                {jf.recentItems.slice(0, 5).map((item) => {
                                  const isMovie = item.itemType === "Movie";
                                  return (
                                    <div key={item.id} className="ops-row">
                                      <div className="mini-row-left">
                                        {isMovie ? (
                                          <Film
                                            size={14}
                                            style={{
                                              color: "var(--accent-primary)",
                                              flexShrink: 0,
                                            }}
                                          />
                                        ) : (
                                          <Tv
                                            size={14}
                                            style={{
                                              color: "var(--accent-primary)",
                                              flexShrink: 0,
                                            }}
                                          />
                                        )}
                                        <div style={{ minWidth: 0 }}>
                                          <div className="mini-row-title" title={item.title}>
                                            {item.title}
                                          </div>
                                          {item.subtitle && (
                                            <div className="mini-row-sub">
                                              {item.subtitle}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 6,
                                          flexShrink: 0,
                                        }}
                                      >
                                        <span className="type-tag">
                                          {isMovie ? "Movie" : "TV"}
                                        </span>
                                        {item.dateCreated && (
                                          <span className="mini-row-right mono">
                                            {formatShortTimestamp(
                                              item.dateCreated,
                                              data.generatedAt
                                            )}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="module-notice">
                                <div className="module-notice-title">No media indexed yet</div>
                                <div className="module-notice-desc">
                                  Request movies or shows in Seerr and newly added titles will appear here automatically.
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`module-notice ${jellyfinMod?.state === "error" ? "error" : ""}`}
                        >
                          <div className="module-notice-title">
                            {jellyfinMod?.state === "unconfigured"
                              ? "Connect Jellyfin Media Server"
                              : "Jellyfin API error"}
                          </div>
                          <div className="module-notice-desc">
                            {jellyfinMod?.error ||
                              "Add your Jellyfin API Key in Settings → Infrastructure to view live streams, library counts, and recently added media."}
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openSettings("infra")}
                          >
                            Configure Jellyfin
                          </button>
                        </div>
                      )}
                    </article>
                  );
                }
              case "ops":
                return (
                <article className="card ops-card">
                  <div className="card-head">
                    <div className="card-title-group">
                      <div className="app-badge infra">
                        <ShieldAlert size={17} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h3 className="card-title">Security &amp; Ops</h3>
                        <div className="card-sub mono">
                          {semaphoreMod?.data
                            ? `${semaphoreMod.data.projectName} · ${getHostnameLabel(data.settings.semaphorePublicUrl)}`
                            : `Ansible & Trivy · ${getHostnameLabel(data.settings.semaphorePublicUrl)}`}
                        </div>
                      </div>
                    </div>
                    <a
                      href={data.settings.semaphorePublicUrl || "https://ops.home.arpa"}
                      target="_blank"
                      rel="noreferrer"
                      className="card-open-link"
                    >
                      Open <ArrowUpRight size={13} />
                    </a>
                  </div>

                  {semaphoreMod?.state === "ok" && semaphoreMod.data ? (
                    (() => {
                      const sem = semaphoreMod.data;
                      const trivy = sem.trivy;
                      return (
                        <div className="ops-grid">
                          {/* Left Column: Semaphore Templates + Recent Runs */}
                          <div className="ops-col">
                            <div className="ops-subhead">
                              <span>Ansible Templates</span>
                              <span className="mono">{sem.templates.length}</span>
                            </div>

                            {sem.templates.length === 0 ? (
                              <div className="module-notice">
                                <div className="module-notice-title">
                                  No task templates yet
                                </div>
                                <div className="module-notice-desc">
                                  Create Ansible task templates in Semaphore UI to run them here with one click.
                                </div>
                              </div>
                            ) : (
                              <div className="ops-list">
                                {sem.templates.map((tpl) => (
                                  <div key={tpl.id} className="ops-row">
                                    <div className="mini-row-left">
                                      <span
                                        className={`status-dot ${semaphoreStatusDot(tpl.lastTaskStatus)}`}
                                        title={
                                          tpl.lastTaskStatus
                                            ? `Last run: ${tpl.lastTaskStatus}`
                                            : "Never run"
                                        }
                                      />
                                      <div style={{ minWidth: 0 }}>
                                        <div className="mini-row-title">{tpl.name}</div>
                                        <div className="mini-row-sub mono">
                                          {tpl.playbook}
                                          {tpl.lastTaskAt
                                            ? ` · ${formatShortTimestamp(tpl.lastTaskAt, data.generatedAt)}`
                                            : ""}
                                        </div>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      className="rebuild-btn"
                                      onClick={() =>
                                        setSemaphoreModal({
                                          mode: "launch",
                                          projectId: sem.projectId,
                                          template: tpl,
                                        })
                                      }
                                      title={`Run "${tpl.name}" in Semaphore`}
                                    >
                                      <Play size={11} />
                                      Run
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            {sem.recentTasks.length > 0 && (
                              <>
                                <div className="ops-subhead" style={{ marginTop: 6 }}>
                                  <span>Recent Runs</span>
                                  <span className="field-hint">Click to view log</span>
                                </div>
                                <div className="ops-list">
                                  {sem.recentTasks.slice(0, 5).map((run) => (
                                    <button
                                      key={run.id}
                                      type="button"
                                      className="ops-row ops-row-btn"
                                      onClick={() =>
                                        setSemaphoreModal({
                                          mode: "inspect",
                                          projectId: sem.projectId,
                                          run,
                                        })
                                      }
                                      title={`Inspect output for task #${run.id}`}
                                    >
                                      <div className="mini-row-left">
                                        <span
                                          className={`status-dot ${semaphoreStatusDot(run.status)}`}
                                        />
                                        <span className="type-tag">#{run.id}</span>
                                        <span className="mini-row-title">
                                          {run.templateName}
                                        </span>
                                      </div>
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 7,
                                          flexShrink: 0,
                                        }}
                                      >
                                        <span className="mini-row-right">
                                          {formatShortTimestamp(
                                            run.end || run.start || run.created,
                                            data.generatedAt
                                          ) || run.status}
                                        </span>
                                        <FileText
                                          size={12}
                                          style={{ color: "var(--ink-muted)" }}
                                        />
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>

                          {/* Right Column: Trivy Container CVE Scan Summary */}
                          <div className="ops-col">
                            <div className="ops-subhead">
                              <span>Trivy Container CVE Scan</span>
                              {trivy?.available && trivy.scannedAt && (
                                <span className="mono">
                                  Scanned {formatShortTimestamp(trivy.scannedAt, data.generatedAt)}
                                </span>
                              )}
                            </div>

                            {trivy?.available ? (
                              <>
                                <div className="stat-strip-3">
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Critical</div>
                                    <div
                                      className="stat-tile-value"
                                      style={{
                                        color:
                                          trivy.totalCritical > 0
                                            ? "var(--status-danger)"
                                            : "var(--status-ok)",
                                      }}
                                    >
                                      {trivy.totalCritical}
                                    </div>
                                  </div>
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">High</div>
                                    <div
                                      className="stat-tile-value"
                                      style={{
                                        color:
                                          trivy.totalHigh > 0
                                            ? "var(--status-warn)"
                                            : "var(--status-ok)",
                                      }}
                                    >
                                      {trivy.totalHigh}
                                    </div>
                                  </div>
                                  <div className="stat-tile">
                                    <div className="stat-tile-label">Clean Images</div>
                                    <div className="stat-tile-value">
                                      {trivy.cleanCount}/{trivy.totalImages}
                                    </div>
                                  </div>
                                </div>

                                <div className="cve-list">
                                  {trivy.images.map((img) => (
                                    <div key={img.image} className="cve-row">
                                      <div style={{ minWidth: 0, flex: 1 }}>
                                        <div className="mini-row-title mono">
                                          {img.image}
                                        </div>
                                        <div className="mini-row-sub">
                                          {img.pkgs.length > 0
                                            ? img.pkgs.join(", ")
                                            : "No Critical or High CVEs"}
                                        </div>
                                      </div>
                                      <div className="cve-counts">
                                        {img.critical === 0 && img.high === 0 ? (
                                          <span className="pill pill-ok">Clean</span>
                                        ) : (
                                          <>
                                            {img.critical > 0 && (
                                              <span className="pill pill-danger mono">
                                                {img.critical}C
                                              </span>
                                            )}
                                            {img.high > 0 && (
                                              <span className="pill pill-warn mono">
                                                {img.high}H
                                              </span>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </>
                            ) : (
                              <div className="module-notice">
                                <div className="module-notice-title">
                                  No Trivy scan report loaded
                                </div>
                                <div className="module-notice-desc">
                                  {updaterMod?.state !== "ok"
                                    ? "Enable Host Updater in Settings and restart homelab-updater to serve /home/ops/.cache/trivy/last-scan.json."
                                    : "Run the Trivy Container CVE Scan template on the left (and ensure homelab-updater is restarted) to display container CVE counts here."}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div
                      className={`module-notice ${semaphoreMod?.state === "error" ? "error" : ""}`}
                    >
                      <div className="module-notice-title">
                        {semaphoreMod?.state === "unconfigured"
                          ? "Connect Semaphore UI"
                          : "Semaphore UI error"}
                      </div>
                      <div className="module-notice-desc">
                        {semaphoreMod?.error ||
                          "Add a Semaphore API token in Settings → Infrastructure to run Ansible playbooks and inspect Trivy CVE scans."}
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => openSettings("infra")}
                      >
                        Configure Semaphore
                      </button>
                    </div>
                  )}
                </article>
              );
            }
          };

          const visibleWidgetIds = widgetOrder.filter(isWidgetVisible);

          return (
            <>
              {editLayout && (
                <div
                  className="layout-edit-banner"
                  role="region"
                  aria-label="Edit dashboard layout"
                >
                  <div className="layout-edit-banner-left">
                    <LayoutGrid size={16} style={{ color: "var(--accent-primary)", flexShrink: 0 }} />
                    <span>
                      <strong>Editing Layout</strong> — Drag widgets to reorder, use arrows to nudge, or click the width badge (1/3 · 1/2 · Full) to resize.
                    </span>
                  </div>
                  <div className="layout-edit-banner-actions">
                    {layoutSaveState === "saving" && (
                      <span className="sync-stamp">Saving…</span>
                    )}
                    {layoutSaveState === "saved" && (
                      <span className="sync-stamp" style={{ color: "var(--status-ok)" }}>
                        Saved
                      </span>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={resetLayout}
                    >
                      <RotateCcw size={13} />
                      Reset Default
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setEditLayout(false)}
                    >
                      <Check size={13} />
                      Done
                    </button>
                  </div>
                </div>
              )}

              <div className="widgets-grid">
                {visibleWidgetIds.map((id, visIdx) => {
                  const span = getWidgetSpan(id);
                  const isDragging = draggingWidget === id;
                  const isDragOver = dragOverWidget === id && draggingWidget !== id;
                  return (
                    <div
                      key={id}
                      className={`widget-slot widget-span-${span}${editLayout ? " editing" : ""}${isDragging ? " dragging" : ""}${isDragOver ? " drag-over" : ""}`}
                      draggable={editLayout}
                      onDragStart={(e) => {
                        if (!editLayout) return;
                        setDraggingWidget(id);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", id);
                      }}
                      onDragOver={(e) => {
                        if (!editLayout || !draggingWidget || draggingWidget === id) {
                          return;
                        }
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverWidget !== id) setDragOverWidget(id);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setDragOverWidget((prev) => (prev === id ? null : prev));
                        }
                      }}
                      onDrop={(e) => {
                        if (!editLayout) return;
                        e.preventDefault();
                        const from =
                          draggingWidget ||
                          (e.dataTransfer.getData("text/plain") as WidgetId);
                        if (from && from !== id) {
                          reorderWidget(from, id);
                        }
                        setDraggingWidget(null);
                        setDragOverWidget(null);
                      }}
                      onDragEnd={() => {
                        setDraggingWidget(null);
                        setDragOverWidget(null);
                      }}
                    >
                      {editLayout && (
                        <div className="widget-edit-bar">
                          <span className="widget-edit-handle">
                            <GripVertical size={13} />
                            <span>{WIDGET_META[id].label}</span>
                          </span>
                          <div className="widget-edit-controls">
                            <button
                              type="button"
                              className="widget-edit-btn mono"
                              onClick={(e) => {
                                e.stopPropagation();
                                cycleWidgetSpan(id);
                              }}
                              title="Cycle widget width (1/3 · 1/2 · Full)"
                            >
                              {SPAN_LABELS[span]}
                            </button>
                            <button
                              type="button"
                              className="widget-edit-btn"
                              disabled={visIdx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveWidget(id, -1);
                              }}
                              aria-label={`Move ${WIDGET_META[id].label} earlier`}
                              title="Move earlier"
                            >
                              <ArrowLeft size={12} />
                            </button>
                            <button
                              type="button"
                              className="widget-edit-btn"
                              disabled={visIdx === visibleWidgetIds.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveWidget(id, 1);
                              }}
                              aria-label={`Move ${WIDGET_META[id].label} later`}
                              title="Move later"
                            >
                              <ArrowRight size={12} />
                            </button>
                          </div>
                        </div>
                      )}
                      {renderWidget(id)}
                    </div>
                  );
                })}
              </div>
            </>
          );
        })()}
      </main>

      <SettingsDrawer
        open={settingsOpen}
        initialTab={settingsTab}
        settings={data.settings}
        onClose={() => setSettingsOpen(false)}
        onSaved={async () => {
          await fetchDashboard(true);
        }}
      />

      <BuildLogModal
        key={rebuildingStack?.name || "closed"}
        stack={rebuildingStack}
        onClose={() => setRebuildingStack(null)}
        onFinished={async () => {
          await fetchDashboard(true);
        }}
      />

      <SemaphoreTaskModal
        key={
          semaphoreModal
            ? semaphoreModal.mode === "launch"
              ? `launch-${semaphoreModal.projectId}-${semaphoreModal.template.id}`
              : `inspect-${semaphoreModal.projectId}-${semaphoreModal.run.id}`
            : "closed"
        }
        target={semaphoreModal}
        semaphorePublicUrl={
          data.settings.semaphorePublicUrl || "https://ops.home.arpa"
        }
        onClose={() => setSemaphoreModal(null)}
        onFinished={async () => {
          await fetchDashboard(true);
        }}
      />
    </div>
  );
}
