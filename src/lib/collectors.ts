import { probeHttpUrl, requestJson, requestText, trimTrailingSlash } from "./http";
import {
  getPublicSettings,
  getResolvedConfig,
  listServiceLinks,
} from "./settings";
import type {
  AdGuardSummary,
  AttentionItem,
  BudgetSummary,
  CaddyTopologySummary,
  DashboardPayload,
  DockerContainerItem,
  DockerSummary,
  DownloadsVpnSummary,
  GarageSummary,
  JellyfinRecentItem,
  JellyfinSessionItem,
  JellyfinSummary,
  MerchantChannelStatus,
  MerchantDeployStatus,
  MerchantEndpointProbe,
  MerchantLiveAlert,
  MerchantLiveStats,
  MerchantSummary,
  ModuleResult,
  ProxmoxGuest,
  ProxmoxSummary,
  ResolvedDashConfig,
  SemaphoreSummary,
  SemaphoreTaskRun,
  SemaphoreTemplate,
  ServiceLinkWithStatus,
  TorrentQueueItem,
  TravelSummary,
  TrivyScanSummary,
  UpdaterSummary,
} from "./types";

const CACHE_TTL_MS = 15_000;

declare global {
  var __dashCache:
    | { payload: DashboardPayload; expiresAt: number }
    | undefined;
}

export function invalidateDashboardCache(): void {
  globalThis.__dashCache = undefined;
}

function errMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export async function collectBudget(
  config: ResolvedDashConfig
): Promise<ModuleResult<BudgetSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.budgetInternalUrl);
  if (!base) {
    return {
      state: "unconfigured",
      data: null,
      error: "Budget internal URL not configured.",
      latencyMs: null,
      fetchedAt,
    };
  }
  try {
    const headers: Record<string, string> = {};
    if (config.budgetToken) {
      headers["x-dashboard-token"] = config.budgetToken;
    }
    const { data, latencyMs } = await requestJson<BudgetSummary>(
      `${base}/api/summary`,
      { headers, timeoutMs: 4000 }
    );
    return { state: "ok", data, error: null, latencyMs, fetchedAt };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

export async function collectGarage(
  config: ResolvedDashConfig
): Promise<ModuleResult<GarageSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.garageInternalUrl);
  if (!base) {
    return {
      state: "unconfigured",
      data: null,
      error: "GarageLog internal URL not configured.",
      latencyMs: null,
      fetchedAt,
    };
  }
  try {
    const { data, latencyMs } = await requestJson<GarageSummary>(
      `${base}/api/summary`,
      { timeoutMs: 4000 }
    );
    return { state: "ok", data, error: null, latencyMs, fetchedAt };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

export async function collectTravel(
  config: ResolvedDashConfig
): Promise<ModuleResult<TravelSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.travelInternalUrl);
  if (!base) {
    return {
      state: "unconfigured",
      data: null,
      error: "PinAtlas internal URL not configured.",
      latencyMs: null,
      fetchedAt,
    };
  }
  try {
    const { data, latencyMs } = await requestJson<TravelSummary>(
      `${base}/api/summary`,
      { timeoutMs: 4000 }
    );
    return { state: "ok", data, error: null, latencyMs, fetchedAt };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

interface PveStatusResponse {
  data?: {
    cpu?: number;
    uptime?: number;
    loadavg?: [string | number, string | number, string | number];
    pveversion?: string;
    cpuinfo?: { cpus?: number };
    memory?: { used?: number; total?: number };
    rootfs?: { used?: number; total?: number };
  };
}

interface PveGuestRaw {
  vmid: number;
  name?: string;
  status?: string;
  cpu?: number;
  mem?: number;
  maxmem?: number;
  uptime?: number;
  template?: number;
}

interface PveNodesResponse {
  data?: Array<{ node: string; status?: string }>;
}

export async function collectProxmox(
  config: ResolvedDashConfig
): Promise<ModuleResult<ProxmoxSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.proxmoxUrl);
  const tokenId = config.proxmoxTokenId.trim();
  const tokenSecret = config.proxmoxTokenSecret?.trim();

  if (!base || !tokenId || !tokenSecret) {
    return {
      state: "unconfigured",
      data: null,
      error:
        "Add a read-only Proxmox API Token ID & Secret in Settings to view host telemetry.",
      latencyMs: null,
      fetchedAt,
    };
  }

  const headers = {
    Authorization: `PVEAPIToken=${tokenId}=${tokenSecret}`,
  };
  const opts = {
    headers,
    timeoutMs: 5000,
    allowInsecureTls: config.proxmoxAllowInsecureTls,
  };

  try {
    let nodeName = config.proxmoxNode.trim();
    const started = Date.now();

    if (!nodeName) {
      const nodesRes = await requestJson<PveNodesResponse>(
        `${base}/api2/json/nodes`,
        opts
      );
      nodeName = nodesRes.data.data?.[0]?.node || "pve";
    }

    const [statusRes, qemuRes, lxcRes] = await Promise.all([
      requestJson<PveStatusResponse>(
        `${base}/api2/json/nodes/${encodeURIComponent(nodeName)}/status`,
        opts
      ),
      requestJson<{ data?: PveGuestRaw[] }>(
        `${base}/api2/json/nodes/${encodeURIComponent(nodeName)}/qemu`,
        opts
      ).catch(() => ({ data: { data: [] as PveGuestRaw[] } })),
      requestJson<{ data?: PveGuestRaw[] }>(
        `${base}/api2/json/nodes/${encodeURIComponent(nodeName)}/lxc`,
        opts
      ).catch(() => ({ data: { data: [] as PveGuestRaw[] } })),
    ]);

    const s = statusRes.data.data || {};
    const memUsed = Number(s.memory?.used) || 0;
    const memTotal = Number(s.memory?.total) || 0;
    const diskUsed = Number(s.rootfs?.used) || 0;
    const diskTotal = Number(s.rootfs?.total) || 0;

    const toGuest = (raw: PveGuestRaw, type: "qemu" | "lxc"): ProxmoxGuest => ({
      vmid: Number(raw.vmid),
      name: raw.name || `${type.toUpperCase()} ${raw.vmid}`,
      type,
      status: raw.status || "unknown",
      cpuPct: Math.round((Number(raw.cpu) || 0) * 1000) / 10,
      memUsedBytes: Number(raw.mem) || 0,
      memTotalBytes: Number(raw.maxmem) || 0,
      uptimeSec: Number(raw.uptime) || 0,
      ip: null,
    });

    const guests: ProxmoxGuest[] = [
      ...(qemuRes.data.data || [])
        .filter((g) => !g.template)
        .map((g) => toGuest(g, "qemu")),
      ...(lxcRes.data.data || [])
        .filter((g) => !g.template)
        .map((g) => toGuest(g, "lxc")),
    ].sort((a, b) => a.vmid - b.vmid);

    // Best-effort LAN IP discovery for running guests (LXC interfaces / QEMU guest agent)
    const pickLanIp = (candidates: string[]): string | null => {
      const cleaned = candidates
        .map((c) => c.split("/")[0].trim())
        .filter(
          (ip) =>
            /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) &&
            !ip.startsWith("127.") &&
            !ip.startsWith("169.254.")
        );
      return (
        cleaned.find((ip) => ip.startsWith("192.168.") || ip.startsWith("10.")) ||
        cleaned.find((ip) => !ip.startsWith("172.17.") && !ip.startsWith("172.18.")) ||
        cleaned[0] ||
        null
      );
    };

    const fastOpts = { ...opts, timeoutMs: 1800 };
    await Promise.all(
      guests.map(async (guest) => {
        if (guest.status !== "running") return;
        try {
          if (guest.type === "lxc") {
            const res = await requestJson<{
              data?: Array<{ name?: string; inet?: string }>;
            }>(
              `${base}/api2/json/nodes/${encodeURIComponent(nodeName)}/lxc/${guest.vmid}/interfaces`,
              fastOpts
            );
            const ips = (res.data.data || [])
              .filter((iface) => iface.name !== "lo" && iface.inet)
              .map((iface) => String(iface.inet));
            guest.ip = pickLanIp(ips);
          } else {
            const res = await requestJson<{
              data?: {
                result?: Array<{
                  name?: string;
                  "ip-addresses"?: Array<{
                    "ip-address"?: string;
                    "ip-address-type"?: string;
                  }>;
                }>;
              };
            }>(
              `${base}/api2/json/nodes/${encodeURIComponent(nodeName)}/qemu/${guest.vmid}/agent/network-get-interfaces`,
              fastOpts
            );
            const ips: string[] = [];
            for (const iface of res.data.data?.result || []) {
              const ifName = (iface.name || "").toLowerCase();
              if (ifName === "lo" || ifName.startsWith("docker") || ifName.startsWith("br-") || ifName.startsWith("veth")) {
                continue;
              }
              for (const addr of iface["ip-addresses"] || []) {
                if (addr["ip-address-type"] === "ipv4" && addr["ip-address"]) {
                  ips.push(addr["ip-address"]);
                }
              }
            }
            guest.ip = pickLanIp(ips);
          }
        } catch {
          // Guest agent may not be installed or token may lack VM.Monitor — gracefully omit IP
        }
      })
    );

    const loadRaw = s.loadavg;
    const loadAvg: [number, number, number] | null =
      Array.isArray(loadRaw) && loadRaw.length >= 3
        ? [Number(loadRaw[0]) || 0, Number(loadRaw[1]) || 0, Number(loadRaw[2]) || 0]
        : null;

    const data: ProxmoxSummary = {
      node: nodeName,
      pveVersion: s.pveversion || null,
      uptimeSec: Number(s.uptime) || 0,
      cpuPct: Math.round((Number(s.cpu) || 0) * 1000) / 10,
      cpuCores: Number(s.cpuinfo?.cpus) || 0,
      loadAvg,
      memUsedBytes: memUsed,
      memTotalBytes: memTotal,
      memPct: memTotal > 0 ? Math.round((memUsed / memTotal) * 1000) / 10 : 0,
      diskUsedBytes: diskUsed,
      diskTotalBytes: diskTotal,
      diskPct: diskTotal > 0 ? Math.round((diskUsed / diskTotal) * 1000) / 10 : 0,
      guests,
      runningGuests: guests.filter((g) => g.status === "running").length,
      totalGuests: guests.length,
    };

    return {
      state: "ok",
      data,
      error: null,
      latencyMs: Date.now() - started,
      fetchedAt,
    };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

interface AdGuardStatusRaw {
  protection_enabled?: boolean;
  running?: boolean;
  version?: string;
}

interface AdGuardStatsRaw {
  num_dns_queries?: number;
  num_blocked_filtering?: number;
  avg_processing_time?: number;
  num_replaced_safebrowsing?: number;
  num_replaced_parental?: number;
}

export async function collectAdGuard(
  config: ResolvedDashConfig
): Promise<ModuleResult<AdGuardSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.adguardUrl);
  const username = config.adguardUsername.trim();
  const password = config.adguardPassword?.trim();

  if (!base || !username || !password) {
    return {
      state: "unconfigured",
      data: null,
      error:
        "Add your AdGuard Home URL, username, and password in Settings to view DNS metrics.",
      latencyMs: null,
      fetchedAt,
    };
  }

  const basic = Buffer.from(`${username}:${password}`, "utf8").toString("base64");
  const opts = {
    headers: { Authorization: `Basic ${basic}` },
    timeoutMs: 4500,
    allowInsecureTls: true,
  };

  try {
    const started = Date.now();
    const [statusRes, statsRes] = await Promise.all([
      requestJson<AdGuardStatusRaw>(`${base}/control/status`, opts),
      requestJson<AdGuardStatsRaw>(`${base}/control/stats`, opts),
    ]);

    const queries = Number(statsRes.data.num_dns_queries) || 0;
    const blocked = Number(statsRes.data.num_blocked_filtering) || 0;
    const blockedPct =
      queries > 0 ? Math.round((blocked / queries) * 1000) / 10 : 0;
    const avgSec = Number(statsRes.data.avg_processing_time) || 0;

    const data: AdGuardSummary = {
      protectionEnabled: Boolean(statusRes.data.protection_enabled),
      running: statusRes.data.running !== false,
      version: statusRes.data.version || null,
      dnsQueries: queries,
      blockedFiltering: blocked,
      blockedPct,
      avgProcessingMs: Math.round(avgSec * 10000) / 10,
      replacedSafebrowsing: Number(statsRes.data.num_replaced_safebrowsing) || 0,
      replacedParental: Number(statsRes.data.num_replaced_parental) || 0,
    };

    return {
      state: "ok",
      data,
      error: null,
      latencyMs: Date.now() - started,
      fetchedAt,
    };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

interface DockerRawContainer {
  Id: string;
  Names?: string[];
  Image?: string;
  State?: string;
  Status?: string;
  Created?: number;
  Labels?: Record<string, string>;
  NetworkSettings?: {
    Networks?: Record<string, { IPAddress?: string }>;
  };
  Ports?: Array<{
    IP?: string;
    PrivatePort?: number;
    PublicPort?: number;
    Type?: string;
  }>;
}

function parseContainerHealth(status: string): DockerContainerItem["health"] {
  const lower = status.toLowerCase();
  if (lower.includes("(unhealthy)")) return "unhealthy";
  if (lower.includes("(health: starting)")) return "starting";
  if (lower.includes("(healthy)")) return "healthy";
  return "none";
}

export async function collectDocker(
  config: ResolvedDashConfig
): Promise<ModuleResult<DockerSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.dockerProxyUrl);

  if (!config.dockerEnabled || !base) {
    return {
      state: "unconfigured",
      data: null,
      error: "Docker socket proxy is disabled or not configured.",
      latencyMs: null,
      fetchedAt,
    };
  }

  try {
    const { data: rawList, latencyMs } = await requestJson<DockerRawContainer[]>(
      `${base}/containers/json?all=1`,
      { timeoutMs: 4000 }
    );

    const containers: DockerContainerItem[] = (Array.isArray(rawList) ? rawList : [])
      .map((c) => {
        const rawName = c.Names?.[0] || c.Id.slice(0, 12);
        const name = rawName.replace(/^\/+/, "");
        const status = c.Status || "";
        const labels = c.Labels || {};
        const networks = Object.keys(c.NetworkSettings?.Networks || {}).sort();
        const portSet = new Set<string>();
        for (const p of c.Ports || []) {
          if (p.PublicPort && p.PrivatePort) {
            portSet.add(`${p.PublicPort}→${p.PrivatePort}/${p.Type || "tcp"}`);
          }
        }
        return {
          id: c.Id.slice(0, 12),
          name,
          image: c.Image || "",
          state: (c.State || "unknown").toLowerCase(),
          status,
          health: parseContainerHealth(status),
          created: Number(c.Created) || 0,
          composeProject: labels["com.docker.compose.project"] || null,
          composeService: labels["com.docker.compose.service"] || null,
          networks,
          ports: Array.from(portSet).sort(),
        };
      })
      .sort((a, b) => {
        // Put unhealthy/non-running containers first, then alphabetical
        const aIssue = a.health === "unhealthy" || a.state !== "running" ? 0 : 1;
        const bIssue = b.health === "unhealthy" || b.state !== "running" ? 0 : 1;
        if (aIssue !== bIssue) return aIssue - bIssue;
        return a.name.localeCompare(b.name);
      });

    const running = containers.filter((c) => c.state === "running").length;
    const unhealthy = containers.filter((c) => c.health === "unhealthy").length;

    return {
      state: "ok",
      data: {
        total: containers.length,
        running,
        stopped: containers.length - running,
        unhealthy,
        containers,
      },
      error: null,
      latencyMs,
      fetchedAt,
    };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

async function checkServiceLinks(): Promise<ServiceLinkWithStatus[]> {
  const links = listServiceLinks(false);
  return Promise.all(
    links.map(async (link): Promise<ServiceLinkWithStatus> => {
      const target = link.check_url?.trim() || link.url.trim();
      if (!target) {
        return {
          ...link,
          reachability: "unchecked",
          latencyMs: null,
          statusCode: null,
          checkError: null,
        };
      }
      const res = await probeHttpUrl(target, {
        timeoutMs: 3500,
        allowInsecureTls: true,
      });
      return {
        ...link,
        reachability: res.ok ? "online" : "offline",
        latencyMs: res.latencyMs,
        statusCode: res.status,
        checkError: res.error,
      };
    })
  );
}

function formatCurrency(val: number, symbol: string): string {
  const neg = val < 0 ? "-" : "";
  return `${neg}${symbol}${Math.abs(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function buildAttentionList(params: {
  config: ResolvedDashConfig;
  budget: ModuleResult<BudgetSummary>;
  garage: ModuleResult<GarageSummary>;
  proxmox: ModuleResult<ProxmoxSummary>;
  adguard: ModuleResult<AdGuardSummary>;
  docker: ModuleResult<DockerSummary>;
  semaphore: ModuleResult<SemaphoreSummary>;
  vpn: ModuleResult<DownloadsVpnSummary>;
  merchant: ModuleResult<MerchantSummary>;
}): AttentionItem[] {
  const { config, budget, garage, proxmox, adguard, docker, semaphore, vpn, merchant } = params;
  const items: AttentionItem[] = [];

  // 1. GarageLog overdue / due soon maintenance & compliance
  if (garage.state === "ok" && garage.data) {
    for (const alert of garage.data.alerts.slice(0, 5)) {
      items.push({
        id: `garage-${alert.id}`,
        severity: alert.urgency === "overdue" ? "critical" : "warning",
        source: "garage",
        sourceLabel: "GarageLog",
        title: `${alert.vehicleName}: ${alert.title}`,
        detail:
          alert.detail ||
          (alert.urgency === "overdue" ? "Overdue" : "Due soon"),
        href: config.garagePublicUrl,
      });
    }
  }

  // 2. Budget cushion & unpaid bills alerts
  if (budget.state === "ok" && budget.data) {
    const p = budget.data.currentPeriod;
    const sym = budget.data.currencySymbol || "$";

    if (p.realCushionStatus === "overdraft" || p.cushionStatus === "overdraft") {
      items.push({
        id: "budget-overdraft",
        severity: "critical",
        source: "budget",
        sourceLabel: "Budget",
        title: `Cash-flow overdraft risk (${p.label})`,
        detail: `${p.unpaidCount} unpaid bill${p.unpaidCount === 1 ? "" : "s"} remaining this cycle`,
        href: config.budgetPublicUrl,
      });
    } else if (p.realCushionStatus === "low" || p.cushionStatus === "low") {
      items.push({
        id: "budget-low-buffer",
        severity: "warning",
        source: "budget",
        sourceLabel: "Budget",
        title: `Checking cushion below ${formatCurrency(budget.data.safetyBuffer, sym)} buffer`,
        detail: `${p.label} · ${p.unpaidCount} unpaid bill${p.unpaidCount === 1 ? "" : "s"} left`,
        href: config.budgetPublicUrl,
      });
    } else if (p.unpaidCount > 0) {
      items.push({
        id: "budget-unpaid",
        severity: "info",
        source: "budget",
        sourceLabel: "Budget",
        title: `${p.unpaidCount} unpaid bill${p.unpaidCount === 1 ? "" : "s"} in ${p.label}`,
        detail: `${p.paidCount} of ${p.billCount} paid this paycheck cycle`,
        href: config.budgetPublicUrl,
      });
    }
  }

  // 3. Proxmox host & guests
  if (proxmox.state === "ok" && proxmox.data) {
    const pve = proxmox.data;
    if (pve.diskPct >= config.diskWarnPct) {
      items.push({
        id: "pve-disk",
        severity: pve.diskPct >= 90 ? "critical" : "warning",
        source: "proxmox",
        sourceLabel: "Proxmox VE",
        title: `Host SSD usage at ${pve.diskPct}% on ${pve.node}`,
        detail: `Threshold set at ${config.diskWarnPct}%`,
        href: config.proxmoxUrl,
      });
    }
    if (pve.memPct >= config.ramWarnPct) {
      items.push({
        id: "pve-ram",
        severity: pve.memPct >= 93 ? "critical" : "warning",
        source: "proxmox",
        sourceLabel: "Proxmox VE",
        title: `Host RAM usage at ${pve.memPct}% on ${pve.node}`,
        detail: `Threshold set at ${config.ramWarnPct}%`,
        href: config.proxmoxUrl,
      });
    }
    if (pve.cpuPct >= config.cpuWarnPct) {
      items.push({
        id: "pve-cpu",
        severity: "warning",
        source: "proxmox",
        sourceLabel: "Proxmox VE",
        title: `Host CPU load at ${pve.cpuPct}% on ${pve.node}`,
        detail: `Threshold set at ${config.cpuWarnPct}%`,
        href: config.proxmoxUrl,
      });
    }
    for (const guest of pve.guests) {
      if (guest.status !== "running") {
        items.push({
          id: `pve-guest-${guest.vmid}`,
          severity: "warning",
          source: "proxmox",
          sourceLabel: "Proxmox VE",
          title: `${guest.type.toUpperCase()} ${guest.vmid} (${guest.name}) is ${guest.status}`,
          detail: `Node ${pve.node}`,
          href: config.proxmoxUrl,
        });
      }
    }
  }

  // 4. AdGuard Home protection paused
  if (adguard.state === "ok" && adguard.data && !adguard.data.protectionEnabled) {
    items.push({
      id: "adguard-paused",
      severity: "warning",
      source: "adguard",
      sourceLabel: "AdGuard Home",
      title: "DNS ad-blocking protection is paused",
      detail: "Re-enable protection from the AdGuard Home UI",
      href: config.adguardUrl,
    });
  }

  // 5. Docker unhealthy or stopped containers
  if (docker.state === "ok" && docker.data) {
    for (const c of docker.data.containers) {
      if (c.health === "unhealthy") {
        items.push({
          id: `docker-unhealthy-${c.id}`,
          severity: "critical",
          source: "docker",
          sourceLabel: "Docker",
          title: `Container "${c.name}" is unhealthy`,
          detail: c.status || c.image,
          href: "http://dockge.home.arpa",
        });
      } else if (c.state !== "running") {
        items.push({
          id: `docker-stopped-${c.id}`,
          severity: "warning",
          source: "docker",
          sourceLabel: "Docker",
          title: `Container "${c.name}" is ${c.state}`,
          detail: c.status || c.image,
          href: "http://dockge.home.arpa",
        });
      }
    }
  }

  // 6. Semaphore failed tasks
  if (semaphore.state === "ok" && semaphore.data) {
    for (const tpl of semaphore.data.templates) {
      if (tpl.lastTaskStatus === "error") {
        items.push({
          id: `semaphore-fail-${tpl.id}`,
          severity: "warning",
          source: "semaphore",
          sourceLabel: "Semaphore",
          title: `Task "${tpl.name}" last run failed`,
          detail: tpl.lastTaskId ? `Task #${tpl.lastTaskId} · ${tpl.playbook}` : tpl.playbook,
          href: config.semaphorePublicUrl,
        });
      }
    }
  }

  // 7. Production Webstore (Untitled Merchant) outages & deploy failures
  if (merchant.state === "ok" && merchant.data) {
    const m = merchant.data;
    if (m.storeProbe && m.storeProbe.reachability === "offline") {
      items.push({
        id: "merchant-store-offline",
        severity: "critical",
        source: "merchant",
        sourceLabel: m.name,
        title: `${m.name} storefront is unreachable`,
        detail: m.storeProbe.error || m.storeProbe.url,
        href: m.storeProbe.url,
      });
    }
    if (m.appProbe && m.appProbe.reachability === "offline") {
      items.push({
        id: "merchant-app-offline",
        severity: "critical",
        source: "merchant",
        sourceLabel: m.name,
        title: `${m.name} sync app is unreachable`,
        detail: m.appProbe.error || m.appProbe.url,
        href: m.appProbe.url,
      });
    }
    if (m.deploy && m.deploy.status === "failure") {
      items.push({
        id: "merchant-deploy-fail",
        severity: "warning",
        source: "merchant",
        sourceLabel: m.name,
        title: `${m.name} deploy workflow failed`,
        detail: [m.deploy.workflowName, m.deploy.commitSha, m.deploy.commitMessage]
          .filter(Boolean)
          .join(" · "),
        href: m.deploy.htmlUrl || `https://github.com/${m.deploy.repo}/actions`,
      });
    }
    if (m.liveStats) {
      for (const ch of m.liveStats.channels) {
        if (ch.status === "error" || ch.status === "disconnected") {
          items.push({
            id: `merchant-channel-${ch.key}`,
            severity: "warning",
            source: "merchant",
            sourceLabel: m.name,
            title: `${ch.name} sync ${ch.status === "disconnected" ? "disconnected" : "error"}`,
            detail:
              ch.detail ||
              (ch.errorCount ? `${ch.errorCount} sync errors` : `Check ${ch.name} integration`),
            href: m.appProbe?.url || m.storeProbe?.url || null,
          });
        }
      }
      if (
        m.liveStats.orders?.pendingFulfillment !== null &&
        m.liveStats.orders?.pendingFulfillment !== undefined &&
        m.liveStats.orders.pendingFulfillment > 0
      ) {
        const count = m.liveStats.orders.pendingFulfillment;
        items.push({
          id: "merchant-pending-orders",
          severity: "info",
          source: "merchant",
          sourceLabel: m.name,
          title: `${count} order${count === 1 ? "" : "s"} waiting for fulfillment`,
          detail: `${m.name} open order queue`,
          href: m.appProbe?.url || m.storeProbe?.url || null,
        });
      }
      for (const al of m.liveStats.alerts.slice(0, 4)) {
        items.push({
          id: `merchant-alert-${al.id}`,
          severity: al.severity,
          source: "merchant",
          sourceLabel: m.name,
          title: al.title,
          detail: al.detail || m.name,
          href: al.href || m.appProbe?.url || m.storeProbe?.url || null,
        });
      }
    }
  }

  // 8. Gluetun / Mullvad VPN kill-switch & tunnel alerts
  if (vpn.state === "ok" && vpn.data && vpn.data.vpn.configured && !vpn.data.vpn.connected) {
    items.push({
      id: "vpn-tunnel-down",
      severity: "critical",
      source: "vpn",
      sourceLabel: "Mullvad VPN",
      title: "Mullvad WireGuard tunnel is disconnected",
      detail:
        vpn.data.vpn.error ||
        `Gluetun status: ${vpn.data.vpn.status || "down"} (kill-switch blocking traffic)`,
      href: config.qbitPublicUrl || null,
    });
  }

  const order = { critical: 0, warning: 1, info: 2 };
  return items.sort((a, b) => order[a.severity] - order[b.severity]);
}

export async function collectUpdater(
  config: ResolvedDashConfig
): Promise<ModuleResult<UpdaterSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.updaterUrl);
  const token = config.updaterToken?.trim();

  if (!config.updaterEnabled || !base || !token) {
    return {
      state: "unconfigured",
      data: null,
      error:
        "Set up host-updater on VM 102 and add UPDATER_TOKEN in Settings → Infrastructure to enable Pull & Rebuild buttons.",
      latencyMs: null,
      fetchedAt,
    };
  }

  try {
    const { data, latencyMs } = await requestJson<UpdaterSummary>(
      `${base}/stacks`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeoutMs: 4000,
      }
    );
    return { state: "ok", data, error: null, latencyMs, fetchedAt };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

interface SemaphoreProjectRaw {
  id: number;
  name: string;
}

interface SemaphoreTemplateRaw {
  id: number;
  name: string;
  playbook?: string;
  description?: string | null;
  last_task?: {
    id?: number;
    status?: string;
    created?: string;
    end?: string | null;
  } | null;
}

interface SemaphoreTaskRaw {
  id: number;
  template_id: number;
  tpl_alias?: string;
  status?: string;
  created?: string | null;
  start?: string | null;
  end?: string | null;
  user_name?: string | null;
}

async function fetchTrivySummary(
  config: ResolvedDashConfig
): Promise<TrivyScanSummary | null> {
  const base = trimTrailingSlash(config.updaterUrl);
  const token = config.updaterToken?.trim();
  if (!config.updaterEnabled || !base || !token) return null;
  try {
    const { data } = await requestJson<TrivyScanSummary>(`${base}/trivy`, {
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 3000,
    });
    return data;
  } catch {
    return null;
  }
}

export async function collectSemaphore(
  config: ResolvedDashConfig
): Promise<ModuleResult<SemaphoreSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.semaphoreUrl);
  const token = config.semaphoreToken?.trim();

  if (!config.semaphoreEnabled || !base || !token) {
    return {
      state: "unconfigured",
      data: null,
      error:
        "Add a Semaphore API Token in Settings → Infrastructure to view & launch ops playbooks from HomeHub.",
      latencyMs: null,
      fetchedAt,
    };
  }

  const opts = {
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 5000,
    allowInsecureTls: true,
  };

  try {
    const started = Date.now();
    const projectsRes = await requestJson<SemaphoreProjectRaw[]>(
      `${base}/api/projects`,
      opts
    );
    const projects = Array.isArray(projectsRes.data) ? projectsRes.data : [];
    if (projects.length === 0) {
      return {
        state: "error",
        data: null,
        error: "Connected to Semaphore, but no projects exist yet.",
        latencyMs: Date.now() - started,
        fetchedAt,
      };
    }

    const desiredId = Number(config.semaphoreProjectId);
    const project =
      Number.isInteger(desiredId) && desiredId > 0
        ? projects.find((p) => p.id === desiredId) || projects[0]
        : projects[0];

    const [tplRes, tasksRes, trivy] = await Promise.all([
      requestJson<SemaphoreTemplateRaw[]>(
        `${base}/api/project/${project.id}/templates`,
        opts
      ),
      requestJson<SemaphoreTaskRaw[]>(
        `${base}/api/project/${project.id}/tasks/last?count=12`,
        opts
      ).catch(() =>
        requestJson<SemaphoreTaskRaw[]>(
          `${base}/api/project/${project.id}/tasks/last`,
          opts
        ).catch(() => ({ data: [] as SemaphoreTaskRaw[] }))
      ),
      fetchTrivySummary(config),
    ]);

    const rawTemplates = Array.isArray(tplRes.data) ? tplRes.data : [];
    const rawTasks = Array.isArray(tasksRes.data) ? tasksRes.data : [];

    const tplNameById = new Map<number, string>();
    for (const t of rawTemplates) {
      tplNameById.set(t.id, t.name);
    }

    const recentTasks: SemaphoreTaskRun[] = rawTasks.slice(0, 8).map((t) => ({
      id: t.id,
      templateId: t.template_id,
      templateName:
        t.tpl_alias || tplNameById.get(t.template_id) || `Template #${t.template_id}`,
      status: (t.status || "unknown").toLowerCase(),
      created: t.created || null,
      start: t.start || null,
      end: t.end || null,
      userName: t.user_name || null,
    }));

    // Build latest task map by template_id as fallback if template.last_task isn't populated
    const latestTaskByTpl = new Map<number, SemaphoreTaskRun>();
    for (const run of recentTasks) {
      if (!latestTaskByTpl.has(run.templateId)) {
        latestTaskByTpl.set(run.templateId, run);
      }
    }

    const templates: SemaphoreTemplate[] = rawTemplates.map((t) => {
      const fallbackRun = latestTaskByTpl.get(t.id);
      return {
        id: t.id,
        name: t.name,
        playbook: t.playbook || "",
        description: t.description || null,
        lastTaskId: t.last_task?.id ?? fallbackRun?.id ?? null,
        lastTaskStatus:
          (t.last_task?.status || fallbackRun?.status || null)?.toLowerCase() || null,
        lastTaskAt:
          t.last_task?.end ||
          t.last_task?.created ||
          fallbackRun?.end ||
          fallbackRun?.created ||
          null,
      };
    });

    return {
      state: "ok",
      data: {
        projectId: project.id,
        projectName: project.name,
        templates,
        recentTasks,
        trivy,
      },
      error: null,
      latencyMs: Date.now() - started,
      fetchedAt,
    };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

async function fetchCaddyTopology(
  config: ResolvedDashConfig
): Promise<CaddyTopologySummary | null> {
  const base = trimTrailingSlash(config.updaterUrl);
  const token = config.updaterToken?.trim();
  if (!config.updaterEnabled || !base || !token) return null;
  try {
    const { data } = await requestJson<CaddyTopologySummary>(`${base}/caddy`, {
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 3000,
    });
    if (!data || !Array.isArray(data.routes)) return null;
    return data;
  } catch {
    return null;
  }
}

interface GithubWorkflowRunRaw {
  name?: string;
  status?: string;
  conclusion?: string | null;
  head_sha?: string;
  head_commit?: { message?: string };
  updated_at?: string;
  html_url?: string;
}

interface GithubCommitRaw {
  sha?: string;
  html_url?: string;
  commit?: {
    message?: string;
    committer?: { date?: string };
  };
}

async function probeMerchantEndpoint(
  label: string,
  url: string
): Promise<MerchantEndpointProbe> {
  const res = await probeHttpUrl(url, { timeoutMs: 4500 });
  return {
    label,
    url,
    reachability: res.ok ? "online" : "offline",
    statusCode: res.status,
    latencyMs: res.latencyMs,
    error: res.ok
      ? null
      : res.error || (res.status ? `HTTP ${res.status}` : "Unreachable"),
  };
}

async function fetchMerchantDeployStatus(
  repoRaw: string,
  token: string | null
): Promise<MerchantDeployStatus | null> {
  const repo = repoRaw.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
  if (!repo || !/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(repo)) {
    return null;
  }

  const headers: Record<string, string> = {
    "User-Agent": "HomeHub-Dash",
    Accept: "application/vnd.github+json",
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  try {
    const [runsRes, commitsRes] = await Promise.all([
      requestJson<{ workflow_runs?: GithubWorkflowRunRaw[] }>(
        `https://api.github.com/repos/${repo}/actions/runs?per_page=1`,
        { headers, timeoutMs: 4500 }
      ).catch(() => null),
      requestJson<GithubCommitRaw[]>(
        `https://api.github.com/repos/${repo}/commits?per_page=1`,
        { headers, timeoutMs: 4500 }
      ).catch(() => null),
    ]);

    const run = runsRes?.data?.workflow_runs?.[0] || null;
    const commit = Array.isArray(commitsRes?.data) ? commitsRes.data[0] : null;

    if (!run && !commit) {
      return {
        repo,
        workflowName: null,
        status: "unknown",
        conclusion: null,
        commitSha: null,
        commitMessage: null,
        updatedAt: null,
        htmlUrl: `https://github.com/${repo}`,
        error: "Unable to read GitHub repo (add a read-only token if private)",
      };
    }

    let status: MerchantDeployStatus["status"] = "neutral";
    if (run) {
      const s = (run.status || "").toLowerCase();
      const c = (run.conclusion || "").toLowerCase();
      if (s === "in_progress" || s === "queued" || s === "waiting") {
        status = "running";
      } else if (c === "success") {
        status = "success";
      } else if (c === "failure" || c === "timed_out" || c === "action_required") {
        status = "failure";
      } else {
        status = "neutral";
      }
    }

    const rawMsg =
      run?.head_commit?.message || commit?.commit?.message || null;
    const firstLineMsg = rawMsg ? rawMsg.split("\n")[0].trim() : null;
    const sha = (run?.head_sha || commit?.sha || "").slice(0, 7) || null;

    return {
      repo,
      workflowName: run?.name || (commit ? "Latest Commit" : null),
      status,
      conclusion: run?.conclusion || null,
      commitSha: sha,
      commitMessage: firstLineMsg,
      updatedAt: run?.updated_at || commit?.commit?.committer?.date || null,
      htmlUrl: run?.html_url || commit?.html_url || `https://github.com/${repo}`,
      error: null,
    };
  } catch (err) {
    return {
      repo,
      workflowName: null,
      status: "unknown",
      conclusion: null,
      commitSha: null,
      commitMessage: null,
      updatedAt: null,
      htmlUrl: `https://github.com/${repo}`,
      error: errMsg(err),
    };
  }
}

function optNum(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function normalizeChannelStatus(raw: unknown): MerchantChannelStatus["status"] {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "ok" || s === "healthy" || s === "connected" || s === "synced") return "ok";
  if (s === "syncing" || s === "running" || s === "in_progress") return "syncing";
  if (s === "warn" || s === "warning" || s === "degraded") return "warn";
  if (s === "error" || s === "failed" || s === "fail") return "error";
  if (s === "disconnected" || s === "offline" || s === "unlinked") return "disconnected";
  return "ok";
}

function normalizeAlertSeverity(raw: unknown): MerchantLiveAlert["severity"] {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "critical" || s === "error") return "critical";
  if (s === "warning" || s === "warn") return "warning";
  return "info";
}

export async function fetchMerchantLiveStats(
  url: string,
  token: string | null
): Promise<{
  data: MerchantLiveStats | null;
  error: string | null;
  latencyMs: number | null;
}> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return { data: null, error: null, latencyMs: null };

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "HomeHub-Dash",
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
    headers["X-Dashboard-Token"] = token.trim();
  }

  try {
    const { data: raw, latencyMs } = await requestJson<Record<string, unknown>>(cleanUrl, {
      headers,
      timeoutMs: 9000,
    });

    if (!raw || typeof raw !== "object") {
      return { data: null, error: "Invalid JSON from summary endpoint.", latencyMs };
    }

    const invRaw =
      raw.inventory && typeof raw.inventory === "object"
        ? (raw.inventory as Record<string, unknown>)
        : null;
    const ordRaw =
      raw.orders && typeof raw.orders === "object"
        ? (raw.orders as Record<string, unknown>)
        : null;

    const channels: MerchantChannelStatus[] = Array.isArray(raw.channels)
      ? raw.channels
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((ch, idx) => {
            const name =
              typeof ch.name === "string" && ch.name.trim()
                ? ch.name.trim()
                : typeof ch.key === "string" && ch.key.trim()
                  ? ch.key.trim()
                  : `Channel ${idx + 1}`;
            const key =
              typeof ch.key === "string" && ch.key.trim()
                ? ch.key.trim().toLowerCase()
                : name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
            return {
              key,
              name,
              status: normalizeChannelStatus(ch.status),
              listedCount: optNum(ch.listedCount ?? ch.listed),
              pendingCount: optNum(ch.pendingCount ?? ch.pending),
              errorCount: optNum(ch.errorCount ?? ch.errors),
              lastSyncAt:
                typeof ch.lastSyncAt === "string" && ch.lastSyncAt.trim()
                  ? ch.lastSyncAt.trim()
                  : null,
              detail:
                typeof ch.detail === "string" && ch.detail.trim()
                  ? ch.detail.trim()
                  : null,
            };
          })
      : [];

    const alerts: MerchantLiveAlert[] = Array.isArray(raw.alerts)
      ? raw.alerts
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((al, idx) => ({
            id:
              typeof al.id === "string" && al.id.trim()
                ? al.id.trim()
                : `alert-${idx}`,
            severity: normalizeAlertSeverity(al.severity),
            title:
              typeof al.title === "string" && al.title.trim()
                ? al.title.trim()
                : "Store alert",
            detail:
              typeof al.detail === "string" && al.detail.trim()
                ? al.detail.trim()
                : null,
            href:
              typeof al.href === "string" && al.href.trim()
                ? al.href.trim()
                : null,
          }))
      : [];

    const liveStats: MerchantLiveStats = {
      generatedAt:
        typeof raw.generatedAt === "string" ? raw.generatedAt : null,
      currencySymbol:
        typeof raw.currencySymbol === "string" && raw.currencySymbol.trim()
          ? raw.currencySymbol.trim()
          : "$",
      inventory: invRaw
        ? {
            totalItems: optNum(invRaw.totalItems ?? invRaw.total),
            activeCount: optNum(invRaw.activeCount ?? invRaw.active),
            draftCount: optNum(invRaw.draftCount ?? invRaw.drafts),
            lowStockCount: optNum(invRaw.lowStockCount ?? invRaw.lowStock),
            outOfStockCount: optNum(invRaw.outOfStockCount ?? invRaw.outOfStock),
            unsyncedCount: optNum(invRaw.unsyncedCount ?? invRaw.unsynced),
          }
        : null,
      orders: ordRaw
        ? {
            pendingFulfillment: optNum(
              ordRaw.pendingFulfillment ?? ordRaw.open ?? ordRaw.pending
            ),
            todayCount: optNum(ordRaw.todayCount ?? ordRaw.today),
            mtdCount: optNum(ordRaw.mtdCount ?? ordRaw.mtd),
            mtdRevenue: optNum(ordRaw.mtdRevenue ?? ordRaw.revenueMtd),
          }
        : null,
      channels,
      alerts,
    };

    return { data: liveStats, error: null, latencyMs };
  } catch (err) {
    return { data: null, error: errMsg(err), latencyMs: null };
  }
}

export async function collectMerchant(
  config: ResolvedDashConfig
): Promise<ModuleResult<MerchantSummary>> {
  const fetchedAt = new Date().toISOString();

  if (!config.merchantEnabled) {
    return {
      state: "unconfigured",
      data: null,
      error: "Untitled Merchant section is disabled in Settings.",
      latencyMs: null,
      fetchedAt,
    };
  }

  const started = Date.now();
  const projectId = config.merchantFirebaseProjectId.trim() || null;
  const storeUrl =
    config.merchantStoreUrl.trim() ||
    (projectId ? `https://${projectId}.web.app` : "");
  const appUrlRaw = config.merchantAppUrl.trim();
  const appUrl = appUrlRaw && appUrlRaw !== storeUrl ? appUrlRaw : "";

  const [storeProbe, appProbe, deploy, liveRes] = await Promise.all([
    storeUrl
      ? probeMerchantEndpoint("Storefront", storeUrl)
      : Promise.resolve(null),
    appUrl
      ? probeMerchantEndpoint("Sync App", appUrl)
      : Promise.resolve(null),
    config.merchantGithubRepo.trim()
      ? fetchMerchantDeployStatus(
          config.merchantGithubRepo,
          config.merchantGithubToken
        )
      : Promise.resolve(null),
    config.merchantSummaryUrl.trim()
      ? fetchMerchantLiveStats(
          config.merchantSummaryUrl,
          config.merchantSummaryToken
        )
      : Promise.resolve({ data: null, error: null, latencyMs: null }),
  ]);

  return {
    state: "ok",
    data: {
      name: config.merchantName.trim() || "Untitled Merchant",
      firebaseProjectId: projectId,
      storeProbe,
      appProbe,
      deploy,
      liveStats: liveRes.data,
      liveStatsError: liveRes.error,
    },
    error: null,
    latencyMs: Date.now() - started,
    fetchedAt,
  };
}

interface GluetunPublicIpRaw {
  public_ip?: string;
  country?: string;
  region?: string;
  city?: string;
  organization?: string;
}

interface GluetunStatusRaw {
  status?: string;
}

interface QbitTransferInfoRaw {
  dl_info_speed?: number;
  up_info_speed?: number;
}

interface QbitTorrentRaw {
  hash?: string;
  name?: string;
  state?: string;
  progress?: number;
  dlspeed?: number;
  upspeed?: number;
  eta?: number;
  size?: number;
}

function extractSidCookie(setCookie: string | string[] | undefined): string | null {
  if (!setCookie) return null;
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  const pairs: string[] = [];
  for (const entry of list) {
    const first = entry.split(";")[0]?.trim();
    if (!first) continue;
    // Supports classic SID=... and qBittorrent 5.1+ port-scoped QBT_SID_<port>=...
    if (/^(?:QBT_)?SID(?:_\d+)?=/i.test(first)) {
      pairs.push(first);
    }
  }
  return pairs.length > 0 ? pairs.join("; ") : null;
}

export async function loginQbitSession(
  qbitBase: string,
  username: string,
  password: string | null
): Promise<Record<string, string>> {
  let cookieHeader: string | null = null;
  if (password) {
    const formBody = `username=${encodeURIComponent(
      username || "admin"
    )}&password=${encodeURIComponent(password)}`;
    const loginRes = await requestText(`${qbitBase}/api/v2/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: qbitBase,
        Origin: qbitBase,
      },
      body: formBody,
      timeoutMs: 4000,
    });
    if (loginRes.status >= 200 && loginRes.status < 300) {
      cookieHeader = extractSidCookie(loginRes.headers["set-cookie"]);
      if (!cookieHeader) {
        const bodyLower = loginRes.body.trim().toLowerCase();
        if (bodyLower.includes("fail")) {
          throw new Error("Invalid qBittorrent username or password.");
        }
        throw new Error(
          `qBittorrent login returned "${loginRes.body.trim() || "no session cookie"}" — verify username & password.`
        );
      }
    } else if (loginRes.status === 403) {
      const detail = loginRes.body.trim();
      throw new Error(
        detail
          ? `qBittorrent 403: ${detail}`
          : "qBittorrent login rejected (403 — check credentials or restart qbittorrent to clear IP ban)."
      );
    } else {
      const detail = loginRes.body.trim();
      throw new Error(
        detail
          ? `qBittorrent auth HTTP ${loginRes.status}: ${detail}`
          : `qBittorrent auth returned HTTP ${loginRes.status}`
      );
    }
  }

  const qHeaders: Record<string, string> = {
    Referer: qbitBase,
    Origin: qbitBase,
  };
  if (cookieHeader) {
    qHeaders.Cookie = cookieHeader;
  }
  return qHeaders;
}

export async function collectDownloadsVpn(
  config: ResolvedDashConfig
): Promise<ModuleResult<DownloadsVpnSummary>> {
  const fetchedAt = new Date().toISOString();

  if (!config.vpnEnabled) {
    return {
      state: "unconfigured",
      data: null,
      error: "Downloads & VPN monitoring is disabled in Settings.",
      latencyMs: null,
      fetchedAt,
    };
  }

  const gluetunBase = trimTrailingSlash(config.gluetunUrl);
  const qbitBase = trimTrailingSlash(config.qbitUrl);

  if (!gluetunBase && !qbitBase) {
    return {
      state: "unconfigured",
      data: null,
      error:
        "Configure Gluetun (http://gluetun:8000) and/or qBittorrent in Settings → Infrastructure.",
      latencyMs: null,
      fetchedAt,
    };
  }

  const started = Date.now();

  // 1. Fetch Gluetun live Mullvad VPN status & public exit IP
  const vpn: DownloadsVpnSummary["vpn"] = {
    configured: Boolean(gluetunBase),
    connected: false,
    status: null,
    publicIp: null,
    country: null,
    region: null,
    city: null,
    organization: null,
    error: null,
  };

  if (gluetunBase) {
    const gHeaders: Record<string, string> = {};
    if (config.gluetunApiKey?.trim()) {
      gHeaders["X-API-Key"] = config.gluetunApiKey.trim();
    }
    try {
      const [ipRes, statusRes] = await Promise.all([
        requestJson<GluetunPublicIpRaw>(`${gluetunBase}/v1/publicip/ip`, {
          headers: gHeaders,
          timeoutMs: 4000,
        }),
        requestJson<GluetunStatusRaw>(`${gluetunBase}/v1/vpn/status`, {
          headers: gHeaders,
          timeoutMs: 3500,
        }).catch(() =>
          requestJson<GluetunStatusRaw>(`${gluetunBase}/v1/openvpn/status`, {
            headers: gHeaders,
            timeoutMs: 3500,
          }).catch(() => null)
        ),
      ]);

      const ipData = ipRes.data || {};
      const statusStr = statusRes?.data?.status?.trim() || null;
      const publicIp = ipData.public_ip?.trim() || null;

      vpn.status = statusStr;
      vpn.publicIp = publicIp;
      vpn.country = ipData.country?.trim() || null;
      vpn.region = ipData.region?.trim() || null;
      vpn.city = ipData.city?.trim() || null;
      vpn.organization = ipData.organization?.trim() || null;
      vpn.connected =
        Boolean(publicIp) &&
        (statusStr === null || statusStr.toLowerCase() === "running");

      if (!vpn.connected && !vpn.error) {
        vpn.error = statusStr
          ? `Tunnel status: ${statusStr}`
          : "No VPN exit IP reported by Gluetun";
      }
    } catch (err) {
      const msg = errMsg(err);
      vpn.error = msg.includes("401")
        ? "Gluetun control server returned 401 — add a Gluetun API Key in Settings → Infrastructure."
        : msg;
    }
  }

  // 2. Fetch qBittorrent transfer speeds, alt-speed mode & active torrent queue
  const qbit: DownloadsVpnSummary["qbit"] = {
    configured: Boolean(qbitBase && config.qbitPassword),
    connected: false,
    dlSpeedBytes: 0,
    upSpeedBytes: 0,
    altSpeedEnabled: false,
    activeCount: 0,
    downloadingCount: 0,
    seedingCount: 0,
    pausedCount: 0,
    totalCount: 0,
    torrents: [],
    error: null,
  };

  if (qbitBase) {
    try {
      const qHeaders = await loginQbitSession(
        qbitBase,
        config.qbitUsername || "admin",
        config.qbitPassword
      );

      const [transferRes, torrentsRes, speedModeRes] = await Promise.all([
        requestJson<QbitTransferInfoRaw>(`${qbitBase}/api/v2/transfer/info`, {
          headers: qHeaders,
          timeoutMs: 4000,
        }),
        requestJson<QbitTorrentRaw[]>(
          `${qbitBase}/api/v2/torrents/info?sort=added_on&reverse=true`,
          {
            headers: qHeaders,
            timeoutMs: 4500,
          }
        ).catch(() => ({ data: [] as QbitTorrentRaw[] })),
        requestText(`${qbitBase}/api/v2/transfer/speedLimitsMode`, {
          headers: qHeaders,
          timeoutMs: 3000,
        }).catch(() => null),
      ]);

      const rawTorrents = Array.isArray(torrentsRes.data) ? torrentsRes.data : [];
      let downloadingCount = 0;
      let seedingCount = 0;
      let pausedCount = 0;
      let activeCount = 0;

      const parsed: TorrentQueueItem[] = rawTorrents.map((t, idx) => {
        const st = (t.state || "unknown").trim();
        const stLower = st.toLowerCase();
        const dlspeed = Number(t.dlspeed) || 0;
        const upspeed = Number(t.upspeed) || 0;
        const progress = Math.max(
          0,
          Math.min(100, Math.round((Number(t.progress) || 0) * 1000) / 10)
        );

        if (stLower.includes("paused") || stLower.includes("stopped")) {
          pausedCount += 1;
        } else if (
          stLower === "downloading" ||
          stLower === "metadl" ||
          stLower === "forceddl" ||
          stLower === "stalleddl" ||
          stLower === "queueddl" ||
          stLower === "allocating" ||
          stLower === "checkingdl"
        ) {
          downloadingCount += 1;
        } else if (
          stLower === "uploading" ||
          stLower === "stalledup" ||
          stLower === "forcedup" ||
          stLower === "queuedup" ||
          stLower === "checkingup"
        ) {
          seedingCount += 1;
        }

        if (dlspeed > 0 || upspeed > 0 || stLower === "downloading" || stLower === "uploading") {
          activeCount += 1;
        }

        return {
          hash: t.hash || `torrent-${idx}`,
          name: t.name || "Untitled torrent",
          state: st,
          progress,
          dlspeed,
          upspeed,
          eta: Number(t.eta) || 0,
          size: Number(t.size) || 0,
        };
      });

      // Surface active/downloading items first, then most recently added
      parsed.sort((a, b) => {
        const aBusy = a.dlspeed > 0 || a.progress < 100 ? 1 : 0;
        const bBusy = b.dlspeed > 0 || b.progress < 100 ? 1 : 0;
        if (aBusy !== bBusy) return bBusy - aBusy;
        return b.dlspeed - a.dlspeed;
      });

      qbit.configured = true;
      qbit.connected = true;
      qbit.dlSpeedBytes = Number(transferRes.data?.dl_info_speed) || 0;
      qbit.upSpeedBytes = Number(transferRes.data?.up_info_speed) || 0;
      qbit.altSpeedEnabled = speedModeRes?.body.trim() === "1";
      qbit.activeCount = activeCount;
      qbit.downloadingCount = downloadingCount;
      qbit.seedingCount = seedingCount;
      qbit.pausedCount = pausedCount;
      qbit.totalCount = rawTorrents.length;
      qbit.torrents = parsed.slice(0, 6);
    } catch (err) {
      const msg = errMsg(err);
      // If user hasn't added a qBittorrent password yet and qBit returns 403, treat as unconfigured rather than error
      if (!config.qbitPassword && (msg.includes("403") || msg.includes("401"))) {
        qbit.configured = false;
        qbit.error = null;
      } else {
        qbit.error = msg;
      }
    }
  }

  const anyReachable = vpn.connected || Boolean(vpn.status) || qbit.connected;
  if (!anyReachable && vpn.error && (!qbit.configured || qbit.error)) {
    return {
      state: "error",
      data: { vpn, qbit },
      error: vpn.error || qbit.error || "Unable to reach Gluetun or qBittorrent.",
      latencyMs: Date.now() - started,
      fetchedAt,
    };
  }

  return {
    state: "ok",
    data: { vpn, qbit },
    error: null,
    latencyMs: Date.now() - started,
    fetchedAt,
  };
}

interface JellyfinSystemInfoRaw {
  ServerName?: string;
  Version?: string;
}

interface JellyfinCountsRaw {
  MovieCount?: number;
  SeriesCount?: number;
  EpisodeCount?: number;
}

interface JellyfinItemRaw {
  Id?: string;
  Name?: string;
  Type?: string;
  SeriesName?: string;
  ParentIndexNumber?: number;
  IndexNumber?: number;
  RunTimeTicks?: number;
  DateCreated?: string;
  ProductionYear?: number;
}

interface JellyfinSessionRaw {
  Id?: string;
  UserName?: string;
  Client?: string;
  DeviceName?: string;
  NowPlayingItem?: JellyfinItemRaw;
  PlayState?: {
    IsPaused?: boolean;
    PlayMethod?: string;
    PositionTicks?: number;
  };
  TranscodingInfo?: unknown;
}

function formatEpisodeCode(
  season: number | undefined,
  ep: number | undefined
): string | null {
  if (typeof season === "number" && typeof ep === "number") {
    return `S${String(season).padStart(2, "0")}E${String(ep).padStart(2, "0")}`;
  }
  if (typeof ep === "number") {
    return `E${String(ep).padStart(2, "0")}`;
  }
  return null;
}

export async function collectJellyfin(
  config: ResolvedDashConfig
): Promise<ModuleResult<JellyfinSummary>> {
  const fetchedAt = new Date().toISOString();
  const base = trimTrailingSlash(config.jellyfinUrl);
  const apiKey = config.jellyfinApiKey?.trim();

  if (!config.jellyfinEnabled || !base || !apiKey) {
    return {
      state: "unconfigured",
      data: null,
      error:
        "Add your Jellyfin API Key in Settings → Infrastructure to view live streams, library counts, and recently added media.",
      latencyMs: null,
      fetchedAt,
    };
  }

  const headers = {
    "X-Emby-Token": apiKey,
    Accept: "application/json",
  };

  try {
    const started = Date.now();
    const [infoRes, countsRes, sessionsRes, recentRes] = await Promise.all([
      requestJson<JellyfinSystemInfoRaw>(`${base}/System/Info`, {
        headers,
        timeoutMs: 4000,
        allowInsecureTls: true,
      }),
      requestJson<JellyfinCountsRaw>(`${base}/Items/Counts`, {
        headers,
        timeoutMs: 4000,
        allowInsecureTls: true,
      }).catch(() => ({ data: {} as JellyfinCountsRaw })),
      requestJson<JellyfinSessionRaw[]>(`${base}/Sessions`, {
        headers,
        timeoutMs: 4000,
        allowInsecureTls: true,
      }).catch(() => ({ data: [] as JellyfinSessionRaw[] })),
      requestJson<{ Items?: JellyfinItemRaw[] }>(
        `${base}/Items?Recursive=true&IncludeItemTypes=Movie,Episode&SortBy=DateCreated&SortOrder=Descending&Limit=6&Fields=DateCreated,ProductionYear,SeriesName,ParentIndexNumber,IndexNumber`,
        {
          headers,
          timeoutMs: 4500,
          allowInsecureTls: true,
        }
      ).catch(() => ({ data: { Items: [] as JellyfinItemRaw[] } })),
    ]);

    const rawSessions = Array.isArray(sessionsRes.data) ? sessionsRes.data : [];
    const sessions: JellyfinSessionItem[] = [];
    let transcodingStreams = 0;

    for (const s of rawSessions) {
      if (!s.NowPlayingItem) continue;
      const item = s.NowPlayingItem;
      const epCode = formatEpisodeCode(item.ParentIndexNumber, item.IndexNumber);
      const isEpisode = item.Type === "Episode" && item.SeriesName;
      const title = isEpisode ? item.SeriesName! : item.Name || "Playing";
      const subtitle = isEpisode
        ? [epCode, item.Name].filter(Boolean).join(" · ") || null
        : item.ProductionYear
          ? String(item.ProductionYear)
          : null;

      const rawMethod = (s.PlayState?.PlayMethod || "").toLowerCase();
      let playMethod: JellyfinSessionItem["playMethod"] = "Unknown";
      if (s.TranscodingInfo || rawMethod === "transcode") {
        playMethod = "Transcode";
        transcodingStreams += 1;
      } else if (rawMethod === "directstream") {
        playMethod = "DirectStream";
      } else if (rawMethod === "directplay") {
        playMethod = "DirectPlay";
      }

      const pos = Number(s.PlayState?.PositionTicks) || 0;
      const dur = Number(item.RunTimeTicks) || 0;
      const progressPct =
        dur > 0 ? Math.max(0, Math.min(100, Math.round((pos / dur) * 100))) : 0;

      sessions.push({
        id: s.Id || `${s.UserName || "user"}-${item.Id || sessions.length}`,
        userName: s.UserName || "Viewer",
        client: s.Client || "Jellyfin",
        deviceName: s.DeviceName || "Device",
        title,
        subtitle,
        itemType: item.Type || "Video",
        isPaused: Boolean(s.PlayState?.IsPaused),
        playMethod,
        progressPct,
      });
    }

    const rawRecent = Array.isArray(recentRes.data?.Items)
      ? recentRes.data.Items
      : [];
    const recentItems: JellyfinRecentItem[] = rawRecent.slice(0, 6).map((item, idx) => {
      const epCode = formatEpisodeCode(item.ParentIndexNumber, item.IndexNumber);
      const isEpisode = item.Type === "Episode" && item.SeriesName;
      return {
        id: item.Id || `recent-${idx}`,
        title: isEpisode ? item.SeriesName! : item.Name || "Untitled",
        subtitle: isEpisode
          ? [epCode, item.Name].filter(Boolean).join(" · ") || null
          : item.ProductionYear
            ? String(item.ProductionYear)
            : "Movie",
        itemType: item.Type || "Movie",
        dateCreated: item.DateCreated || null,
        year: typeof item.ProductionYear === "number" ? item.ProductionYear : null,
      };
    });

    return {
      state: "ok",
      data: {
        serverName: infoRes.data?.ServerName?.trim() || "Jellyfin",
        version: infoRes.data?.Version?.trim() || null,
        movieCount: Number(countsRes.data?.MovieCount) || 0,
        seriesCount: Number(countsRes.data?.SeriesCount) || 0,
        episodeCount: Number(countsRes.data?.EpisodeCount) || 0,
        activeStreams: sessions.length,
        transcodingStreams,
        sessions,
        recentItems,
      },
      error: null,
      latencyMs: Date.now() - started,
      fetchedAt,
    };
  } catch (err) {
    return {
      state: "error",
      data: null,
      error: errMsg(err),
      latencyMs: null,
      fetchedAt,
    };
  }
}

export async function getDashboardData(forceRefresh = false): Promise<DashboardPayload> {
  const now = Date.now();
  if (
    !forceRefresh &&
    globalThis.__dashCache &&
    globalThis.__dashCache.expiresAt > now
  ) {
    return { ...globalThis.__dashCache.payload, fromCache: true };
  }

  const config = getResolvedConfig();
  const publicSettings = getPublicSettings();

  const [
    budget,
    garage,
    travel,
    merchant,
    proxmox,
    adguard,
    docker,
    updater,
    semaphore,
    vpn,
    jellyfin,
    caddy,
    services,
  ] = await Promise.all([
    collectBudget(config),
    collectGarage(config),
    collectTravel(config),
    collectMerchant(config),
    collectProxmox(config),
    collectAdGuard(config),
    collectDocker(config),
    collectUpdater(config),
    collectSemaphore(config),
    collectDownloadsVpn(config),
    collectJellyfin(config),
    fetchCaddyTopology(config),
    checkServiceLinks(),
  ]);

  const attention = buildAttentionList({
    config,
    budget,
    garage,
    proxmox,
    adguard,
    docker,
    semaphore,
    vpn,
    merchant,
  });

  const payload: DashboardPayload = {
    generatedAt: new Date().toISOString(),
    fromCache: false,
    settings: publicSettings,
    attention,
    apps: { budget, garage, travel },
    merchant,
    infra: { proxmox, adguard, docker, updater, semaphore, vpn, jellyfin, caddy },
    services,
  };

  globalThis.__dashCache = {
    payload,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  return payload;
}
