export type IntegrationState = "ok" | "unconfigured" | "error";

export type ServiceCategory = "smart_home" | "media" | "infrastructure" | "apps" | "other";

export type ServiceIconName =
  | "home"
  | "tv"
  | "camera"
  | "boxes"
  | "server"
  | "shield"
  | "globe"
  | "wrench"
  | "wallet"
  | "compass"
  | "terminal"
  | "database";

export interface ServiceLink {
  id: number;
  name: string;
  subtitle: string;
  url: string;
  check_url: string | null;
  category: ServiceCategory;
  icon: ServiceIconName;
  enabled: boolean;
  sort_order: number;
}

export interface ServiceLinkWithStatus extends ServiceLink {
  reachability: "online" | "offline" | "unchecked";
  latencyMs: number | null;
  statusCode: number | null;
  checkError?: string | null;
}

export type WidgetId =
  | "briefing"
  | "budget"
  | "garage"
  | "travel"
  | "merchant"
  | "services"
  | "proxmox"
  | "adguard"
  | "docker"
  | "vpn"
  | "jellyfin"
  | "ops";

export type WidgetSpan = "third" | "half" | "full";

export interface DashPublicSettings {
  title: string;
  subtitle: string;
  refreshIntervalSec: number;
  defaultPrivacyBlur: boolean;
  cpuWarnPct: number;
  ramWarnPct: number;
  diskWarnPct: number;
  widgetOrder: WidgetId[];
  widgetSpans: Partial<Record<WidgetId, WidgetSpan>>;

  // Personal apps
  dashPublicUrl: string;
  budgetInternalUrl: string;
  budgetPublicUrl: string;
  budgetTokenConfigured: boolean;
  budgetTokenSource: "settings" | "env" | "none";
  budgetTokenPreview: string | null;

  garageInternalUrl: string;
  garagePublicUrl: string;

  travelInternalUrl: string;
  travelPublicUrl: string;

  // Infrastructure
  proxmoxUrl: string;
  proxmoxNode: string;
  proxmoxTokenId: string;
  proxmoxSecretConfigured: boolean;
  proxmoxSecretSource: "settings" | "env" | "none";
  proxmoxSecretPreview: string | null;
  proxmoxAllowInsecureTls: boolean;

  adguardUrl: string;
  adguardUsername: string;
  adguardPasswordConfigured: boolean;
  adguardPasswordSource: "settings" | "env" | "none";

  dockerProxyUrl: string;
  dockerEnabled: boolean;

  updaterUrl: string;
  updaterEnabled: boolean;
  updaterTokenConfigured: boolean;
  updaterTokenSource: "settings" | "env" | "none";
  updaterTokenPreview: string | null;

  semaphoreUrl: string;
  semaphorePublicUrl: string;
  semaphoreProjectId: string;
  semaphoreEnabled: boolean;
  semaphoreTokenConfigured: boolean;
  semaphoreTokenSource: "settings" | "env" | "none";
  semaphoreTokenPreview: string | null;

  // Downloads & VPN (Gluetun Mullvad + qBittorrent)
  vpnEnabled: boolean;
  gluetunUrl: string;
  gluetunApiKeyConfigured: boolean;
  gluetunApiKeySource: "settings" | "env" | "none";
  gluetunApiKeyPreview: string | null;
  qbitUrl: string;
  qbitPublicUrl: string;
  qbitUsername: string;
  qbitPasswordConfigured: boolean;
  qbitPasswordSource: "settings" | "env" | "none";

  // Jellyfin Media Server
  jellyfinEnabled: boolean;
  jellyfinUrl: string;
  jellyfinPublicUrl: string;
  jellyfinApiKeyConfigured: boolean;
  jellyfinApiKeySource: "settings" | "env" | "none";
  jellyfinApiKeyPreview: string | null;

  // Production Webstore (Untitled Merchant on Firebase)
  merchantEnabled: boolean;
  merchantName: string;
  merchantStoreUrl: string;
  merchantAppUrl: string;
  merchantFirebaseProjectId: string;
  merchantGithubRepo: string;
  merchantGithubTokenConfigured: boolean;
  merchantGithubTokenSource: "settings" | "env" | "none";
  merchantGithubTokenPreview: string | null;
  merchantSummaryUrl: string;
  merchantSummaryTokenConfigured: boolean;
  merchantSummaryTokenSource: "settings" | "env" | "none";
  merchantSummaryTokenPreview: string | null;
  merchantSquareDashboardUrl: string;
  merchantSquareDevUrl: string;
  merchantEbaySellerUrl: string;
  merchantEbayDevUrl: string;
  merchantPoshmarkUrl: string;
}

export interface ResolvedDashConfig extends DashPublicSettings {
  budgetToken: string | null;
  proxmoxTokenSecret: string | null;
  adguardPassword: string | null;
  updaterToken: string | null;
  semaphoreToken: string | null;
  gluetunApiKey: string | null;
  qbitPassword: string | null;
  jellyfinApiKey: string | null;
  merchantGithubToken: string | null;
  merchantSummaryToken: string | null;
}

export interface BudgetSummary {
  app: "budget";
  generatedAt: string;
  currencySymbol: string;
  safetyBuffer: number;
  passcodeEnabled: boolean;
  currentPeriod: {
    id: string;
    label: string;
    shortLabel: string;
    cycle: 1 | 15;
    effectiveStartingBalance: number | null;
    currentBalance: number | null;
    realSafeToSpend: number | null;
    projectedEndingBalance: number | null;
    remainingUnpaidExpenses: number;
    totalExpenses: number;
    billCount: number;
    paidCount: number;
    unpaidCount: number;
    cushionStatus: "healthy" | "low" | "overdraft" | "unset";
    realCushionStatus: "healthy" | "low" | "overdraft" | "unset";
    upcomingUnpaid: Array<{
      id: number;
      name: string;
      category: string;
      dueDay: number | null;
      amount: number;
      autopay: boolean;
    }>;
  };
  netWorth: {
    netWorth: number;
    totalAssets: number;
    totalDebts: number;
    liquidCash: number;
    investments: number;
    accountCount: number;
    lastUpdated: string | null;
  };
}

export interface GarageSummary {
  app: "garage";
  generatedAt: string;
  distanceUnit: "mi" | "km";
  currencySymbol: string;
  vehicleCount: number;
  recordCount: number;
  totalSpend: number;
  overdueCount: number;
  dueSoonCount: number;
  alerts: Array<{
    id: string;
    kind: "maintenance" | "inspection" | "registration";
    urgency: "overdue" | "due_soon";
    vehicleId: number;
    vehicleName: string;
    title: string;
    detail: string | null;
  }>;
  recentService: {
    id: number;
    vehicleName: string;
    title: string;
    category: string;
    serviceDate: string;
    cost: number | null;
    mileage: number | null;
  } | null;
}

export interface TravelSummary {
  app: "travel";
  generatedAt: string;
  atlasTitle: string;
  distanceUnit: "mi" | "km";
  countriesVisited: number;
  worldTotalCountries: number;
  worldPct: number;
  usStatesVisited: number;
  usStatesTotal: number;
  pinsVisited: number;
  pinsLived: number;
  pinsWishlist: number;
  tripCount: number;
  airportCount: number;
  totalTripDistanceKm: number;
  recentTrip: {
    id: number;
    name: string;
    startDate: string | null;
    endDate: string | null;
    stopCount: number;
  } | null;
  wishlistHighlights: Array<{
    id: number;
    title: string;
    countryName: string | null;
  }>;
}

export interface ProxmoxGuest {
  vmid: number;
  name: string;
  type: "qemu" | "lxc";
  status: string;
  cpuPct: number;
  memUsedBytes: number;
  memTotalBytes: number;
  uptimeSec: number;
  ip?: string | null;
}

export interface ProxmoxSummary {
  node: string;
  pveVersion: string | null;
  uptimeSec: number;
  cpuPct: number;
  cpuCores: number;
  loadAvg: [number, number, number] | null;
  memUsedBytes: number;
  memTotalBytes: number;
  memPct: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
  diskPct: number;
  guests: ProxmoxGuest[];
  runningGuests: number;
  totalGuests: number;
}

export interface AdGuardSummary {
  protectionEnabled: boolean;
  running: boolean;
  version: string | null;
  dnsQueries: number;
  blockedFiltering: number;
  blockedPct: number;
  avgProcessingMs: number;
  replacedSafebrowsing: number;
  replacedParental: number;
}

export interface DockerContainerItem {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  health: "healthy" | "unhealthy" | "starting" | "none";
  created: number;
  composeProject?: string | null;
  composeService?: string | null;
  networks?: string[];
  ports?: string[];
}

export interface DockerSummary {
  total: number;
  running: number;
  stopped: number;
  unhealthy: number;
  containers: DockerContainerItem[];
}

export interface CaddyRouteItem {
  host: string;
  url: string;
  upstream: string;
  targetHost: string;
  targetPort: string | null;
  targetKind: "docker" | "lan";
  tlsMode: "step-ca" | "https" | "internal" | "http";
}

export interface CaddyTopologySummary {
  available: boolean;
  path?: string | null;
  updatedAt?: string | null;
  routes: CaddyRouteItem[];
}

export interface ModuleResult<T> {
  state: IntegrationState;
  data: T | null;
  error: string | null;
  latencyMs: number | null;
  fetchedAt: string;
}

export interface AttentionItem {
  id: string;
  severity: "critical" | "warning" | "info";
  source:
    | "budget"
    | "garage"
    | "proxmox"
    | "adguard"
    | "docker"
    | "semaphore"
    | "vpn"
    | "merchant";
  sourceLabel: string;
  title: string;
  detail: string;
  href: string | null;
}

export interface UpdaterStack {
  name: string;
  mode: "git" | "image";
  branch: string | null;
  commit: string | null;
  subject: string | null;
  busy: boolean;
  activeJobId: string | null;
  lastJob: {
    jobId: string;
    status: "running" | "succeeded" | "failed";
    startedAt: string;
    finishedAt: string | null;
    exitCode: number | null;
  } | null;
}

export interface UpdaterSummary {
  appsDir: string;
  stacks: UpdaterStack[];
}

export interface UpdaterJob {
  jobId: string;
  stack: string;
  mode: "git" | "image";
  status: "running" | "succeeded" | "failed";
  startedAt: string;
  finishedAt: string | null;
  exitCode: number | null;
  output: string;
}

export interface SemaphoreTemplate {
  id: number;
  name: string;
  playbook: string;
  description: string | null;
  lastTaskId: number | null;
  lastTaskStatus: string | null;
  lastTaskAt: string | null;
}

export interface SemaphoreTaskRun {
  id: number;
  templateId: number;
  templateName: string;
  status: string;
  created: string | null;
  start: string | null;
  end: string | null;
  userName: string | null;
}

export interface TrivyImageReport {
  image: string;
  critical: number;
  high: number;
  pkgs: string[];
}

export interface TrivyScanSummary {
  available: boolean;
  scannedAt: string | null;
  totalCritical: number;
  totalHigh: number;
  cleanCount: number;
  totalImages: number;
  images: TrivyImageReport[];
}

export interface SemaphoreSummary {
  projectId: number;
  projectName: string;
  templates: SemaphoreTemplate[];
  recentTasks: SemaphoreTaskRun[];
  trivy: TrivyScanSummary | null;
}

export interface MerchantEndpointProbe {
  label: string;
  url: string;
  reachability: "online" | "offline" | "unconfigured";
  statusCode: number | null;
  latencyMs: number | null;
  error: string | null;
}

export interface MerchantDeployStatus {
  repo: string;
  workflowName: string | null;
  status: "success" | "failure" | "running" | "neutral" | "unknown";
  conclusion: string | null;
  commitSha: string | null;
  commitMessage: string | null;
  updatedAt: string | null;
  htmlUrl: string | null;
  error: string | null;
}

export interface MerchantChannelStatus {
  key: string;
  name: string;
  status: "ok" | "syncing" | "warn" | "error" | "disconnected";
  listedCount: number | null;
  pendingCount: number | null;
  errorCount: number | null;
  lastSyncAt: string | null;
  detail: string | null;
}

export interface MerchantLiveAlert {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string | null;
  href: string | null;
}

export interface MerchantLiveStats {
  generatedAt: string | null;
  currencySymbol: string;
  inventory: {
    totalItems: number | null;
    activeCount: number | null;
    draftCount: number | null;
    lowStockCount: number | null;
    outOfStockCount: number | null;
    unsyncedCount: number | null;
  } | null;
  orders: {
    pendingFulfillment: number | null;
    todayCount: number | null;
    mtdCount: number | null;
    mtdRevenue: number | null;
  } | null;
  channels: MerchantChannelStatus[];
  alerts: MerchantLiveAlert[];
}

export interface MerchantSummary {
  name: string;
  firebaseProjectId: string | null;
  storeProbe: MerchantEndpointProbe | null;
  appProbe: MerchantEndpointProbe | null;
  deploy: MerchantDeployStatus | null;
  liveStats: MerchantLiveStats | null;
  liveStatsError: string | null;
}

export interface TorrentQueueItem {
  hash: string;
  name: string;
  state: string;
  progress: number;
  dlspeed: number;
  upspeed: number;
  eta: number;
  size: number;
}

export interface DownloadsVpnSummary {
  vpn: {
    configured: boolean;
    connected: boolean;
    status: string | null;
    publicIp: string | null;
    country: string | null;
    region: string | null;
    city: string | null;
    organization: string | null;
    error: string | null;
  };
  qbit: {
    configured: boolean;
    connected: boolean;
    dlSpeedBytes: number;
    upSpeedBytes: number;
    altSpeedEnabled: boolean;
    activeCount: number;
    downloadingCount: number;
    seedingCount: number;
    pausedCount: number;
    totalCount: number;
    torrents: TorrentQueueItem[];
    error: string | null;
  };
}

export interface JellyfinSessionItem {
  id: string;
  userName: string;
  client: string;
  deviceName: string;
  title: string;
  subtitle: string | null;
  itemType: string;
  isPaused: boolean;
  playMethod: "DirectPlay" | "DirectStream" | "Transcode" | "Unknown";
  progressPct: number;
}

export interface JellyfinRecentItem {
  id: string;
  title: string;
  subtitle: string | null;
  itemType: string;
  dateCreated: string | null;
  year: number | null;
}

export interface JellyfinSummary {
  serverName: string;
  version: string | null;
  movieCount: number;
  seriesCount: number;
  episodeCount: number;
  activeStreams: number;
  transcodingStreams: number;
  sessions: JellyfinSessionItem[];
  recentItems: JellyfinRecentItem[];
}

export interface DashboardPayload {
  generatedAt: string;
  fromCache: boolean;
  settings: DashPublicSettings;
  attention: AttentionItem[];
  apps: {
    budget: ModuleResult<BudgetSummary>;
    garage: ModuleResult<GarageSummary>;
    travel: ModuleResult<TravelSummary>;
  };
  merchant: ModuleResult<MerchantSummary>;
  infra: {
    proxmox: ModuleResult<ProxmoxSummary>;
    adguard: ModuleResult<AdGuardSummary>;
    docker: ModuleResult<DockerSummary>;
    updater: ModuleResult<UpdaterSummary>;
    semaphore: ModuleResult<SemaphoreSummary>;
    vpn: ModuleResult<DownloadsVpnSummary>;
    jellyfin: ModuleResult<JellyfinSummary>;
    caddy: CaddyTopologySummary | null;
  };
  services: ServiceLinkWithStatus[];
}
