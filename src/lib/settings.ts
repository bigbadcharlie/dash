import { getDb, toPlainArray } from "./db";
import type {
  DashPublicSettings,
  ResolvedDashConfig,
  ServiceCategory,
  ServiceIconName,
  ServiceLink,
  WidgetId,
  WidgetSpan,
} from "./types";

export const DEFAULT_WIDGET_ORDER: WidgetId[] = [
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

export const DEFAULT_WIDGET_SPANS: Record<WidgetId, WidgetSpan> = {
  briefing: "full",
  budget: "third",
  garage: "third",
  travel: "third",
  merchant: "full",
  services: "full",
  proxmox: "third",
  adguard: "third",
  docker: "third",
  vpn: "half",
  jellyfin: "half",
  ops: "full",
};

const VALID_WIDGET_IDS = new Set<WidgetId>(DEFAULT_WIDGET_ORDER);
const VALID_WIDGET_SPANS = new Set<WidgetSpan>(["third", "half", "full"]);

function parseWidgetOrder(raw: string | undefined): WidgetId[] {
  if (!raw) return [...DEFAULT_WIDGET_ORDER];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...DEFAULT_WIDGET_ORDER];
    const seen = new Set<WidgetId>();
    const out: WidgetId[] = [];
    for (const item of parsed) {
      if (
        typeof item === "string" &&
        VALID_WIDGET_IDS.has(item as WidgetId) &&
        !seen.has(item as WidgetId)
      ) {
        const id = item as WidgetId;
        seen.add(id);
        out.push(id);
      }
    }
    for (const id of DEFAULT_WIDGET_ORDER) {
      if (!seen.has(id)) out.push(id);
    }
    return out;
  } catch {
    return [...DEFAULT_WIDGET_ORDER];
  }
}

function parseWidgetSpans(
  raw: string | undefined
): Partial<Record<WidgetId, WidgetSpan>> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: Partial<Record<WidgetId, WidgetSpan>> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        VALID_WIDGET_IDS.has(k as WidgetId) &&
        typeof v === "string" &&
        VALID_WIDGET_SPANS.has(v as WidgetSpan)
      ) {
        out[k as WidgetId] = v as WidgetSpan;
      }
    }
    return out;
  } catch {
    return {};
  }
}

interface SettingRow {
  key: string;
  value: string;
}

const DEFAULTS = {
  title: "HomeHub",
  subtitle: "Household & Homelab Command Center",
  refreshIntervalSec: 60,
  defaultPrivacyBlur: true,
  cpuWarnPct: 85,
  ramWarnPct: 85,
  diskWarnPct: 80,

  dashPublicUrl: "https://dash.home.arpa",
  budgetInternalUrl: "http://budget:3000",
  budgetPublicUrl: "https://budget.home.arpa",
  garageInternalUrl: "http://garage:3000",
  garagePublicUrl: "https://garage.home.arpa",
  travelInternalUrl: "http://travel:3000",
  travelPublicUrl: "https://travel.home.arpa",

  proxmoxUrl: "https://192.168.86.50:8006",
  proxmoxNode: "pve",
  proxmoxTokenId: "",
  proxmoxAllowInsecureTls: true,

  adguardUrl: "http://192.168.86.51",
  adguardUsername: "",

  dockerProxyUrl: "http://docker-socket-proxy:2375",
  dockerEnabled: true,

  updaterUrl: "http://host.docker.internal:9410",
  updaterEnabled: true,

  semaphoreUrl: "http://semaphore:3000",
  semaphorePublicUrl: "https://ops.home.arpa",
  semaphoreProjectId: "",
  semaphoreEnabled: true,

  vpnEnabled: true,
  gluetunUrl: "http://gluetun:8000",
  qbitUrl: "http://gluetun:8080",
  qbitPublicUrl: "https://qbit.home.arpa",
  qbitUsername: "admin",

  jellyfinEnabled: true,
  jellyfinUrl: "http://192.168.86.54:8096",
  jellyfinPublicUrl: "https://jellyfin.home.arpa",

  merchantEnabled: true,
  merchantName: "Untitled Merchant",
  merchantStoreUrl: "",
  merchantAppUrl: "",
  merchantFirebaseProjectId: "",
  merchantGithubRepo: "",
  merchantSummaryUrl: "",
  merchantSquareDashboardUrl: "https://app.squareup.com/dashboard/",
  merchantSquareDevUrl: "https://developer.squareup.com/apps",
  merchantEbaySellerUrl: "https://www.ebay.com/sh/ovw",
  merchantEbayDevUrl: "https://developer.ebay.com/my/keys",
  merchantPoshmarkUrl: "https://poshmark.com/closet",
};

function readRawMap(): Record<string, string> {
  const db = getDb();
  const rows = toPlainArray<SettingRow>(
    db.prepare("SELECT key, value FROM app_settings").all()
  );
  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export function setSettingKey(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    `
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `
  ).run(key, value);
}

export function deleteSettingKey(key: string): void {
  const db = getDb();
  db.prepare("DELETE FROM app_settings WHERE key = ?").run(key);
}

function maskSecret(val: string): string {
  const t = val.trim();
  if (t.length <= 8) return "••••••••";
  return `${t.slice(0, 4)}••••••${t.slice(-4)}`;
}

function resolveString(
  map: Record<string, string>,
  dbKey: string,
  envKey: string | null,
  fallback: string
): string {
  if (Object.prototype.hasOwnProperty.call(map, dbKey)) {
    return map[dbKey].trim();
  }
  if (envKey) {
    const envVal = process.env[envKey]?.trim();
    if (envVal !== undefined && envVal !== "") return envVal;
  }
  return fallback;
}

function resolveSecret(
  map: Record<string, string>,
  dbKey: string,
  envKey: string
): { value: string | null; source: "settings" | "env" | "none" } {
  const dbVal = map[dbKey]?.trim();
  if (dbVal) return { value: dbVal, source: "settings" };
  const envVal = process.env[envKey]?.trim();
  if (envVal) return { value: envVal, source: "env" };
  return { value: null, source: "none" };
}

function resolveBool(
  map: Record<string, string>,
  dbKey: string,
  envKey: string | null,
  fallback: boolean
): boolean {
  if (Object.prototype.hasOwnProperty.call(map, dbKey)) {
    return map[dbKey] === "true" || map[dbKey] === "1";
  }
  if (envKey && process.env[envKey] !== undefined) {
    const v = process.env[envKey]?.trim().toLowerCase();
    return v === "true" || v === "1" || v === "yes";
  }
  return fallback;
}

function resolveNum(
  map: Record<string, string>,
  dbKey: string,
  fallback: number,
  min: number,
  max: number
): number {
  const raw = map[dbKey];
  if (raw !== undefined) {
    const n = Number(raw);
    if (Number.isFinite(n)) {
      return Math.min(max, Math.max(min, Math.round(n)));
    }
  }
  return fallback;
}

export function getResolvedConfig(): ResolvedDashConfig {
  const map = readRawMap();

  const budgetTok = resolveSecret(map, "budget_dashboard_token", "BUDGET_DASHBOARD_TOKEN");
  const pveSec = resolveSecret(map, "proxmox_token_secret", "PROXMOX_TOKEN_SECRET");
  const agPass = resolveSecret(map, "adguard_password", "ADGUARD_PASSWORD");
  const updTok = resolveSecret(map, "updater_token", "UPDATER_TOKEN");
  const semTok = resolveSecret(map, "semaphore_token", "SEMAPHORE_API_TOKEN");
  const gluetunKey = resolveSecret(map, "gluetun_api_key", "GLUETUN_API_KEY");
  const qbitPass = resolveSecret(map, "qbit_password", "QBIT_PASSWORD");
  const jfKey = resolveSecret(map, "jellyfin_api_key", "JELLYFIN_API_KEY");
  const merchGhTok = resolveSecret(map, "merchant_github_token", "MERCHANT_GITHUB_TOKEN");
  const merchSumTok = resolveSecret(map, "merchant_summary_token", "MERCHANT_SUMMARY_TOKEN");

  return {
    title: resolveString(map, "title", null, DEFAULTS.title) || DEFAULTS.title,
    subtitle: resolveString(map, "subtitle", null, DEFAULTS.subtitle) || DEFAULTS.subtitle,
    refreshIntervalSec: resolveNum(map, "refresh_interval_sec", DEFAULTS.refreshIntervalSec, 15, 600),
    defaultPrivacyBlur: resolveBool(map, "default_privacy_blur", null, DEFAULTS.defaultPrivacyBlur),
    cpuWarnPct: resolveNum(map, "cpu_warn_pct", DEFAULTS.cpuWarnPct, 50, 99),
    ramWarnPct: resolveNum(map, "ram_warn_pct", DEFAULTS.ramWarnPct, 50, 99),
    diskWarnPct: resolveNum(map, "disk_warn_pct", DEFAULTS.diskWarnPct, 50, 99),
    widgetOrder: parseWidgetOrder(map["widget_order"]),
    widgetSpans: parseWidgetSpans(map["widget_spans"]),

    dashPublicUrl: resolveString(map, "dash_public_url", "DASH_PUBLIC_URL", DEFAULTS.dashPublicUrl),
    budgetInternalUrl: resolveString(map, "budget_internal_url", "BUDGET_INTERNAL_URL", DEFAULTS.budgetInternalUrl),
    budgetPublicUrl: resolveString(map, "budget_public_url", "BUDGET_PUBLIC_URL", DEFAULTS.budgetPublicUrl),
    budgetToken: budgetTok.value,
    budgetTokenConfigured: Boolean(budgetTok.value),
    budgetTokenSource: budgetTok.source,
    budgetTokenPreview: budgetTok.value ? maskSecret(budgetTok.value) : null,

    garageInternalUrl: resolveString(map, "garage_internal_url", "GARAGE_INTERNAL_URL", DEFAULTS.garageInternalUrl),
    garagePublicUrl: resolveString(map, "garage_public_url", "GARAGE_PUBLIC_URL", DEFAULTS.garagePublicUrl),

    travelInternalUrl: resolveString(map, "travel_internal_url", "TRAVEL_INTERNAL_URL", DEFAULTS.travelInternalUrl),
    travelPublicUrl: resolveString(map, "travel_public_url", "TRAVEL_PUBLIC_URL", DEFAULTS.travelPublicUrl),

    proxmoxUrl: resolveString(map, "proxmox_url", "PROXMOX_URL", DEFAULTS.proxmoxUrl),
    proxmoxNode: resolveString(map, "proxmox_node", "PROXMOX_NODE", DEFAULTS.proxmoxNode),
    proxmoxTokenId: resolveString(map, "proxmox_token_id", "PROXMOX_TOKEN_ID", DEFAULTS.proxmoxTokenId),
    proxmoxTokenSecret: pveSec.value,
    proxmoxSecretConfigured: Boolean(pveSec.value),
    proxmoxSecretSource: pveSec.source,
    proxmoxSecretPreview: pveSec.value ? maskSecret(pveSec.value) : null,
    proxmoxAllowInsecureTls: resolveBool(
      map,
      "proxmox_allow_insecure_tls",
      "PROXMOX_ALLOW_INSECURE_TLS",
      DEFAULTS.proxmoxAllowInsecureTls
    ),

    adguardUrl: resolveString(map, "adguard_url", "ADGUARD_URL", DEFAULTS.adguardUrl),
    adguardUsername: resolveString(map, "adguard_username", "ADGUARD_USERNAME", DEFAULTS.adguardUsername),
    adguardPassword: agPass.value,
    adguardPasswordConfigured: Boolean(agPass.value),
    adguardPasswordSource: agPass.source,

    dockerProxyUrl: resolveString(map, "docker_proxy_url", "DOCKER_PROXY_URL", DEFAULTS.dockerProxyUrl),
    dockerEnabled: resolveBool(map, "docker_enabled", null, DEFAULTS.dockerEnabled),

    updaterUrl: resolveString(map, "updater_url", "UPDATER_URL", DEFAULTS.updaterUrl),
    updaterEnabled: resolveBool(map, "updater_enabled", null, DEFAULTS.updaterEnabled),
    updaterToken: updTok.value,
    updaterTokenConfigured: Boolean(updTok.value),
    updaterTokenSource: updTok.source,
    updaterTokenPreview: updTok.value ? maskSecret(updTok.value) : null,

    semaphoreUrl: resolveString(map, "semaphore_url", "SEMAPHORE_URL", DEFAULTS.semaphoreUrl),
    semaphorePublicUrl: resolveString(map, "semaphore_public_url", "SEMAPHORE_PUBLIC_URL", DEFAULTS.semaphorePublicUrl),
    semaphoreProjectId: resolveString(map, "semaphore_project_id", "SEMAPHORE_PROJECT_ID", DEFAULTS.semaphoreProjectId),
    semaphoreEnabled: resolveBool(map, "semaphore_enabled", null, DEFAULTS.semaphoreEnabled),
    semaphoreToken: semTok.value,
    semaphoreTokenConfigured: Boolean(semTok.value),
    semaphoreTokenSource: semTok.source,
    semaphoreTokenPreview: semTok.value ? maskSecret(semTok.value) : null,

    vpnEnabled: resolveBool(map, "vpn_enabled", null, DEFAULTS.vpnEnabled),
    gluetunUrl: resolveString(map, "gluetun_url", "GLUETUN_URL", DEFAULTS.gluetunUrl),
    gluetunApiKey: gluetunKey.value,
    gluetunApiKeyConfigured: Boolean(gluetunKey.value),
    gluetunApiKeySource: gluetunKey.source,
    gluetunApiKeyPreview: gluetunKey.value ? maskSecret(gluetunKey.value) : null,
    qbitUrl: resolveString(map, "qbit_url", "QBIT_URL", DEFAULTS.qbitUrl),
    qbitPublicUrl: resolveString(map, "qbit_public_url", "QBIT_PUBLIC_URL", DEFAULTS.qbitPublicUrl),
    qbitUsername: resolveString(map, "qbit_username", "QBIT_USERNAME", DEFAULTS.qbitUsername),
    qbitPassword: qbitPass.value,
    qbitPasswordConfigured: Boolean(qbitPass.value),
    qbitPasswordSource: qbitPass.source,

    jellyfinEnabled: resolveBool(map, "jellyfin_enabled", null, DEFAULTS.jellyfinEnabled),
    jellyfinUrl: resolveString(map, "jellyfin_url", "JELLYFIN_URL", DEFAULTS.jellyfinUrl),
    jellyfinPublicUrl: resolveString(map, "jellyfin_public_url", "JELLYFIN_PUBLIC_URL", DEFAULTS.jellyfinPublicUrl),
    jellyfinApiKey: jfKey.value,
    jellyfinApiKeyConfigured: Boolean(jfKey.value),
    jellyfinApiKeySource: jfKey.source,
    jellyfinApiKeyPreview: jfKey.value ? maskSecret(jfKey.value) : null,

    merchantEnabled: resolveBool(map, "merchant_enabled", null, DEFAULTS.merchantEnabled),
    merchantName: resolveString(map, "merchant_name", "MERCHANT_NAME", DEFAULTS.merchantName) || DEFAULTS.merchantName,
    merchantStoreUrl: resolveString(map, "merchant_store_url", "MERCHANT_STORE_URL", DEFAULTS.merchantStoreUrl),
    merchantAppUrl: resolveString(map, "merchant_app_url", "MERCHANT_APP_URL", DEFAULTS.merchantAppUrl),
    merchantFirebaseProjectId: resolveString(map, "merchant_firebase_project_id", "MERCHANT_FIREBASE_PROJECT_ID", DEFAULTS.merchantFirebaseProjectId),
    merchantGithubRepo: resolveString(map, "merchant_github_repo", "MERCHANT_GITHUB_REPO", DEFAULTS.merchantGithubRepo),
    merchantGithubToken: merchGhTok.value,
    merchantGithubTokenConfigured: Boolean(merchGhTok.value),
    merchantGithubTokenSource: merchGhTok.source,
    merchantGithubTokenPreview: merchGhTok.value ? maskSecret(merchGhTok.value) : null,
    merchantSummaryUrl: resolveString(map, "merchant_summary_url", "MERCHANT_SUMMARY_URL", DEFAULTS.merchantSummaryUrl),
    merchantSummaryToken: merchSumTok.value,
    merchantSummaryTokenConfigured: Boolean(merchSumTok.value),
    merchantSummaryTokenSource: merchSumTok.source,
    merchantSummaryTokenPreview: merchSumTok.value ? maskSecret(merchSumTok.value) : null,
    merchantSquareDashboardUrl: resolveString(map, "merchant_square_dashboard_url", null, DEFAULTS.merchantSquareDashboardUrl) || DEFAULTS.merchantSquareDashboardUrl,
    merchantSquareDevUrl: resolveString(map, "merchant_square_dev_url", null, DEFAULTS.merchantSquareDevUrl) || DEFAULTS.merchantSquareDevUrl,
    merchantEbaySellerUrl: resolveString(map, "merchant_ebay_seller_url", null, DEFAULTS.merchantEbaySellerUrl) || DEFAULTS.merchantEbaySellerUrl,
    merchantEbayDevUrl: resolveString(map, "merchant_ebay_dev_url", null, DEFAULTS.merchantEbayDevUrl) || DEFAULTS.merchantEbayDevUrl,
    merchantPoshmarkUrl: resolveString(map, "merchant_poshmark_url", null, DEFAULTS.merchantPoshmarkUrl) || DEFAULTS.merchantPoshmarkUrl,
  };
}

export function getPublicSettings(): DashPublicSettings {
  const full = getResolvedConfig();
  const {
    budgetToken: _bt,
    proxmoxTokenSecret: _ps,
    adguardPassword: _ap,
    updaterToken: _ut,
    semaphoreToken: _st,
    gluetunApiKey: _gk,
    qbitPassword: _qp,
    jellyfinApiKey: _jf,
    merchantGithubToken: _mgt,
    merchantSummaryToken: _mst,
    ...pub
  } = full;
  void _bt;
  void _ps;
  void _ap;
  void _ut;
  void _st;
  void _gk;
  void _qp;
  void _jf;
  void _mgt;
  void _mst;
  return pub;
}

export function updateSettings(payload: Record<string, unknown>): DashPublicSettings {
  const stringMap: Array<[string, string]> = [
    ["title", "title"],
    ["subtitle", "subtitle"],
    ["dashPublicUrl", "dash_public_url"],
    ["budgetInternalUrl", "budget_internal_url"],
    ["budgetPublicUrl", "budget_public_url"],
    ["garageInternalUrl", "garage_internal_url"],
    ["garagePublicUrl", "garage_public_url"],
    ["travelInternalUrl", "travel_internal_url"],
    ["travelPublicUrl", "travel_public_url"],
    ["proxmoxUrl", "proxmox_url"],
    ["proxmoxNode", "proxmox_node"],
    ["proxmoxTokenId", "proxmox_token_id"],
    ["adguardUrl", "adguard_url"],
    ["adguardUsername", "adguard_username"],
    ["dockerProxyUrl", "docker_proxy_url"],
    ["updaterUrl", "updater_url"],
    ["semaphoreUrl", "semaphore_url"],
    ["semaphorePublicUrl", "semaphore_public_url"],
    ["semaphoreProjectId", "semaphore_project_id"],
    ["gluetunUrl", "gluetun_url"],
    ["qbitUrl", "qbit_url"],
    ["qbitPublicUrl", "qbit_public_url"],
    ["qbitUsername", "qbit_username"],
    ["jellyfinUrl", "jellyfin_url"],
    ["jellyfinPublicUrl", "jellyfin_public_url"],
    ["merchantName", "merchant_name"],
    ["merchantStoreUrl", "merchant_store_url"],
    ["merchantAppUrl", "merchant_app_url"],
    ["merchantFirebaseProjectId", "merchant_firebase_project_id"],
    ["merchantGithubRepo", "merchant_github_repo"],
    ["merchantSummaryUrl", "merchant_summary_url"],
    ["merchantSquareDashboardUrl", "merchant_square_dashboard_url"],
    ["merchantSquareDevUrl", "merchant_square_dev_url"],
    ["merchantEbaySellerUrl", "merchant_ebay_seller_url"],
    ["merchantEbayDevUrl", "merchant_ebay_dev_url"],
    ["merchantPoshmarkUrl", "merchant_poshmark_url"],
  ];

  for (const [field, dbKey] of stringMap) {
    if (typeof payload[field] === "string") {
      setSettingKey(dbKey, (payload[field] as string).trim());
    }
  }

  const boolMap: Array<[string, string]> = [
    ["defaultPrivacyBlur", "default_privacy_blur"],
    ["proxmoxAllowInsecureTls", "proxmox_allow_insecure_tls"],
    ["dockerEnabled", "docker_enabled"],
    ["updaterEnabled", "updater_enabled"],
    ["semaphoreEnabled", "semaphore_enabled"],
    ["vpnEnabled", "vpn_enabled"],
    ["jellyfinEnabled", "jellyfin_enabled"],
    ["merchantEnabled", "merchant_enabled"],
  ];
  for (const [field, dbKey] of boolMap) {
    if (typeof payload[field] === "boolean") {
      setSettingKey(dbKey, payload[field] ? "true" : "false");
    }
  }

  const numMap: Array<[string, string, number, number]> = [
    ["refreshIntervalSec", "refresh_interval_sec", 15, 600],
    ["cpuWarnPct", "cpu_warn_pct", 50, 99],
    ["ramWarnPct", "ram_warn_pct", 50, 99],
    ["diskWarnPct", "disk_warn_pct", 50, 99],
  ];
  for (const [field, dbKey, min, max] of numMap) {
    if (typeof payload[field] === "number" && Number.isFinite(payload[field])) {
      const clamped = Math.min(max, Math.max(min, Math.round(payload[field] as number)));
      setSettingKey(dbKey, String(clamped));
    }
  }

  // Secret fields: only overwrite when explicitly provided, or clear when clearFlag is set
  const secretMap: Array<[string, string, string]> = [
    ["budgetToken", "clearBudgetToken", "budget_dashboard_token"],
    ["proxmoxTokenSecret", "clearProxmoxSecret", "proxmox_token_secret"],
    ["adguardPassword", "clearAdguardPassword", "adguard_password"],
    ["updaterToken", "clearUpdaterToken", "updater_token"],
    ["semaphoreToken", "clearSemaphoreToken", "semaphore_token"],
    ["gluetunApiKey", "clearGluetunApiKey", "gluetun_api_key"],
    ["qbitPassword", "clearQbitPassword", "qbit_password"],
    ["jellyfinApiKey", "clearJellyfinApiKey", "jellyfin_api_key"],
    ["merchantGithubToken", "clearMerchantGithubToken", "merchant_github_token"],
    ["merchantSummaryToken", "clearMerchantSummaryToken", "merchant_summary_token"],
  ];
  for (const [field, clearFlag, dbKey] of secretMap) {
    if (payload[clearFlag] === true) {
      deleteSettingKey(dbKey);
    } else if (typeof payload[field] === "string" && (payload[field] as string).trim().length > 0) {
      setSettingKey(dbKey, (payload[field] as string).trim());
    }
  }

  if (payload.resetWidgetLayout === true) {
    deleteSettingKey("widget_order");
    deleteSettingKey("widget_spans");
  } else {
    if (Array.isArray(payload.widgetOrder)) {
      const cleanOrder = parseWidgetOrder(JSON.stringify(payload.widgetOrder));
      setSettingKey("widget_order", JSON.stringify(cleanOrder));
    }
    if (
      payload.widgetSpans &&
      typeof payload.widgetSpans === "object" &&
      !Array.isArray(payload.widgetSpans)
    ) {
      const cleanSpans = parseWidgetSpans(JSON.stringify(payload.widgetSpans));
      setSettingKey("widget_spans", JSON.stringify(cleanSpans));
    }
  }

  return getPublicSettings();
}

const VALID_CATEGORIES = new Set<ServiceCategory>([
  "smart_home",
  "media",
  "infrastructure",
  "apps",
  "other",
]);

const VALID_ICONS = new Set<ServiceIconName>([
  "home",
  "tv",
  "camera",
  "boxes",
  "server",
  "shield",
  "globe",
  "wrench",
  "wallet",
  "compass",
  "terminal",
  "database",
]);

export function listServiceLinks(includeDisabled = false): ServiceLink[] {
  const db = getDb();
  const where = includeDisabled ? "" : "WHERE enabled = 1";
  const rows = toPlainArray<{
    id: number;
    name: string;
    subtitle: string;
    url: string;
    check_url: string | null;
    category: string;
    icon: string;
    enabled: number;
    sort_order: number;
  }>(
    db
      .prepare(
        `
        SELECT id, name, subtitle, url, check_url, category, icon, enabled, sort_order
        FROM service_links
        ${where}
        ORDER BY sort_order ASC, id ASC
      `
      )
      .all()
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    subtitle: r.subtitle || "",
    url: r.url,
    check_url: r.check_url || null,
    category: VALID_CATEGORIES.has(r.category as ServiceCategory)
      ? (r.category as ServiceCategory)
      : "other",
    icon: VALID_ICONS.has(r.icon as ServiceIconName)
      ? (r.icon as ServiceIconName)
      : "globe",
    enabled: Boolean(r.enabled),
    sort_order: r.sort_order,
  }));
}

export function createServiceLink(input: {
  name: string;
  subtitle?: string;
  url: string;
  check_url?: string | null;
  category?: string;
  icon?: string;
  enabled?: boolean;
  sort_order?: number;
}): ServiceLink {
  const db = getDb();
  const name = input.name.trim();
  const url = input.url.trim();
  if (!name || !url) {
    throw new Error("Service name and URL are required.");
  }
  const subtitle = (input.subtitle || "").trim();
  const checkUrl = input.check_url?.trim() || null;
  const category: ServiceCategory = VALID_CATEGORIES.has(input.category as ServiceCategory)
    ? (input.category as ServiceCategory)
    : "other";
  const icon: ServiceIconName = VALID_ICONS.has(input.icon as ServiceIconName)
    ? (input.icon as ServiceIconName)
    : "globe";
  const enabled = input.enabled === false ? 0 : 1;
  const sortOrder = Number.isFinite(input.sort_order) ? Number(input.sort_order) : 100;

  const res = db
    .prepare(
      `
      INSERT INTO service_links (name, subtitle, url, check_url, category, icon, enabled, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
    )
    .run(name, subtitle, url, checkUrl, category, icon, enabled, sortOrder);

  return {
    id: Number(res.lastInsertRowid),
    name,
    subtitle,
    url,
    check_url: checkUrl,
    category,
    icon,
    enabled: Boolean(enabled),
    sort_order: sortOrder,
  };
}

export function updateServiceLink(
  id: number,
  input: Partial<{
    name: string;
    subtitle: string;
    url: string;
    check_url: string | null;
    category: string;
    icon: string;
    enabled: boolean;
    sort_order: number;
  }>
): ServiceLink | null {
  const db = getDb();
  const existing = listServiceLinks(true).find((s) => s.id === id);
  if (!existing) return null;

  const name = typeof input.name === "string" && input.name.trim() ? input.name.trim() : existing.name;
  const subtitle = typeof input.subtitle === "string" ? input.subtitle.trim() : existing.subtitle;
  const url = typeof input.url === "string" && input.url.trim() ? input.url.trim() : existing.url;
  const checkUrl =
    input.check_url !== undefined
      ? input.check_url?.trim() || null
      : existing.check_url;
  const category: ServiceCategory =
    input.category && VALID_CATEGORIES.has(input.category as ServiceCategory)
      ? (input.category as ServiceCategory)
      : existing.category;
  const icon: ServiceIconName =
    input.icon && VALID_ICONS.has(input.icon as ServiceIconName)
      ? (input.icon as ServiceIconName)
      : existing.icon;
  const enabled = typeof input.enabled === "boolean" ? input.enabled : existing.enabled;
  const sortOrder =
    typeof input.sort_order === "number" && Number.isFinite(input.sort_order)
      ? input.sort_order
      : existing.sort_order;

  db.prepare(
    `
    UPDATE service_links
    SET name = ?, subtitle = ?, url = ?, check_url = ?, category = ?, icon = ?, enabled = ?, sort_order = ?, updated_at = datetime('now')
    WHERE id = ?
  `
  ).run(name, subtitle, url, checkUrl, category, icon, enabled ? 1 : 0, sortOrder, id);

  return {
    id,
    name,
    subtitle,
    url,
    check_url: checkUrl,
    category,
    icon,
    enabled,
    sort_order: sortOrder,
  };
}

export function deleteServiceLink(id: number): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM service_links WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
