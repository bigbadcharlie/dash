"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  PlugZap,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type {
  DashPublicSettings,
  ServiceCategory,
  ServiceIconName,
  ServiceLink,
} from "@/lib/types";

export type SettingsTab = "apps" | "merchant" | "infra" | "services" | "prefs";

type TestTarget =
  | "budget"
  | "garage"
  | "travel"
  | "proxmox"
  | "adguard"
  | "docker"
  | "updater"
  | "semaphore"
  | "vpn"
  | "jellyfin"
  | "merchant"
  | "merchant_summary";

interface SettingsDrawerProps {
  open: boolean;
  initialTab?: SettingsTab;
  settings: DashPublicSettings;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

interface TestStatus {
  loading: boolean;
  ok?: boolean;
  message?: string;
}

const SERVICE_ICONS: Array<{ value: ServiceIconName; label: string }> = [
  { value: "home", label: "Home" },
  { value: "tv", label: "Media / TV" },
  { value: "camera", label: "Camera" },
  { value: "boxes", label: "Containers" },
  { value: "server", label: "Server" },
  { value: "shield", label: "DNS / Shield" },
  { value: "globe", label: "Web / Globe" },
  { value: "terminal", label: "Terminal" },
  { value: "database", label: "Database" },
  { value: "wallet", label: "Finance" },
  { value: "wrench", label: "Tools" },
  { value: "compass", label: "Travel" },
];

const SERVICE_CATEGORIES: Array<{ value: ServiceCategory; label: string }> = [
  { value: "smart_home", label: "Smart Home" },
  { value: "media", label: "Media" },
  { value: "infrastructure", label: "Infrastructure" },
  { value: "apps", label: "Apps" },
  { value: "other", label: "Other" },
];

export function SettingsDrawer({
  open,
  initialTab = "apps",
  settings,
  onClose,
  onSaved,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [saving, setSaving] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Settings form state
  const [title, setTitle] = useState(settings.title);
  const [subtitle, setSubtitle] = useState(settings.subtitle);
  const [refreshIntervalSec, setRefreshIntervalSec] = useState(
    settings.refreshIntervalSec
  );
  const [defaultPrivacyBlur, setDefaultPrivacyBlur] = useState(
    settings.defaultPrivacyBlur
  );
  const [cpuWarnPct, setCpuWarnPct] = useState(settings.cpuWarnPct);
  const [ramWarnPct, setRamWarnPct] = useState(settings.ramWarnPct);
  const [diskWarnPct, setDiskWarnPct] = useState(settings.diskWarnPct);

  const [dashPublicUrl, setDashPublicUrl] = useState(settings.dashPublicUrl);
  const [budgetInternalUrl, setBudgetInternalUrl] = useState(
    settings.budgetInternalUrl
  );
  const [budgetPublicUrl, setBudgetPublicUrl] = useState(
    settings.budgetPublicUrl
  );
  const [budgetTokenInput, setBudgetTokenInput] = useState("");
  const [clearBudgetToken, setClearBudgetToken] = useState(false);

  const [garageInternalUrl, setGarageInternalUrl] = useState(
    settings.garageInternalUrl
  );
  const [garagePublicUrl, setGaragePublicUrl] = useState(
    settings.garagePublicUrl
  );
  const [travelInternalUrl, setTravelInternalUrl] = useState(
    settings.travelInternalUrl
  );
  const [travelPublicUrl, setTravelPublicUrl] = useState(
    settings.travelPublicUrl
  );

  const [proxmoxUrl, setProxmoxUrl] = useState(settings.proxmoxUrl);
  const [proxmoxNode, setProxmoxNode] = useState(settings.proxmoxNode);
  const [proxmoxTokenId, setProxmoxTokenId] = useState(settings.proxmoxTokenId);
  const [proxmoxSecretInput, setProxmoxSecretInput] = useState("");
  const [clearProxmoxSecret, setClearProxmoxSecret] = useState(false);
  const [proxmoxAllowInsecureTls, setProxmoxAllowInsecureTls] = useState(
    settings.proxmoxAllowInsecureTls
  );

  const [adguardUrl, setAdguardUrl] = useState(settings.adguardUrl);
  const [adguardUsername, setAdguardUsername] = useState(
    settings.adguardUsername
  );
  const [adguardPasswordInput, setAdguardPasswordInput] = useState("");
  const [clearAdguardPassword, setClearAdguardPassword] = useState(false);

  const [dockerProxyUrl, setDockerProxyUrl] = useState(settings.dockerProxyUrl);
  const [dockerEnabled, setDockerEnabled] = useState(settings.dockerEnabled);

  const [updaterUrl, setUpdaterUrl] = useState(settings.updaterUrl);
  const [updaterEnabled, setUpdaterEnabled] = useState(settings.updaterEnabled);
  const [updaterTokenInput, setUpdaterTokenInput] = useState("");
  const [clearUpdaterToken, setClearUpdaterToken] = useState(false);

  const [semaphoreUrl, setSemaphoreUrl] = useState(settings.semaphoreUrl);
  const [semaphorePublicUrl, setSemaphorePublicUrl] = useState(
    settings.semaphorePublicUrl
  );
  const [semaphoreProjectId, setSemaphoreProjectId] = useState(
    settings.semaphoreProjectId
  );
  const [semaphoreEnabled, setSemaphoreEnabled] = useState(
    settings.semaphoreEnabled
  );
  const [semaphoreTokenInput, setSemaphoreTokenInput] = useState("");
  const [clearSemaphoreToken, setClearSemaphoreToken] = useState(false);

  const [vpnEnabled, setVpnEnabled] = useState(settings.vpnEnabled);
  const [gluetunUrl, setGluetunUrl] = useState(settings.gluetunUrl);
  const [gluetunApiKeyInput, setGluetunApiKeyInput] = useState("");
  const [clearGluetunApiKey, setClearGluetunApiKey] = useState(false);
  const [qbitUrl, setQbitUrl] = useState(settings.qbitUrl);
  const [qbitPublicUrl, setQbitPublicUrl] = useState(settings.qbitPublicUrl);
  const [qbitUsername, setQbitUsername] = useState(settings.qbitUsername);
  const [qbitPasswordInput, setQbitPasswordInput] = useState("");
  const [clearQbitPassword, setClearQbitPassword] = useState(false);

  const [jellyfinEnabled, setJellyfinEnabled] = useState(
    settings.jellyfinEnabled
  );
  const [jellyfinUrl, setJellyfinUrl] = useState(settings.jellyfinUrl);
  const [jellyfinPublicUrl, setJellyfinPublicUrl] = useState(
    settings.jellyfinPublicUrl
  );
  const [jellyfinApiKeyInput, setJellyfinApiKeyInput] = useState("");
  const [clearJellyfinApiKey, setClearJellyfinApiKey] = useState(false);

  const [merchantEnabled, setMerchantEnabled] = useState(
    settings.merchantEnabled
  );
  const [merchantName, setMerchantName] = useState(settings.merchantName);
  const [merchantStoreUrl, setMerchantStoreUrl] = useState(
    settings.merchantStoreUrl
  );
  const [merchantAppUrl, setMerchantAppUrl] = useState(settings.merchantAppUrl);
  const [merchantFirebaseProjectId, setMerchantFirebaseProjectId] = useState(
    settings.merchantFirebaseProjectId
  );
  const [merchantGithubRepo, setMerchantGithubRepo] = useState(
    settings.merchantGithubRepo
  );
  const [merchantGithubTokenInput, setMerchantGithubTokenInput] = useState("");
  const [clearMerchantGithubToken, setClearMerchantGithubToken] =
    useState(false);
  const [merchantSummaryUrl, setMerchantSummaryUrl] = useState(
    settings.merchantSummaryUrl
  );
  const [merchantSummaryTokenInput, setMerchantSummaryTokenInput] =
    useState("");
  const [clearMerchantSummaryToken, setClearMerchantSummaryToken] =
    useState(false);
  const [merchantSquareDashboardUrl, setMerchantSquareDashboardUrl] = useState(
    settings.merchantSquareDashboardUrl
  );
  const [merchantSquareDevUrl, setMerchantSquareDevUrl] = useState(
    settings.merchantSquareDevUrl
  );
  const [merchantEbaySellerUrl, setMerchantEbaySellerUrl] = useState(
    settings.merchantEbaySellerUrl
  );
  const [merchantEbayDevUrl, setMerchantEbayDevUrl] = useState(
    settings.merchantEbayDevUrl
  );
  const [merchantPoshmarkUrl, setMerchantPoshmarkUrl] = useState(
    settings.merchantPoshmarkUrl
  );

  const [tests, setTests] = useState<Partial<Record<TestTarget, TestStatus>>>({});

  // Services state
  const [services, setServices] = useState<ServiceLink[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [newSvcName, setNewSvcName] = useState("");
  const [newSvcSub, setNewSvcSub] = useState("");
  const [newSvcUrl, setNewSvcUrl] = useState("http://");
  const [newSvcCheckUrl, setNewSvcCheckUrl] = useState("");
  const [newSvcCategory, setNewSvcCategory] =
    useState<ServiceCategory>("infrastructure");
  const [newSvcIcon, setNewSvcIcon] = useState<ServiceIconName>("globe");
  const [addingService, setAddingService] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setSaveNote(null);
    setSaveError(null);
    setTests({});

    setTitle(settings.title);
    setSubtitle(settings.subtitle);
    setRefreshIntervalSec(settings.refreshIntervalSec);
    setDefaultPrivacyBlur(settings.defaultPrivacyBlur);
    setCpuWarnPct(settings.cpuWarnPct);
    setRamWarnPct(settings.ramWarnPct);
    setDiskWarnPct(settings.diskWarnPct);

    setDashPublicUrl(settings.dashPublicUrl);
    setBudgetInternalUrl(settings.budgetInternalUrl);
    setBudgetPublicUrl(settings.budgetPublicUrl);
    setBudgetTokenInput("");
    setClearBudgetToken(false);

    setGarageInternalUrl(settings.garageInternalUrl);
    setGaragePublicUrl(settings.garagePublicUrl);
    setTravelInternalUrl(settings.travelInternalUrl);
    setTravelPublicUrl(settings.travelPublicUrl);

    setProxmoxUrl(settings.proxmoxUrl);
    setProxmoxNode(settings.proxmoxNode);
    setProxmoxTokenId(settings.proxmoxTokenId);
    setProxmoxSecretInput("");
    setClearProxmoxSecret(false);
    setProxmoxAllowInsecureTls(settings.proxmoxAllowInsecureTls);

    setAdguardUrl(settings.adguardUrl);
    setAdguardUsername(settings.adguardUsername);
    setAdguardPasswordInput("");
    setClearAdguardPassword(false);

    setDockerProxyUrl(settings.dockerProxyUrl);
    setDockerEnabled(settings.dockerEnabled);

    setUpdaterUrl(settings.updaterUrl);
    setUpdaterEnabled(settings.updaterEnabled);
    setUpdaterTokenInput("");
    setClearUpdaterToken(false);

    setSemaphoreUrl(settings.semaphoreUrl);
    setSemaphorePublicUrl(settings.semaphorePublicUrl);
    setSemaphoreProjectId(settings.semaphoreProjectId);
    setSemaphoreEnabled(settings.semaphoreEnabled);
    setSemaphoreTokenInput("");
    setClearSemaphoreToken(false);

    setVpnEnabled(settings.vpnEnabled);
    setGluetunUrl(settings.gluetunUrl);
    setGluetunApiKeyInput("");
    setClearGluetunApiKey(false);
    setQbitUrl(settings.qbitUrl);
    setQbitPublicUrl(settings.qbitPublicUrl);
    setQbitUsername(settings.qbitUsername);
    setQbitPasswordInput("");
    setClearQbitPassword(false);

    setJellyfinEnabled(settings.jellyfinEnabled);
    setJellyfinUrl(settings.jellyfinUrl);
    setJellyfinPublicUrl(settings.jellyfinPublicUrl);
    setJellyfinApiKeyInput("");
    setClearJellyfinApiKey(false);

    setMerchantEnabled(settings.merchantEnabled);
    setMerchantName(settings.merchantName);
    setMerchantStoreUrl(settings.merchantStoreUrl);
    setMerchantAppUrl(settings.merchantAppUrl);
    setMerchantFirebaseProjectId(settings.merchantFirebaseProjectId);
    setMerchantGithubRepo(settings.merchantGithubRepo);
    setMerchantGithubTokenInput("");
    setClearMerchantGithubToken(false);
    setMerchantSummaryUrl(settings.merchantSummaryUrl);
    setMerchantSummaryTokenInput("");
    setClearMerchantSummaryToken(false);
    setMerchantSquareDashboardUrl(settings.merchantSquareDashboardUrl);
    setMerchantSquareDevUrl(settings.merchantSquareDevUrl);
    setMerchantEbaySellerUrl(settings.merchantEbaySellerUrl);
    setMerchantEbayDevUrl(settings.merchantEbayDevUrl);
    setMerchantPoshmarkUrl(settings.merchantPoshmarkUrl);
  }, [open, initialTab, settings]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function loadServices() {
    setServicesLoading(true);
    try {
      const res = await fetch("/api/services");
      if (res.ok) {
        const body = (await res.json()) as { services: ServiceLink[] };
        setServices(body.services || []);
      }
    } finally {
      setServicesLoading(false);
    }
  }

  useEffect(() => {
    if (open && tab === "services") {
      void loadServices();
    }
  }, [open, tab]);

  if (!open) return null;

  async function runTest(target: TestTarget) {
    setTests((prev) => ({ ...prev, [target]: { loading: true } }));
    try {
      const res = await fetch("/api/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          overrides: {
            budgetInternalUrl,
            budgetToken: budgetTokenInput || undefined,
            garageInternalUrl,
            travelInternalUrl,
            proxmoxUrl,
            proxmoxNode,
            proxmoxTokenId,
            proxmoxTokenSecret: proxmoxSecretInput || undefined,
            proxmoxAllowInsecureTls,
            adguardUrl,
            adguardUsername,
            adguardPassword: adguardPasswordInput || undefined,
            dockerProxyUrl,
            updaterUrl,
            updaterToken: updaterTokenInput || undefined,
            semaphoreUrl,
            semaphoreProjectId,
            semaphoreToken: semaphoreTokenInput || undefined,
            gluetunUrl,
            gluetunApiKey: gluetunApiKeyInput || undefined,
            qbitUrl,
            qbitUsername,
            qbitPassword: qbitPasswordInput || undefined,
            jellyfinUrl,
            jellyfinApiKey: jellyfinApiKeyInput || undefined,
            merchantName,
            merchantStoreUrl,
            merchantAppUrl,
            merchantFirebaseProjectId,
            merchantGithubRepo,
            merchantGithubToken: merchantGithubTokenInput || undefined,
            merchantSummaryUrl,
            merchantSummaryToken: merchantSummaryTokenInput || undefined,
          },
        }),
      });
      const body = (await res.json()) as { ok: boolean; message: string };
      setTests((prev) => ({
        ...prev,
        [target]: { loading: false, ok: body.ok, message: body.message },
      }));
    } catch (err) {
      setTests((prev) => ({
        ...prev,
        [target]: {
          loading: false,
          ok: false,
          message: err instanceof Error ? err.message : "Connection test failed",
        },
      }));
    }
  }

  async function handleSaveSettings() {
    setSaving(true);
    setSaveNote(null);
    setSaveError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          subtitle,
          refreshIntervalSec: Number(refreshIntervalSec),
          defaultPrivacyBlur,
          cpuWarnPct: Number(cpuWarnPct),
          ramWarnPct: Number(ramWarnPct),
          diskWarnPct: Number(diskWarnPct),
          dashPublicUrl,
          budgetInternalUrl,
          budgetPublicUrl,
          budgetToken: budgetTokenInput,
          clearBudgetToken,
          garageInternalUrl,
          garagePublicUrl,
          travelInternalUrl,
          travelPublicUrl,
          proxmoxUrl,
          proxmoxNode,
          proxmoxTokenId,
          proxmoxTokenSecret: proxmoxSecretInput,
          clearProxmoxSecret,
          proxmoxAllowInsecureTls,
          adguardUrl,
          adguardUsername,
          adguardPassword: adguardPasswordInput,
          clearAdguardPassword,
          dockerProxyUrl,
          dockerEnabled,
          updaterUrl,
          updaterEnabled,
          updaterToken: updaterTokenInput,
          clearUpdaterToken,
          semaphoreUrl,
          semaphorePublicUrl,
          semaphoreProjectId,
          semaphoreEnabled,
          semaphoreToken: semaphoreTokenInput,
          clearSemaphoreToken,
          vpnEnabled,
          gluetunUrl,
          gluetunApiKey: gluetunApiKeyInput,
          clearGluetunApiKey,
          qbitUrl,
          qbitPublicUrl,
          qbitUsername,
          qbitPassword: qbitPasswordInput,
          clearQbitPassword,
          jellyfinEnabled,
          jellyfinUrl,
          jellyfinPublicUrl,
          jellyfinApiKey: jellyfinApiKeyInput,
          clearJellyfinApiKey,
          merchantEnabled,
          merchantName,
          merchantStoreUrl,
          merchantAppUrl,
          merchantFirebaseProjectId,
          merchantGithubRepo,
          merchantGithubToken: merchantGithubTokenInput,
          clearMerchantGithubToken,
          merchantSummaryUrl,
          merchantSummaryToken: merchantSummaryTokenInput,
          clearMerchantSummaryToken,
          merchantSquareDashboardUrl,
          merchantSquareDevUrl,
          merchantEbaySellerUrl,
          merchantEbayDevUrl,
          merchantPoshmarkUrl,
        }),
      });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        throw new Error(body.error || "Failed to save settings");
      }
      setSaveNote("Settings saved");
      await onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddService(e: React.FormEvent) {
    e.preventDefault();
    if (!newSvcName.trim() || !newSvcUrl.trim()) return;
    setAddingService(true);
    try {
      const res = await fetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSvcName.trim(),
          subtitle: newSvcSub.trim(),
          url: newSvcUrl.trim(),
          check_url: newSvcCheckUrl.trim() || null,
          category: newSvcCategory,
          icon: newSvcIcon,
        }),
      });
      if (res.ok) {
        setNewSvcName("");
        setNewSvcSub("");
        setNewSvcUrl("http://");
        setNewSvcCheckUrl("");
        await loadServices();
        await onSaved();
      }
    } finally {
      setAddingService(false);
    }
  }

  async function handleToggleService(svc: ServiceLink) {
    await fetch(`/api/services/${svc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !svc.enabled }),
    });
    await loadServices();
    await onSaved();
  }

  async function handleDeleteService(id: number) {
    await fetch(`/api/services/${id}`, { method: "DELETE" });
    await loadServices();
    await onSaved();
  }

  function renderTestBanner(target: TestTarget) {
    const t = tests[target];
    if (!t || t.loading || !t.message) return null;
    return (
      <div className={`test-result ${t.ok ? "ok" : "fail"}`}>{t.message}</div>
    );
  }

  function renderTestButton(target: TestTarget) {
    const loading = Boolean(tests[target]?.loading);
    return (
      <button
        type="button"
        className="btn btn-sm"
        disabled={loading}
        onClick={() => void runTest(target)}
      >
        {loading ? <Loader2 size={13} className="spin" /> : <PlugZap size={13} />}
        Test
      </button>
    );
  }

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Dashboard Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="drawer-header">
          <div>
            <h2 className="drawer-title">Settings &amp; Integrations</h2>
            <div className="field-hint">
              Saved to local SQLite (<code>./data/dash.db</code>); overrides <code>.env</code>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "apps"}
            className={`drawer-tab ${tab === "apps" ? "active" : ""}`}
            onClick={() => setTab("apps")}
          >
            Personal Apps
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "merchant"}
            className={`drawer-tab ${tab === "merchant" ? "active" : ""}`}
            onClick={() => setTab("merchant")}
          >
            Production
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "infra"}
            className={`drawer-tab ${tab === "infra" ? "active" : ""}`}
            onClick={() => setTab("infra")}
          >
            Infrastructure
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "services"}
            className={`drawer-tab ${tab === "services" ? "active" : ""}`}
            onClick={() => setTab("services")}
          >
            Quick Launch
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "prefs"}
            className={`drawer-tab ${tab === "prefs" ? "active" : ""}`}
            onClick={() => setTab("prefs")}
          >
            Preferences
          </button>
        </div>

        <div className="drawer-body">
          {tab === "merchant" && (
            <>
              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">
                    Untitled Merchant (Firebase Production)
                  </h3>
                  {renderTestButton("merchant")}
                </div>
                <label className="toggle-row">
                  <span>Show dedicated Untitled Merchant section on HomeHub</span>
                  <input
                    type="checkbox"
                    checked={merchantEnabled}
                    onChange={(e) => setMerchantEnabled(e.target.checked)}
                  />
                </label>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-merch-name">Display Name</label>
                    <input
                      id="cfg-merch-name"
                      className="input"
                      value={merchantName}
                      onChange={(e) => setMerchantName(e.target.value)}
                      placeholder="Untitled Merchant"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-merch-fb">Firebase Project ID</label>
                    <input
                      id="cfg-merch-fb"
                      className="input mono"
                      value={merchantFirebaseProjectId}
                      onChange={(e) =>
                        setMerchantFirebaseProjectId(e.target.value)
                      }
                      placeholder="untitled-merchant"
                    />
                  </div>
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-merch-store">Storefront URL</label>
                    <input
                      id="cfg-merch-store"
                      className="input mono"
                      value={merchantStoreUrl}
                      onChange={(e) => setMerchantStoreUrl(e.target.value)}
                      placeholder="https://untitledmerchant.com"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-merch-app">
                      Sync / Admin App URL (optional)
                    </label>
                    <input
                      id="cfg-merch-app"
                      className="input mono"
                      value={merchantAppUrl}
                      onChange={(e) => setMerchantAppUrl(e.target.value)}
                      placeholder="https://app.untitledmerchant.com"
                    />
                  </div>
                </div>
                <span className="field-hint">
                  HomeHub probes these URLs for live uptime &amp; latency and auto-links your Firebase Console, Hosting, Firestore, and Auth pages using the Project ID.
                </span>
                {renderTestBanner("merchant")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">
                    Live Store Metrics (Read-Only Summary API)
                  </h3>
                  {renderTestButton("merchant_summary")}
                </div>
                <div className="field">
                  <label htmlFor="cfg-merch-summary-url">
                    Summary Endpoint URL
                  </label>
                  <input
                    id="cfg-merch-summary-url"
                    className="input mono"
                    value={merchantSummaryUrl}
                    onChange={(e) => setMerchantSummaryUrl(e.target.value)}
                    placeholder="https://untitledmerchant.com/api/summary"
                  />
                </div>
                <div className="field">
                  <label htmlFor="cfg-merch-summary-tok">
                    Summary Bearer Token (<code>DASHBOARD_SUMMARY_TOKEN</code>)
                  </label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      id="cfg-merch-summary-tok"
                      type="password"
                      className="input mono"
                      value={merchantSummaryTokenInput}
                      onChange={(e) => {
                        setMerchantSummaryTokenInput(e.target.value);
                        setClearMerchantSummaryToken(false);
                      }}
                      placeholder={
                        settings.merchantSummaryTokenConfigured &&
                        !clearMerchantSummaryToken
                          ? `Saved (${settings.merchantSummaryTokenPreview})`
                          : "Read-only Bearer token verified server-side"
                      }
                    />
                    {settings.merchantSummaryTokenConfigured &&
                      !clearMerchantSummaryToken && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-text"
                          onClick={() => {
                            setClearMerchantSummaryToken(true);
                            setMerchantSummaryTokenInput("");
                          }}
                        >
                          Clear
                        </button>
                      )}
                  </div>
                  <span className="field-hint">
                    Called strictly server-side from HomeHub with <code>Authorization: Bearer &lt;token&gt;</code>. Pulls aggregate inventory counts, open orders, and Square/eBay/Poshmark sync health (zero customer PII).
                  </span>
                </div>
                {renderTestBanner("merchant_summary")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">
                    Deploy Status via GitHub (optional)
                  </h3>
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-merch-gh-repo">
                      GitHub Repo (<code>owner/repo</code>)
                    </label>
                    <input
                      id="cfg-merch-gh-repo"
                      className="input mono"
                      value={merchantGithubRepo}
                      onChange={(e) => setMerchantGithubRepo(e.target.value)}
                      placeholder="bigbadcharlie/untitled-merchant"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-merch-gh-tok">
                      GitHub Token (only needed for private repos)
                    </label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        id="cfg-merch-gh-tok"
                        type="password"
                        className="input mono"
                        value={merchantGithubTokenInput}
                        onChange={(e) => {
                          setMerchantGithubTokenInput(e.target.value);
                          setClearMerchantGithubToken(false);
                        }}
                        placeholder={
                          settings.merchantGithubTokenConfigured &&
                          !clearMerchantGithubToken
                            ? `Saved (${settings.merchantGithubTokenPreview})`
                            : "Fine-grained PAT (Actions + Contents read)"
                        }
                      />
                      {settings.merchantGithubTokenConfigured &&
                        !clearMerchantGithubToken && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger-text"
                            onClick={() => {
                              setClearMerchantGithubToken(true);
                              setMerchantGithubTokenInput("");
                            }}
                          >
                            Clear
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="config-group">
                <h3 className="config-group-title">
                  Channel &amp; Developer Portal Links
                </h3>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-merch-sq-dash">Square Seller Dashboard</label>
                    <input
                      id="cfg-merch-sq-dash"
                      className="input mono"
                      value={merchantSquareDashboardUrl}
                      onChange={(e) =>
                        setMerchantSquareDashboardUrl(e.target.value)
                      }
                      placeholder="https://app.squareup.com/dashboard/"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-merch-sq-dev">Square Developer Console</label>
                    <input
                      id="cfg-merch-sq-dev"
                      className="input mono"
                      value={merchantSquareDevUrl}
                      onChange={(e) => setMerchantSquareDevUrl(e.target.value)}
                      placeholder="https://developer.squareup.com/apps"
                    />
                  </div>
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-merch-ebay-dash">eBay Seller Hub</label>
                    <input
                      id="cfg-merch-ebay-dash"
                      className="input mono"
                      value={merchantEbaySellerUrl}
                      onChange={(e) => setMerchantEbaySellerUrl(e.target.value)}
                      placeholder="https://www.ebay.com/sh/ovw"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-merch-ebay-dev">eBay Developer Portal</label>
                    <input
                      id="cfg-merch-ebay-dev"
                      className="input mono"
                      value={merchantEbayDevUrl}
                      onChange={(e) => setMerchantEbayDevUrl(e.target.value)}
                      placeholder="https://developer.ebay.com/my/keys"
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-merch-posh">Poshmark Closet / Seller URL</label>
                  <input
                    id="cfg-merch-posh"
                    className="input mono"
                    value={merchantPoshmarkUrl}
                    onChange={(e) => setMerchantPoshmarkUrl(e.target.value)}
                    placeholder="https://poshmark.com/closet"
                  />
                </div>
              </div>
            </>
          )}

          {tab === "apps" && (
            <>
              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">Budget</h3>
                  {renderTestButton("budget")}
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-budget-internal">Internal URL (Docker DNS)</label>
                    <input
                      id="cfg-budget-internal"
                      className="input mono"
                      value={budgetInternalUrl}
                      onChange={(e) => setBudgetInternalUrl(e.target.value)}
                      placeholder="http://budget:3000"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-budget-public">Browser URL</label>
                    <input
                      id="cfg-budget-public"
                      className="input mono"
                      value={budgetPublicUrl}
                      onChange={(e) => setBudgetPublicUrl(e.target.value)}
                      placeholder="http://budget.home.arpa"
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-budget-token">
                    Dashboard Token (optional — required if Budget passcode is on)
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      id="cfg-budget-token"
                      type="password"
                      className="input mono"
                      value={budgetTokenInput}
                      onChange={(e) => {
                        setBudgetTokenInput(e.target.value);
                        setClearBudgetToken(false);
                      }}
                      placeholder={
                        settings.budgetTokenConfigured && !clearBudgetToken
                          ? `Saved (${settings.budgetTokenPreview})`
                          : "Matches DASHBOARD_TOKEN in Budget .env"
                      }
                    />
                    {settings.budgetTokenConfigured && !clearBudgetToken && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-text"
                        onClick={() => {
                          setClearBudgetToken(true);
                          setBudgetTokenInput("");
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                {renderTestBanner("budget")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">GarageLog</h3>
                  {renderTestButton("garage")}
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-garage-internal">Internal URL (Docker DNS)</label>
                    <input
                      id="cfg-garage-internal"
                      className="input mono"
                      value={garageInternalUrl}
                      onChange={(e) => setGarageInternalUrl(e.target.value)}
                      placeholder="http://garage:3000"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-garage-public">Browser URL</label>
                    <input
                      id="cfg-garage-public"
                      className="input mono"
                      value={garagePublicUrl}
                      onChange={(e) => setGaragePublicUrl(e.target.value)}
                      placeholder="http://garage.home.arpa"
                    />
                  </div>
                </div>
                {renderTestBanner("garage")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">PinAtlas (Travel)</h3>
                  {renderTestButton("travel")}
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-travel-internal">Internal URL (Docker DNS)</label>
                    <input
                      id="cfg-travel-internal"
                      className="input mono"
                      value={travelInternalUrl}
                      onChange={(e) => setTravelInternalUrl(e.target.value)}
                      placeholder="http://travel:3000"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-travel-public">Browser URL</label>
                    <input
                      id="cfg-travel-public"
                      className="input mono"
                      value={travelPublicUrl}
                      onChange={(e) => setTravelPublicUrl(e.target.value)}
                      placeholder="http://travel.home.arpa"
                    />
                  </div>
                </div>
                {renderTestBanner("travel")}
              </div>
            </>
          )}

          {tab === "infra" && (
            <>
              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">Proxmox VE</h3>
                  {renderTestButton("proxmox")}
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-pve-url">Proxmox URL</label>
                    <input
                      id="cfg-pve-url"
                      className="input mono"
                      value={proxmoxUrl}
                      onChange={(e) => setProxmoxUrl(e.target.value)}
                      placeholder="https://192.168.86.50:8006"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-pve-node">Node Name</label>
                    <input
                      id="cfg-pve-node"
                      className="input mono"
                      value={proxmoxNode}
                      onChange={(e) => setProxmoxNode(e.target.value)}
                      placeholder="pve"
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-pve-token-id">
                    API Token ID (e.g. <code>dash@pve!readonly</code>)
                  </label>
                  <input
                    id="cfg-pve-token-id"
                    className="input mono"
                    value={proxmoxTokenId}
                    onChange={(e) => setProxmoxTokenId(e.target.value)}
                    placeholder="dash@pve!readonly"
                  />
                </div>
                <div className="field">
                  <label htmlFor="cfg-pve-secret">API Token Secret</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      id="cfg-pve-secret"
                      type="password"
                      className="input mono"
                      value={proxmoxSecretInput}
                      onChange={(e) => {
                        setProxmoxSecretInput(e.target.value);
                        setClearProxmoxSecret(false);
                      }}
                      placeholder={
                        settings.proxmoxSecretConfigured && !clearProxmoxSecret
                          ? `Saved (${settings.proxmoxSecretPreview})`
                          : "UUID secret from Proxmox Datacenter → API Tokens"
                      }
                    />
                    {settings.proxmoxSecretConfigured && !clearProxmoxSecret && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-text"
                        onClick={() => {
                          setClearProxmoxSecret(true);
                          setProxmoxSecretInput("");
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <label className="toggle-row">
                  <span>Allow self-signed HTTPS certificate (Proxmox default)</span>
                  <input
                    type="checkbox"
                    checked={proxmoxAllowInsecureTls}
                    onChange={(e) => setProxmoxAllowInsecureTls(e.target.checked)}
                  />
                </label>
                {renderTestBanner("proxmox")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">AdGuard Home</h3>
                  {renderTestButton("adguard")}
                </div>
                <div className="field">
                  <label htmlFor="cfg-ag-url">AdGuard Home URL</label>
                  <input
                    id="cfg-ag-url"
                    className="input mono"
                    value={adguardUrl}
                    onChange={(e) => setAdguardUrl(e.target.value)}
                    placeholder="http://192.168.86.51"
                  />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-ag-user">Username</label>
                    <input
                      id="cfg-ag-user"
                      className="input"
                      value={adguardUsername}
                      onChange={(e) => setAdguardUsername(e.target.value)}
                      placeholder="admin"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-ag-pass">Password</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        id="cfg-ag-pass"
                        type="password"
                        className="input"
                        value={adguardPasswordInput}
                        onChange={(e) => {
                          setAdguardPasswordInput(e.target.value);
                          setClearAdguardPassword(false);
                        }}
                        placeholder={
                          settings.adguardPasswordConfigured && !clearAdguardPassword
                            ? "•••••••• (saved)"
                            : "AdGuard password"
                        }
                      />
                      {settings.adguardPasswordConfigured && !clearAdguardPassword && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-text"
                          onClick={() => {
                            setClearAdguardPassword(true);
                            setAdguardPasswordInput("");
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {renderTestBanner("adguard")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">Docker Socket Proxy (Read-Only)</h3>
                  {renderTestButton("docker")}
                </div>
                <label className="toggle-row">
                  <span>Show live Docker container status</span>
                  <input
                    type="checkbox"
                    checked={dockerEnabled}
                    onChange={(e) => setDockerEnabled(e.target.checked)}
                  />
                </label>
                <div className="field">
                  <label htmlFor="cfg-docker-url">Proxy Endpoint</label>
                  <input
                    id="cfg-docker-url"
                    className="input mono"
                    value={dockerProxyUrl}
                    onChange={(e) => setDockerProxyUrl(e.target.value)}
                    placeholder="http://docker-socket-proxy:2375"
                  />
                  <span className="field-hint">
                    Bundled automatically in <code>docker-compose.yml</code> on an internal-only network.
                  </span>
                </div>
                {renderTestBanner("docker")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">Host Updater (Pull &amp; Rebuild)</h3>
                  {renderTestButton("updater")}
                </div>
                <label className="toggle-row">
                  <span>Enable Pull &amp; Rebuild buttons for stacks</span>
                  <input
                    type="checkbox"
                    checked={updaterEnabled}
                    onChange={(e) => setUpdaterEnabled(e.target.checked)}
                  />
                </label>
                <div className="field">
                  <label htmlFor="cfg-updater-url">Updater Endpoint</label>
                  <input
                    id="cfg-updater-url"
                    className="input mono"
                    value={updaterUrl}
                    onChange={(e) => setUpdaterUrl(e.target.value)}
                    placeholder="http://host.docker.internal:9410"
                  />
                </div>
                <div className="field">
                  <label htmlFor="cfg-updater-token">
                    Shared Token (<code>UPDATER_TOKEN</code>)
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      id="cfg-updater-token"
                      type="password"
                      className="input mono"
                      value={updaterTokenInput}
                      onChange={(e) => {
                        setUpdaterTokenInput(e.target.value);
                        setClearUpdaterToken(false);
                      }}
                      placeholder={
                        settings.updaterTokenConfigured && !clearUpdaterToken
                          ? `Saved (${settings.updaterTokenPreview})`
                          : "Matches UPDATER_TOKEN in host-updater/.env"
                      }
                    />
                    {settings.updaterTokenConfigured && !clearUpdaterToken && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-text"
                        onClick={() => {
                          setClearUpdaterToken(true);
                          setUpdaterTokenInput("");
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <span className="field-hint">
                    Runs on VM 102 as <code>ops</code> via <code>homelab-updater.service</code> (whitelisted to <code>~/homelab/apps</code>).
                  </span>
                </div>
                {renderTestBanner("updater")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">Semaphore UI (Ops &amp; Patching)</h3>
                  {renderTestButton("semaphore")}
                </div>
                <label className="toggle-row">
                  <span>Show Security &amp; Ops card (Ansible templates + Trivy scan)</span>
                  <input
                    type="checkbox"
                    checked={semaphoreEnabled}
                    onChange={(e) => setSemaphoreEnabled(e.target.checked)}
                  />
                </label>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-sem-url">Internal URL (Docker DNS)</label>
                    <input
                      id="cfg-sem-url"
                      className="input mono"
                      value={semaphoreUrl}
                      onChange={(e) => setSemaphoreUrl(e.target.value)}
                      placeholder="http://semaphore:3000"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-sem-pub">Browser URL</label>
                    <input
                      id="cfg-sem-pub"
                      className="input mono"
                      value={semaphorePublicUrl}
                      onChange={(e) => setSemaphorePublicUrl(e.target.value)}
                      placeholder="https://ops.home.arpa"
                    />
                  </div>
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-sem-token">API Token</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        id="cfg-sem-token"
                        type="password"
                        className="input mono"
                        value={semaphoreTokenInput}
                        onChange={(e) => {
                          setSemaphoreTokenInput(e.target.value);
                          setClearSemaphoreToken(false);
                        }}
                        placeholder={
                          settings.semaphoreTokenConfigured && !clearSemaphoreToken
                            ? `Saved (${settings.semaphoreTokenPreview})`
                            : "Semaphore Account → API Tokens"
                        }
                      />
                      {settings.semaphoreTokenConfigured && !clearSemaphoreToken && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-text"
                          onClick={() => {
                            setClearSemaphoreToken(true);
                            setSemaphoreTokenInput("");
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-sem-proj">Project ID (optional)</label>
                    <input
                      id="cfg-sem-proj"
                      className="input mono"
                      value={semaphoreProjectId}
                      onChange={(e) => setSemaphoreProjectId(e.target.value)}
                      placeholder="Auto-detect first project"
                    />
                  </div>
                </div>
                <span className="field-hint">
                  Create a token in Semaphore UI under <strong>Account → API Tokens</strong>. Trivy CVE totals load automatically from the Host Updater&apos;s <code>/trivy</code> endpoint.
                </span>
                {renderTestBanner("semaphore")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">
                    Downloads &amp; VPN (Mullvad Gluetun + qBittorrent)
                  </h3>
                  {renderTestButton("vpn")}
                </div>
                <label className="toggle-row">
                  <span>Show Mullvad VPN confirmation &amp; qBittorrent card</span>
                  <input
                    type="checkbox"
                    checked={vpnEnabled}
                    onChange={(e) => setVpnEnabled(e.target.checked)}
                  />
                </label>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-gluetun-url">
                      Gluetun Control URL (Docker DNS)
                    </label>
                    <input
                      id="cfg-gluetun-url"
                      className="input mono"
                      value={gluetunUrl}
                      onChange={(e) => setGluetunUrl(e.target.value)}
                      placeholder="http://gluetun:8000"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-gluetun-key">
                      Gluetun API Key (optional)
                    </label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        id="cfg-gluetun-key"
                        type="password"
                        className="input mono"
                        value={gluetunApiKeyInput}
                        onChange={(e) => {
                          setGluetunApiKeyInput(e.target.value);
                          setClearGluetunApiKey(false);
                        }}
                        placeholder={
                          settings.gluetunApiKeyConfigured && !clearGluetunApiKey
                            ? `Saved (${settings.gluetunApiKeyPreview})`
                            : "Only needed if auth/config.toml is set"
                        }
                      />
                      {settings.gluetunApiKeyConfigured && !clearGluetunApiKey && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-text"
                          onClick={() => {
                            setClearGluetunApiKey(true);
                            setGluetunApiKeyInput("");
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-qbit-url">qBittorrent Internal URL</label>
                    <input
                      id="cfg-qbit-url"
                      className="input mono"
                      value={qbitUrl}
                      onChange={(e) => setQbitUrl(e.target.value)}
                      placeholder="http://gluetun:8080"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-qbit-pub">qBittorrent Browser URL</label>
                    <input
                      id="cfg-qbit-pub"
                      className="input mono"
                      value={qbitPublicUrl}
                      onChange={(e) => setQbitPublicUrl(e.target.value)}
                      placeholder="https://qbit.home.arpa"
                    />
                  </div>
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-qbit-user">qBittorrent Username</label>
                    <input
                      id="cfg-qbit-user"
                      className="input"
                      value={qbitUsername}
                      onChange={(e) => setQbitUsername(e.target.value)}
                      placeholder="admin"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-qbit-pass">qBittorrent Password</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        id="cfg-qbit-pass"
                        type="password"
                        className="input"
                        value={qbitPasswordInput}
                        onChange={(e) => {
                          setQbitPasswordInput(e.target.value);
                          setClearQbitPassword(false);
                        }}
                        placeholder={
                          settings.qbitPasswordConfigured && !clearQbitPassword
                            ? "•••••••• (saved)"
                            : "Optional — enables live speeds & queue"
                        }
                      />
                      {settings.qbitPasswordConfigured && !clearQbitPassword && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-text"
                          onClick={() => {
                            setClearQbitPassword(true);
                            setQbitPasswordInput("");
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <span className="field-hint">
                  Queries Gluetun&apos;s control server on the internal <code>proxy</code> network to verify your live Mullvad exit IP &amp; country, plus optional qBittorrent transfer speeds and active queue.
                </span>
                {renderTestBanner("vpn")}
              </div>

              <div className="config-group">
                <div className="config-group-head">
                  <h3 className="config-group-title">Jellyfin Media Server</h3>
                  {renderTestButton("jellyfin")}
                </div>
                <label className="toggle-row">
                  <span>Show Jellyfin Media card (Now Playing, counts &amp; recent)</span>
                  <input
                    type="checkbox"
                    checked={jellyfinEnabled}
                    onChange={(e) => setJellyfinEnabled(e.target.checked)}
                  />
                </label>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-jf-url">Internal URL (LAN)</label>
                    <input
                      id="cfg-jf-url"
                      className="input mono"
                      value={jellyfinUrl}
                      onChange={(e) => setJellyfinUrl(e.target.value)}
                      placeholder="http://192.168.86.54:8096"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-jf-pub">Browser URL</label>
                    <input
                      id="cfg-jf-pub"
                      className="input mono"
                      value={jellyfinPublicUrl}
                      onChange={(e) => setJellyfinPublicUrl(e.target.value)}
                      placeholder="https://jellyfin.home.arpa"
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-jf-key">Jellyfin API Key</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      id="cfg-jf-key"
                      type="password"
                      className="input mono"
                      value={jellyfinApiKeyInput}
                      onChange={(e) => {
                        setJellyfinApiKeyInput(e.target.value);
                        setClearJellyfinApiKey(false);
                      }}
                      placeholder={
                        settings.jellyfinApiKeyConfigured && !clearJellyfinApiKey
                          ? `Saved (${settings.jellyfinApiKeyPreview})`
                          : "Jellyfin Dashboard → API Keys → +"
                      }
                    />
                    {settings.jellyfinApiKeyConfigured && !clearJellyfinApiKey && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-text"
                        onClick={() => {
                          setClearJellyfinApiKey(true);
                          setJellyfinApiKeyInput("");
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <span className="field-hint">
                    Create a key in Jellyfin under <strong>Dashboard → API Keys</strong> (e.g. name it <code>HomeHub</code>). Stored server-side in local SQLite.
                  </span>
                </div>
                {renderTestBanner("jellyfin")}
              </div>
            </>
          )}

          {tab === "services" && (
            <>
              <form className="config-group" onSubmit={handleAddService}>
                <h3 className="config-group-title">Add Quick-Launch Service</h3>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="new-svc-name">Name</label>
                    <input
                      id="new-svc-name"
                      className="input"
                      required
                      value={newSvcName}
                      onChange={(e) => setNewSvcName(e.target.value)}
                      placeholder="Home Assistant"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="new-svc-sub">Short Description</label>
                    <input
                      id="new-svc-sub"
                      className="input"
                      value={newSvcSub}
                      onChange={(e) => setNewSvcSub(e.target.value)}
                      placeholder="Smart home & cameras"
                    />
                  </div>
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="new-svc-url">Browser URL</label>
                    <input
                      id="new-svc-url"
                      className="input mono"
                      required
                      value={newSvcUrl}
                      onChange={(e) => setNewSvcUrl(e.target.value)}
                      placeholder="http://ha.home.arpa"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="new-svc-check">Health Check URL (optional)</label>
                    <input
                      id="new-svc-check"
                      className="input mono"
                      value={newSvcCheckUrl}
                      onChange={(e) => setNewSvcCheckUrl(e.target.value)}
                      placeholder="http://192.168.86.52:8123"
                    />
                  </div>
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="new-svc-cat">Category</label>
                    <select
                      id="new-svc-cat"
                      className="select"
                      value={newSvcCategory}
                      onChange={(e) =>
                        setNewSvcCategory(e.target.value as ServiceCategory)
                      }
                    >
                      {SERVICE_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="new-svc-icon">Icon</label>
                    <select
                      id="new-svc-icon"
                      className="select"
                      value={newSvcIcon}
                      onChange={(e) =>
                        setNewSvcIcon(e.target.value as ServiceIconName)
                      }
                    >
                      {SERVICE_ICONS.map((ic) => (
                        <option key={ic.value} value={ic.value}>
                          {ic.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={addingService}
                  >
                    <Plus size={14} />
                    {addingService ? "Adding…" : "Add Service"}
                  </button>
                </div>
              </form>

              <div className="config-group">
                <h3 className="config-group-title">Configured Services</h3>
                {servicesLoading ? (
                  <div className="field-hint">Loading services…</div>
                ) : services.length === 0 ? (
                  <div className="field-hint">No services configured yet.</div>
                ) : (
                  <div className="mini-list">
                    {services.map((svc) => (
                      <div key={svc.id} className="mini-row">
                        <div className="mini-row-left">
                          <input
                            type="checkbox"
                            checked={svc.enabled}
                            onChange={() => void handleToggleService(svc)}
                            aria-label={`Enable ${svc.name}`}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div className="mini-row-title">{svc.name}</div>
                            <div className="mini-row-sub mono">{svc.url}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-icon btn-sm btn-ghost btn-danger-text"
                          onClick={() => void handleDeleteService(svc.id)}
                          title={`Delete ${svc.name}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === "prefs" && (
            <>
              <div className="config-group">
                <h3 className="config-group-title">General</h3>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-title">Dashboard Name</label>
                    <input
                      id="cfg-title"
                      className="input"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-dash-url">Dash Public URL</label>
                    <input
                      id="cfg-dash-url"
                      className="input mono"
                      value={dashPublicUrl}
                      onChange={(e) => setDashPublicUrl(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-subtitle">Subtitle</label>
                  <input
                    id="cfg-subtitle"
                    className="input"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cfg-refresh">Auto-Refresh Interval (seconds)</label>
                  <input
                    id="cfg-refresh"
                    type="number"
                    min={15}
                    max={600}
                    className="input mono"
                    value={refreshIntervalSec}
                    onChange={(e) => setRefreshIntervalSec(Number(e.target.value))}
                  />
                </div>
                <label className="toggle-row">
                  <span>Blur financial balances on page load by default</span>
                  <input
                    type="checkbox"
                    checked={defaultPrivacyBlur}
                    onChange={(e) => setDefaultPrivacyBlur(e.target.checked)}
                  />
                </label>
              </div>

              <div className="config-group">
                <h3 className="config-group-title">Proxmox Alert Thresholds (%)</h3>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cfg-cpu-warn">CPU Warning %</label>
                    <input
                      id="cfg-cpu-warn"
                      type="number"
                      min={50}
                      max={99}
                      className="input mono"
                      value={cpuWarnPct}
                      onChange={(e) => setCpuWarnPct(Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cfg-ram-warn">RAM Warning %</label>
                    <input
                      id="cfg-ram-warn"
                      type="number"
                      min={50}
                      max={99}
                      className="input mono"
                      value={ramWarnPct}
                      onChange={(e) => setRamWarnPct(Number(e.target.value))}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cfg-disk-warn">SSD Disk Warning %</label>
                  <input
                    id="cfg-disk-warn"
                    type="number"
                    min={50}
                    max={99}
                    className="input mono"
                    value={diskWarnPct}
                    onChange={(e) => setDiskWarnPct(Number(e.target.value))}
                  />
                </div>
              </div>
            </>
          )}
        </div>

        <div className="drawer-footer">
          <div style={{ fontSize: 12.5 }}>
            {saveError && (
              <span style={{ color: "var(--status-danger)" }}>{saveError}</span>
            )}
            {saveNote && !saveError && (
              <span
                style={{
                  color: "var(--status-ok)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <CheckCircle2 size={14} />
                {saveNote}
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
            {tab !== "services" && (
              <button
                type="button"
                id="save-settings-btn"
                className="btn btn-primary"
                disabled={saving}
                onClick={() => void handleSaveSettings()}
              >
                {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
                Save Changes
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
