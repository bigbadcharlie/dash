"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Cloud,
  Container,
  Cpu,
  DownloadCloud,
  Flame,
  GitBranch,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Network,
  Radio,
  Router,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Tv,
  Webhook,
  X,
} from "lucide-react";
import type {
  CaddyRouteItem,
  DashboardPayload,
  DockerContainerItem,
  MerchantChannelStatus,
  ProxmoxGuest,
  TrivyImageReport,
  UpdaterStack,
} from "@/lib/types";
import type { SettingsTab } from "./SettingsDrawer";

type TopoFilter = "all" | "wan" | "https" | "apis" | "docker" | "issues";
type DockerGroupMode = "network" | "stack";
type EdgeKind =
  | "dns"
  | "https"
  | "lan_proxy"
  | "host"
  | "tls"
  | "api"
  | "cloud_sync"
  | "wan"
  | "vpn";

interface TopoEdge {
  id: string;
  from: string;
  to: string;
  kind: EdgeKind;
  label?: string;
}

interface ApiFlowLink {
  id: string;
  from: string;
  fromLabel: string;
  to: string;
  toLabel: string;
  endpoint: string;
  auth: string;
  status: "ok" | "warn" | "error" | "muted";
  latencyMs: number | null;
  kind: "api" | "cloud_sync";
}

interface ComputedPath {
  id: string;
  from: string;
  to: string;
  kind: EdgeKind;
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface TopologyViewProps {
  data: DashboardPayload;
  onSelectRebuild: (stack: UpdaterStack) => void;
  onOpenSettings: (tab: SettingsTab) => void;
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

function formatUptime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function extractHostFromUrl(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function isIpv4(str: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(str);
}

function matchContainerToRoute(
  container: DockerContainerItem,
  route: CaddyRouteItem
): boolean {
  if (route.targetKind !== "docker") return false;
  const target = route.targetHost.toLowerCase();
  const cName = container.name.toLowerCase();
  const cService = (container.composeService || "").toLowerCase();
  const cProject = (container.composeProject || "").toLowerCase();

  if (cName === target || cService === target) return true;
  if (cName.startsWith(`${target}-`) || cName.startsWith(`${target}_`)) {
    return true;
  }
  if (
    cProject &&
    cProject === target &&
    !cName.includes("proxy") &&
    !cName.includes("db")
  ) {
    return true;
  }
  return false;
}

function matchContainerByServiceName(
  containers: DockerContainerItem[],
  service: string
): DockerContainerItem | null {
  const target = service.toLowerCase();
  return (
    containers.find((c) => c.name.toLowerCase() === target) ||
    containers.find((c) => (c.composeService || "").toLowerCase() === target) ||
    containers.find(
      (c) =>
        (c.composeProject || "").toLowerCase() === target &&
        !c.name.toLowerCase().includes("proxy") &&
        !c.name.toLowerCase().includes("db")
    ) ||
    containers.find((c) => c.name.toLowerCase().includes(target)) ||
    null
  );
}

function matchTrivyImage(
  image: string,
  trivyImages: TrivyImageReport[]
): TrivyImageReport | null {
  if (!image || trivyImages.length === 0) return null;
  const norm = (s: string) => s.toLowerCase().replace(/:latest$/, "");
  const exact = trivyImages.find(
    (t) => t.image.toLowerCase() === image.toLowerCase()
  );
  if (exact) return exact;
  return trivyImages.find((t) => norm(t.image) === norm(image)) || null;
}

function findUpdaterStack(
  name: string,
  composeProject: string | null | undefined,
  stacks: UpdaterStack[]
): UpdaterStack | null {
  const candidates = [composeProject, name]
    .filter((v): v is string => Boolean(v))
    .map((v) => v.toLowerCase());
  for (const cand of candidates) {
    const exact = stacks.find((s) => s.name.toLowerCase() === cand);
    if (exact) return exact;
    const prefix = stacks.find(
      (s) =>
        cand.startsWith(`${s.name.toLowerCase()}-`) ||
        cand.startsWith(`${s.name.toLowerCase()}_`)
    );
    if (prefix) return prefix;
  }
  return null;
}

function moduleStateToStatus(
  state: "ok" | "unconfigured" | "error"
): "ok" | "warn" | "error" | "muted" {
  if (state === "ok") return "ok";
  if (state === "error") return "error";
  return "muted";
}

export function TopologyView({
  data,
  onSelectRebuild,
  onOpenSettings,
}: TopologyViewProps) {
  const [filter, setFilter] = useState<TopoFilter>("all");
  const [groupMode, setGroupMode] = useState<DockerGroupMode>("network");
  const [showCves, setShowCves] = useState<boolean>(true);
  const [showApis, setShowApis] = useState<boolean>(false);
  const [showInternet, setShowInternet] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [paths, setPaths] = useState<ComputedPath[]>([]);
  const [svgSize, setSvgSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const canvasRef = useRef<HTMLDivElement>(null);
  const nodeElementsRef = useRef<Map<string, HTMLElement>>(new Map());

  const registerNode = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) {
        nodeElementsRef.current.set(id, el);
      } else {
        nodeElementsRef.current.delete(id);
      }
    },
    []
  );

  // --- Extract live data sources ---
  const pve = data.infra.proxmox.state === "ok" ? data.infra.proxmox.data : null;
  const ag = data.infra.adguard.state === "ok" ? data.infra.adguard.data : null;
  const docker = data.infra.docker.state === "ok" ? data.infra.docker.data : null;
  const trivy =
    data.infra.semaphore.state === "ok" && data.infra.semaphore.data?.trivy?.available
      ? data.infra.semaphore.data.trivy
      : null;
  const updaterStacks = data.infra.updater.data?.stacks || [];
  const caddyLive = data.infra.caddy?.available ? data.infra.caddy : null;
  const vpnSummary =
    data.settings.vpnEnabled && data.infra.vpn?.state === "ok"
      ? data.infra.vpn.data
      : null;
  const jellyfinSummary =
    data.settings.jellyfinEnabled && data.infra.jellyfin?.state === "ok"
      ? data.infra.jellyfin.data
      : null;
  const merchant =
    data.settings.merchantEnabled && data.merchant?.state === "ok"
      ? data.merchant.data
      : null;

  const pveHostIp = extractHostFromUrl(data.settings.proxmoxUrl);
  const adguardHostIp = extractHostFromUrl(data.settings.adguardUrl);
  const apisVisible = showApis || filter === "apis";

  // Effective Caddy routes: live parsed Caddyfile if available, else inferred from settings & services
  const effectiveRoutes: CaddyRouteItem[] = (() => {
    if (caddyLive && caddyLive.routes.length > 0) {
      return caddyLive.routes;
    }
    const inferred: CaddyRouteItem[] = [];
    const seen = new Set<string>();
    const addRoute = (
      pubUrl: string,
      targetHost: string,
      targetPort: string | null,
      targetKind: "docker" | "lan"
    ) => {
      const host = extractHostFromUrl(pubUrl);
      if (!host || seen.has(host)) return;
      seen.add(host);
      const isHttps = pubUrl.startsWith("https://");
      inferred.push({
        host,
        url: pubUrl,
        upstream: targetPort ? `${targetHost}:${targetPort}` : targetHost,
        targetHost,
        targetPort,
        targetKind,
        tlsMode: isHttps ? "https" : "http",
      });
    };

    addRoute(data.settings.dashPublicUrl, "dash", "3000", "docker");
    addRoute(data.settings.budgetPublicUrl, "budget", "3000", "docker");
    addRoute(data.settings.garagePublicUrl, "garage", "3000", "docker");
    addRoute(data.settings.travelPublicUrl, "travel", "3000", "docker");
    if (data.settings.semaphorePublicUrl) {
      addRoute(data.settings.semaphorePublicUrl, "semaphore", "3000", "docker");
    }

    for (const svc of data.services) {
      const host = extractHostFromUrl(svc.url);
      if (!host || seen.has(host)) continue;
      const checkHost = extractHostFromUrl(svc.check_url);
      if (checkHost && isIpv4(checkHost)) {
        let port: string | null = null;
        try {
          port = new URL(svc.check_url || "").port || null;
        } catch {
          port = null;
        }
        addRoute(svc.url, checkHost, port, "lan");
      } else if (host.endsWith(".home.arpa")) {
        const sub = host.split(".")[0];
        addRoute(svc.url, sub, null, "docker");
      }
    }
    return inferred.sort((a, b) => a.host.localeCompare(b.host));
  })();

  // Enrich Proxmox guests with fallback LAN IP matching when QEMU guest agent isn't installed
  const guests: Array<ProxmoxGuest & { resolvedIp: string | null }> = (
    pve?.guests || []
  ).map((guest) => {
    let resolvedIp = guest.ip || null;
    const gName = guest.name.toLowerCase();

    if (!resolvedIp && adguardHostIp && isIpv4(adguardHostIp)) {
      if (gName.includes("dns") || gName.includes("adguard")) {
        resolvedIp = adguardHostIp;
      }
    }
    if (!resolvedIp) {
      for (const svc of data.services) {
        const sName = svc.name.toLowerCase();
        const sHost = extractHostFromUrl(svc.url).split(".")[0].toLowerCase();
        const checkIp = extractHostFromUrl(svc.check_url);
        if (
          checkIp &&
          isIpv4(checkIp) &&
          (gName.includes(sHost) ||
            sHost.includes(gName) ||
            (gName.includes("ha") && sName.includes("home assistant")) ||
            (gName.includes("jellyfin") && sName.includes("jellyfin")))
        ) {
          resolvedIp = checkIp;
          break;
        }
      }
    }
    if (!resolvedIp) {
      for (const r of effectiveRoutes) {
        if (r.targetKind !== "lan") continue;
        const sub = r.host.split(".")[0].toLowerCase();
        if (
          gName === sub ||
          gName.includes(sub) ||
          sub.includes(gName) ||
          (sub === "ha" && gName.includes("home"))
        ) {
          resolvedIp = r.targetHost;
          break;
        }
      }
    }
    return { ...guest, resolvedIp };
  });

  // Detect Docker host guest & Tailscale/VPN subnet router guest on Proxmox
  const dockerHostGuest =
    guests.find((g) => g.name.toLowerCase().includes("docker")) ||
    guests.find((g) => g.type === "qemu" && g.status === "running") ||
    null;

  const tailscaleGuest =
    guests.find((g) => /tailscale|wireguard|\bvpn\b/i.test(g.name)) || null;

  const jellyfinGuest =
    guests.find((g) => g.name.toLowerCase().includes("jellyfin")) || null;

  // Match Caddy routes to Proxmox host and guests
  const pveHostRoutes = effectiveRoutes.filter(
    (r) =>
      r.targetKind === "lan" &&
      ((pveHostIp && r.targetHost === pveHostIp) ||
        r.host.toLowerCase().startsWith("pve."))
  );

  const routesByGuestId = new Map<number, CaddyRouteItem[]>();
  for (const guest of guests) {
    const gName = guest.name.toLowerCase();
    const matched = effectiveRoutes.filter((r) => {
      if (r.targetKind !== "lan") return false;
      if (guest.resolvedIp && r.targetHost === guest.resolvedIp) return true;
      const sub = r.host.split(".")[0].toLowerCase();
      if (sub === gName) return true;
      if (sub === "ha" && (gName.includes("ha") || gName.includes("home"))) {
        return true;
      }
      if (sub === "dns" && (gName.includes("dns") || gName.includes("adguard"))) {
        return true;
      }
      return false;
    });
    if (matched.length > 0) {
      routesByGuestId.set(guest.vmid, matched);
    }
  }

  // Match Caddy routes and Trivy CVE reports to Docker containers
  const allContainers = docker?.containers || [];
  const routesByContainerId = new Map<string, CaddyRouteItem[]>();
  const trivyByContainerId = new Map<string, TrivyImageReport>();

  for (const c of allContainers) {
    const matchedRoutes = effectiveRoutes.filter((r) =>
      matchContainerToRoute(c, r)
    );
    if (matchedRoutes.length > 0) {
      routesByContainerId.set(c.id, matchedRoutes);
    }
    if (trivy) {
      const report = matchTrivyImage(c.image, trivy.images);
      if (report) {
        trivyByContainerId.set(c.id, report);
      }
    }
  }

  // Identify key integration containers dynamically for live API flow mapping
  const dashContainer = matchContainerByServiceName(allContainers, "dash");
  const budgetContainer = matchContainerByServiceName(allContainers, "budget");
  const garageContainer = matchContainerByServiceName(allContainers, "garage");
  const travelContainer = matchContainerByServiceName(allContainers, "travel");
  const semaphoreContainer = matchContainerByServiceName(
    allContainers,
    "semaphore"
  );
  const dockerProxyContainer = matchContainerByServiceName(
    allContainers,
    "docker-socket-proxy"
  );
  const gluetunContainer = matchContainerByServiceName(allContainers, "gluetun");
  const qbitContainer = matchContainerByServiceName(allContainers, "qbittorrent");
  const seerrContainer =
    matchContainerByServiceName(allContainers, "seerr") ||
    matchContainerByServiceName(allContainers, "jellyseerr");
  const sonarrContainer = matchContainerByServiceName(allContainers, "sonarr");
  const radarrContainer = matchContainerByServiceName(allContainers, "radarr");
  const prowlarrContainer = matchContainerByServiceName(allContainers, "prowlarr");

  const dashNodeId = dashContainer
    ? `container-${dashContainer.id}`
    : dockerHostGuest
      ? `guest-${dockerHostGuest.vmid}`
      : null;

  // Build Cloud & Production channels list (from live Summary API or default Square/eBay/Poshmark channels)
  const merchantChannels: Array<{
    id: string;
    key: string;
    name: string;
    status: MerchantChannelStatus["status"] | "configured";
    listedCount: number | null;
    errorCount: number | null;
    pendingCount: number | null;
    lastSyncAt: string | null;
    detail: string | null;
    href: string;
  }> = (() => {
    if (!merchant) return [];
    const defaultUrls: Record<string, string> = {
      square: data.settings.merchantSquareDashboardUrl,
      ebay: data.settings.merchantEbaySellerUrl,
      poshmark: data.settings.merchantPoshmarkUrl,
    };
    if (merchant.liveStats && merchant.liveStats.channels.length > 0) {
      return merchant.liveStats.channels.map((ch) => ({
        id: `cloud-channel-${ch.key}`,
        key: ch.key,
        name: ch.name,
        status: ch.status,
        listedCount: ch.listedCount,
        errorCount: ch.errorCount,
        pendingCount: ch.pendingCount,
        lastSyncAt: ch.lastSyncAt,
        detail: ch.detail,
        href: defaultUrls[ch.key] || merchant.appProbe?.url || merchant.storeProbe?.url || "",
      }));
    }
    return [
      {
        id: "cloud-channel-square",
        key: "square",
        name: "Square",
        status: "configured",
        listedCount: null,
        errorCount: null,
        pendingCount: null,
        lastSyncAt: null,
        detail: "POS & catalog sync target",
        href: data.settings.merchantSquareDashboardUrl,
      },
      {
        id: "cloud-channel-ebay",
        key: "ebay",
        name: "eBay",
        status: "configured",
        listedCount: null,
        errorCount: null,
        pendingCount: null,
        lastSyncAt: null,
        detail: "Seller Hub sync target",
        href: data.settings.merchantEbaySellerUrl,
      },
      {
        id: "cloud-channel-poshmark",
        key: "poshmark",
        name: "Poshmark",
        status: "configured",
        listedCount: null,
        errorCount: null,
        pendingCount: null,
        lastSyncAt: null,
        detail: "Closet cross-list target",
        href: data.settings.merchantPoshmarkUrl,
      },
    ];
  })();

  // Build live API Flow mappings dynamically from active collectors
  const apiLinks: ApiFlowLink[] = [];
  if (dashNodeId) {
    const dashLabel = dashContainer?.name || "HomeHub (dash)";
    if (budgetContainer) {
      apiLinks.push({
        id: "api-dash-budget",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: `container-${budgetContainer.id}`,
        toLabel: budgetContainer.name,
        endpoint: "GET /api/summary",
        auth: data.settings.budgetTokenConfigured ? "Bearer" : "Internal",
        status: moduleStateToStatus(data.apps.budget.state),
        latencyMs: data.apps.budget.latencyMs,
        kind: "api",
      });
    }
    if (garageContainer) {
      apiLinks.push({
        id: "api-dash-garage",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: `container-${garageContainer.id}`,
        toLabel: garageContainer.name,
        endpoint: "GET /api/summary",
        auth: "Internal",
        status: moduleStateToStatus(data.apps.garage.state),
        latencyMs: data.apps.garage.latencyMs,
        kind: "api",
      });
    }
    if (travelContainer) {
      apiLinks.push({
        id: "api-dash-travel",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: `container-${travelContainer.id}`,
        toLabel: travelContainer.name,
        endpoint: "GET /api/summary",
        auth: "Internal",
        status: moduleStateToStatus(data.apps.travel.state),
        latencyMs: data.apps.travel.latencyMs,
        kind: "api",
      });
    }
    if (dockerProxyContainer) {
      apiLinks.push({
        id: "api-dash-dockerproxy",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: `container-${dockerProxyContainer.id}`,
        toLabel: dockerProxyContainer.name,
        endpoint: "GET /containers/json",
        auth: "RO Socket",
        status: moduleStateToStatus(data.infra.docker.state),
        latencyMs: data.infra.docker.latencyMs,
        kind: "api",
      });
    }
    if (semaphoreContainer && data.settings.semaphoreEnabled) {
      apiLinks.push({
        id: "api-dash-semaphore",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: `container-${semaphoreContainer.id}`,
        toLabel: semaphoreContainer.name,
        endpoint: "GET/POST /api/project/*",
        auth: data.settings.semaphoreTokenConfigured ? "Bearer" : "Unconfigured",
        status: moduleStateToStatus(data.infra.semaphore.state),
        latencyMs: data.infra.semaphore.latencyMs,
        kind: "api",
      });
    }
    if (gluetunContainer && data.settings.vpnEnabled) {
      apiLinks.push({
        id: "api-dash-gluetun",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: `container-${gluetunContainer.id}`,
        toLabel: gluetunContainer.name,
        endpoint: vpnSummary?.qbit.connected
          ? "GET :8000/v1/publicip + :8080/api/v2"
          : "GET :8000/v1/publicip/ip",
        auth: data.settings.gluetunApiKeyConfigured ? "API Key" : "Internal",
        status: vpnSummary
          ? vpnSummary.vpn.connected
            ? "ok"
            : "error"
          : moduleStateToStatus(data.infra.vpn.state),
        latencyMs: data.infra.vpn.latencyMs,
        kind: "api",
      });
    }
    if (jellyfinGuest && data.settings.jellyfinEnabled) {
      apiLinks.push({
        id: "api-dash-jellyfin",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: `guest-${jellyfinGuest.vmid}`,
        toLabel: `${jellyfinGuest.name} (LXC ${jellyfinGuest.vmid})`,
        endpoint: "GET :8096/Sessions & Counts",
        auth: data.settings.jellyfinApiKeyConfigured ? "API Key" : "Unconfigured",
        status: moduleStateToStatus(data.infra.jellyfin.state),
        latencyMs: data.infra.jellyfin.latencyMs,
        kind: "api",
      });
    }
    if (dockerHostGuest && data.settings.updaterEnabled) {
      apiLinks.push({
        id: "api-dash-updater",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: `guest-${dockerHostGuest.vmid}`,
        toLabel: `${dockerHostGuest.name} (updater :9410)`,
        endpoint: "GET /stacks, /trivy, /caddy",
        auth: data.settings.updaterTokenConfigured ? "Bearer" : "Unconfigured",
        status: moduleStateToStatus(data.infra.updater.state),
        latencyMs: data.infra.updater.latencyMs,
        kind: "api",
      });
    }
    if (pve) {
      apiLinks.push({
        id: "api-dash-pve",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: "pve-host",
        toLabel: `Proxmox VE (${pve.node})`,
        endpoint: "GET :8006/api2/json",
        auth: "PVEAuditor",
        status: moduleStateToStatus(data.infra.proxmox.state),
        latencyMs: data.infra.proxmox.latencyMs,
        kind: "api",
      });
    }
    if (ag) {
      apiLinks.push({
        id: "api-dash-adguard",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: "adguard",
        toLabel: "AdGuard Home",
        endpoint: "GET /control/status & stats",
        auth: "Basic Auth",
        status: moduleStateToStatus(data.infra.adguard.state),
        latencyMs: data.infra.adguard.latencyMs,
        kind: "api",
      });
    }
    if (merchant) {
      const hasSummary = Boolean(data.settings.merchantSummaryUrl.trim());
      apiLinks.push({
        id: "api-dash-merchant",
        from: dashNodeId,
        fromLabel: dashLabel,
        to: "cloud-merchant",
        toLabel: merchant.name,
        endpoint: hasSummary ? "GET /api/summary" : "HTTPS Uptime Probe",
        auth: hasSummary
          ? data.settings.merchantSummaryTokenConfigured
            ? "Bearer"
            : "Public"
          : "TLS Probe",
        status: merchant.liveStatsError
          ? "error"
          : merchant.storeProbe?.reachability === "offline"
            ? "error"
            : merchant.liveStats || merchant.storeProbe?.reachability === "online"
              ? "ok"
              : "muted",
        latencyMs: data.merchant.latencyMs,
        kind: "api",
      });
    }
  }

  // Media Automation Pipeline: Seerr -> Sonarr/Radarr/Jellyfin, Prowlarr -> Sonarr/Radarr, Arr -> qBit/Gluetun -> Jellyfin
  const pairStatus = (
    aRunning: boolean,
    bRunning: boolean
  ): "ok" | "warn" => (aRunning && bRunning ? "ok" : "warn");
  const downloadClientTarget = qbitContainer || gluetunContainer;
  const jellyfinNodeId = jellyfinGuest ? `guest-${jellyfinGuest.vmid}` : null;
  const jellyfinRunning = jellyfinGuest?.status === "running";

  if (seerrContainer) {
    const seerrRunning = seerrContainer.state === "running";
    if (sonarrContainer) {
      apiLinks.push({
        id: "api-seerr-sonarr",
        from: `container-${seerrContainer.id}`,
        fromLabel: seerrContainer.name,
        to: `container-${sonarrContainer.id}`,
        toLabel: sonarrContainer.name,
        endpoint: "POST :8989/api/v3/series",
        auth: "API Key",
        status: pairStatus(seerrRunning, sonarrContainer.state === "running"),
        latencyMs: null,
        kind: "api",
      });
    }
    if (radarrContainer) {
      apiLinks.push({
        id: "api-seerr-radarr",
        from: `container-${seerrContainer.id}`,
        fromLabel: seerrContainer.name,
        to: `container-${radarrContainer.id}`,
        toLabel: radarrContainer.name,
        endpoint: "POST :7878/api/v3/movie",
        auth: "API Key",
        status: pairStatus(seerrRunning, radarrContainer.state === "running"),
        latencyMs: null,
        kind: "api",
      });
    }
    if (jellyfinGuest && jellyfinNodeId) {
      apiLinks.push({
        id: "api-seerr-jellyfin",
        from: `container-${seerrContainer.id}`,
        fromLabel: seerrContainer.name,
        to: jellyfinNodeId,
        toLabel: `${jellyfinGuest.name} (LXC ${jellyfinGuest.vmid})`,
        endpoint: "Auth & Library Sync :8096",
        auth: "API Key",
        status: pairStatus(seerrRunning, jellyfinRunning),
        latencyMs: null,
        kind: "api",
      });
    }
  }

  if (prowlarrContainer) {
    const prowRunning = prowlarrContainer.state === "running";
    if (sonarrContainer) {
      apiLinks.push({
        id: "api-prowlarr-sonarr",
        from: `container-${prowlarrContainer.id}`,
        fromLabel: prowlarrContainer.name,
        to: `container-${sonarrContainer.id}`,
        toLabel: sonarrContainer.name,
        endpoint: "Indexer Sync (Torznab)",
        auth: "API Key",
        status: pairStatus(prowRunning, sonarrContainer.state === "running"),
        latencyMs: null,
        kind: "api",
      });
    }
    if (radarrContainer) {
      apiLinks.push({
        id: "api-prowlarr-radarr",
        from: `container-${prowlarrContainer.id}`,
        fromLabel: prowlarrContainer.name,
        to: `container-${radarrContainer.id}`,
        toLabel: radarrContainer.name,
        endpoint: "Indexer Sync (Torznab)",
        auth: "API Key",
        status: pairStatus(prowRunning, radarrContainer.state === "running"),
        latencyMs: null,
        kind: "api",
      });
    }
  }

  if (sonarrContainer) {
    const sonarrRunning = sonarrContainer.state === "running";
    if (downloadClientTarget) {
      apiLinks.push({
        id: "api-sonarr-qbit",
        from: `container-${sonarrContainer.id}`,
        fromLabel: sonarrContainer.name,
        to: `container-${downloadClientTarget.id}`,
        toLabel: downloadClientTarget.name,
        endpoint: "Send TV Torrents :8080",
        auth: "WebUI Auth",
        status: pairStatus(sonarrRunning, downloadClientTarget.state === "running"),
        latencyMs: null,
        kind: "api",
      });
    }
    if (jellyfinGuest && jellyfinNodeId) {
      apiLinks.push({
        id: "api-sonarr-jellyfin",
        from: `container-${sonarrContainer.id}`,
        fromLabel: sonarrContainer.name,
        to: jellyfinNodeId,
        toLabel: `${jellyfinGuest.name} (LXC ${jellyfinGuest.vmid})`,
        endpoint: "/mnt/media & Library Scan",
        auth: "NFS / API",
        status: pairStatus(sonarrRunning, jellyfinRunning),
        latencyMs: null,
        kind: "api",
      });
    }
  }

  if (radarrContainer) {
    const radarrRunning = radarrContainer.state === "running";
    if (downloadClientTarget) {
      apiLinks.push({
        id: "api-radarr-qbit",
        from: `container-${radarrContainer.id}`,
        fromLabel: radarrContainer.name,
        to: `container-${downloadClientTarget.id}`,
        toLabel: downloadClientTarget.name,
        endpoint: "Send Movie Torrents :8080",
        auth: "WebUI Auth",
        status: pairStatus(radarrRunning, downloadClientTarget.state === "running"),
        latencyMs: null,
        kind: "api",
      });
    }
    if (jellyfinGuest && jellyfinNodeId) {
      apiLinks.push({
        id: "api-radarr-jellyfin",
        from: `container-${radarrContainer.id}`,
        fromLabel: radarrContainer.name,
        to: jellyfinNodeId,
        toLabel: `${jellyfinGuest.name} (LXC ${jellyfinGuest.vmid})`,
        endpoint: "/mnt/media & Library Scan",
        auth: "NFS / API",
        status: pairStatus(radarrRunning, jellyfinRunning),
        latencyMs: null,
        kind: "api",
      });
    }
  }

  if (merchant) {
    for (const ch of merchantChannels) {
      apiLinks.push({
        id: `sync-merchant-${ch.key}`,
        from: "cloud-merchant",
        fromLabel: merchant.name,
        to: ch.id,
        toLabel: ch.name,
        endpoint: "Catalog & Order Sync",
        auth: "OAuth / API",
        status:
          ch.status === "ok"
            ? "ok"
            : ch.status === "error" || ch.status === "disconnected"
              ? "error"
              : ch.status === "warn" || ch.status === "syncing"
                ? "warn"
                : "muted",
        latencyMs: null,
        kind: "cloud_sync",
      });
    }
    if (merchant.deploy && dashNodeId) {
      apiLinks.push({
        id: "api-dash-github",
        from: dashNodeId,
        fromLabel: dashContainer?.name || "HomeHub (dash)",
        to: "cloud-github",
        toLabel: `GitHub (${merchant.deploy.repo})`,
        endpoint: "GET /actions/runs",
        auth: data.settings.merchantGithubTokenConfigured ? "PAT" : "Public",
        status:
          merchant.deploy.status === "success"
            ? "ok"
            : merchant.deploy.status === "failure"
              ? "error"
              : merchant.deploy.status === "running"
                ? "warn"
                : "muted",
        latencyMs: null,
        kind: "api",
      });
    }
  }

  const apiNodeIds = new Set<string>();
  for (const link of apiLinks) {
    apiNodeIds.add(link.from);
    apiNodeIds.add(link.to);
  }

  // Filter containers according to toolbar filter
  const visibleContainers = allContainers.filter((c) => {
    const nodeId = `container-${c.id}`;
    const hasRoute = (routesByContainerId.get(c.id)?.length || 0) > 0;
    const isCaddyContainer =
      c.name.toLowerCase() === "caddy" ||
      c.image.toLowerCase().includes("caddy");
    const isStepCa =
      c.name.toLowerCase().includes("step-ca") ||
      c.image.toLowerCase().includes("step-ca");
    const cve = trivyByContainerId.get(c.id);
    const hasIssue =
      c.state !== "running" ||
      c.health === "unhealthy" ||
      (cve ? cve.critical > 0 : false);

    // Caddy is already represented in the Edge column, so hide duplicate card unless viewing Docker-only
    if (isCaddyContainer && filter !== "docker") return false;

    if (filter === "wan") {
      return (
        isStepCa ||
        (dashContainer !== null && c.id === dashContainer.id) ||
        (gluetunContainer !== null && c.id === gluetunContainer.id) ||
        (qbitContainer !== null && c.id === qbitContainer.id)
      );
    }
    if (filter === "https") return hasRoute || isStepCa;
    if (filter === "apis") return apiNodeIds.has(nodeId);
    if (filter === "issues") return hasIssue;
    return true;
  });

  // Group visible containers dynamically by Network or Compose Stack
  const containerGroups: Array<{
    key: string;
    label: string;
    badge: string;
    isProxyNet: boolean;
    containers: DockerContainerItem[];
  }> = (() => {
    const map = new Map<string, DockerContainerItem[]>();
    for (const c of visibleContainers) {
      let key: string;
      if (groupMode === "network") {
        const nets = c.networks || [];
        if (nets.includes("proxy")) {
          key = "proxy";
        } else if (nets.length > 0) {
          key = nets[0];
        } else {
          key = "default";
        }
      } else {
        key = c.composeProject || "standalone";
      }
      const list = map.get(key) || [];
      list.push(c);
      map.set(key, list);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => {
        if (a === "proxy") return -1;
        if (b === "proxy") return 1;
        return a.localeCompare(b);
      })
      .map(([key, list]) => ({
        key,
        label:
          groupMode === "network"
            ? key === "proxy"
              ? "proxy network"
              : `${key} network`
            : key === "standalone"
              ? "Standalone containers"
              : `${key} stack`,
        badge:
          groupMode === "network"
            ? key === "proxy"
              ? "Caddy-routable"
              : "Isolated"
            : `${list.length} svc`,
        isProxyNet: groupMode === "network" && key === "proxy",
        containers: list,
      }));
  })();

  // Filter Proxmox guests according to active filter
  const visibleGuests = guests.filter((g) => {
    const nodeId = `guest-${g.vmid}`;
    if (filter === "issues") return g.status !== "running";
    if (filter === "apis") return apiNodeIds.has(nodeId);
    if (filter === "wan") {
      const gName = g.name.toLowerCase();
      return (
        (tailscaleGuest !== null && g.vmid === tailscaleGuest.vmid) ||
        (dockerHostGuest !== null && g.vmid === dockerHostGuest.vmid) ||
        gName.includes("dns") ||
        gName.includes("adguard")
      );
    }
    if (filter === "https") {
      return (
        (routesByGuestId.get(g.vmid)?.length || 0) > 0 ||
        (dockerHostGuest !== null && g.vmid === dockerHostGuest.vmid)
      );
    }
    return true;
  });

  const internetVisible =
    filter === "wan" ||
    (showInternet && filter !== "docker" && filter !== "issues") ||
    (filter === "issues" &&
      tailscaleGuest !== null &&
      tailscaleGuest.status !== "running");

  const showCloudBand =
    Boolean(merchant) &&
    filter !== "docker" &&
    (filter !== "issues" ||
      merchant?.storeProbe?.reachability === "offline" ||
      merchant?.appProbe?.reachability === "offline" ||
      Boolean(merchant?.liveStatsError) ||
      merchant?.deploy?.status === "failure" ||
      merchantChannels.some(
        (ch) => ch.status === "error" || ch.status === "disconnected" || ch.status === "warn"
      ));

  // Detect step-ca container for live ACME TLS edge
  const stepCaContainer = visibleContainers.find(
    (c) =>
      c.name.toLowerCase().includes("step-ca") ||
      c.image.toLowerCase().includes("step-ca")
  );

  // Build live edges between visible node IDs
  const edges: TopoEdge[] = [];
  if (filter !== "docker" && filter !== "apis") {
    edges.push({ id: "lan-ag", from: "lan", to: "adguard", kind: "dns" });
    edges.push({ id: "lan-caddy", from: "lan", to: "caddy", kind: "https" });
    edges.push({ id: "ag-caddy", from: "adguard", to: "caddy", kind: "dns" });
  }

  // Greater Internet / WAN & Tailscale WireGuard VPN edges
  if (internetVisible) {
    if (filter !== "apis") {
      edges.push({ id: "wan-lan", from: "internet-wan", to: "lan", kind: "wan" });
      edges.push({
        id: "wan-upstream",
        from: "adguard",
        to: "internet-upstream",
        kind: "wan",
      });
    }
    const tailscaleVisible =
      tailscaleGuest !== null &&
      visibleGuests.some((g) => g.vmid === tailscaleGuest.vmid);
    if (tailscaleGuest && tailscaleVisible) {
      edges.push({
        id: "vpn-remote-gw",
        from: "internet-remote",
        to: `guest-${tailscaleGuest.vmid}`,
        kind: "vpn",
      });
      edges.push({
        id: "vpn-gw-adguard",
        from: `guest-${tailscaleGuest.vmid}`,
        to: "adguard",
        kind: "vpn",
      });
      if (filter !== "apis") {
        edges.push({
          id: "vpn-gw-caddy",
          from: `guest-${tailscaleGuest.vmid}`,
          to: "caddy",
          kind: "vpn",
        });
      }
    } else {
      edges.push({
        id: "wan-remote-gw",
        from: "internet-remote",
        to: "internet-wan",
        kind: "vpn",
      });
    }

    // Outbound Mullvad WireGuard VPN tunnel (qBittorrent -> Gluetun -> Greater Internet)
    const gluetunVisible =
      gluetunContainer !== null &&
      visibleContainers.some((c) => c.id === gluetunContainer.id);
    if (gluetunContainer && gluetunVisible) {
      edges.push({
        id: "vpn-gluetun-wan",
        from: `container-${gluetunContainer.id}`,
        to: "internet-upstream",
        kind: "vpn",
      });
      const qbitVisible =
        qbitContainer !== null &&
        visibleContainers.some((c) => c.id === qbitContainer.id);
      if (qbitContainer && qbitVisible) {
        edges.push({
          id: "vpn-qbit-gluetun",
          from: `container-${qbitContainer.id}`,
          to: `container-${gluetunContainer.id}`,
          kind: "vpn",
        });
      }
    }
  }

  if (pve && pveHostRoutes.length > 0 && filter !== "docker" && filter !== "apis" && filter !== "wan") {
    edges.push({
      id: "caddy-pve",
      from: "caddy",
      to: "pve-host",
      kind: "lan_proxy",
    });
  }

  for (const g of visibleGuests) {
    const gRoutes = routesByGuestId.get(g.vmid) || [];
    if (gRoutes.length > 0 && filter !== "docker" && filter !== "apis") {
      edges.push({
        id: `caddy-guest-${g.vmid}`,
        from: "caddy",
        to: `guest-${g.vmid}`,
        kind: "lan_proxy",
      });
    }
  }

  const dockerSourceId = dockerHostGuest
    ? `guest-${dockerHostGuest.vmid}`
    : pve
      ? "pve-host"
      : null;

  for (const grp of containerGroups) {
    if (dockerSourceId && filter !== "apis") {
      edges.push({
        id: `host-grp-${grp.key}`,
        from: dockerSourceId,
        to: `group-${grp.key}`,
        kind: "host",
      });
    }
    for (const c of grp.containers) {
      const cRoutes = routesByContainerId.get(c.id) || [];
      if (cRoutes.length > 0 && filter !== "docker" && filter !== "apis") {
        edges.push({
          id: `caddy-c-${c.id}`,
          from: "caddy",
          to: `container-${c.id}`,
          kind: "https",
        });
      }
    }
  }

  if (stepCaContainer && filter !== "docker" && filter !== "apis") {
    edges.push({
      id: "tls-stepca-caddy",
      from: `container-${stepCaContainer.id}`,
      to: "caddy",
      kind: "tls",
    });
  }

  // Always show Cloud sync edges when Cloud band is visible; show Homelab API edges when apisVisible
  for (const link of apiLinks) {
    if (link.kind === "cloud_sync") {
      if (showCloudBand) {
        edges.push({
          id: link.id,
          from: link.from,
          to: link.to,
          kind: "cloud_sync",
        });
      }
    } else if (apisVisible || (filter === "wan" && (link.to === "cloud-merchant" || link.to === "cloud-github"))) {
      edges.push({
        id: link.id,
        from: link.from,
        to: link.to,
        kind: "api",
      });
    }
  }

  // Recompute SVG Bézier paths whenever layout or visible nodes change
  const edgeSignature = edges.map((e) => e.id).join("|");

  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) return;

    let rafId = 0;

    const measure = () => {
      const canvasRect = canvasEl.getBoundingClientRect();
      if (canvasRect.width === 0 || canvasRect.height === 0) return;

      const nextPaths: ComputedPath[] = [];
      for (const edge of edges) {
        const fromEl = nodeElementsRef.current.get(edge.from);
        const toEl = nodeElementsRef.current.get(edge.to);
        if (!fromEl || !toEl) continue;

        const r1 = fromEl.getBoundingClientRect();
        const r2 = toEl.getBoundingClientRect();

        const fromCenterX = r1.left - canvasRect.left + r1.width / 2;
        const toCenterX = r2.left - canvasRect.left + r2.width / 2;
        const fromCenterY = r1.top - canvasRect.top + r1.height / 2;
        const toCenterY = r2.top - canvasRect.top + r2.height / 2;

        let x1: number;
        let y1: number;
        let x2: number;
        let y2: number;
        let d: string;

        const verticallyStacked =
          r2.top > r1.bottom + 18 || r1.top > r2.bottom + 18;
        const touchesTopInternetBand =
          edge.from.startsWith("internet-") !== edge.to.startsWith("internet-");

        if (
          Math.abs(fromCenterX - toCenterX) < 80 ||
          (touchesTopInternetBand && verticallyStacked) ||
          (edge.kind === "api" && verticallyStacked && Math.abs(fromCenterX - toCenterX) < 260)
        ) {
          // Vertical S-curve (same column, top WAN band <-> LAN, or bottom Cloud band)
          const upper = fromCenterY <= toCenterY ? r1 : r2;
          const lower = fromCenterY <= toCenterY ? r2 : r1;
          x1 = upper.left - canvasRect.left + upper.width / 2;
          y1 = upper.bottom - canvasRect.top;
          x2 = lower.left - canvasRect.left + lower.width / 2;
          y2 = lower.top - canvasRect.top;
          const midY = (y1 + y2) / 2;
          d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
        } else if (fromCenterX < toCenterX) {
          // Left-to-right flow
          x1 = r1.right - canvasRect.left;
          y1 = fromCenterY;
          x2 = r2.left - canvasRect.left;
          y2 = toCenterY;
          const dx = Math.max(34, Math.min(130, (x2 - x1) * 0.48));
          d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
        } else {
          // Right-to-left (e.g., step-ca TLS, VPN router -> AdGuard/Caddy, or dash -> Proxmox/AdGuard API)
          x1 = r1.left - canvasRect.left;
          y1 = fromCenterY;
          x2 = r2.right - canvasRect.left;
          y2 = toCenterY;
          const dx = Math.max(40, Math.min(140, (x1 - x2) * 0.45));
          const lift = edge.kind === "api" ? 28 : edge.kind === "vpn" ? 18 : -26;
          d = `M ${x1} ${y1} C ${x1 - dx} ${y1 + lift}, ${x2 + dx} ${y2 + lift}, ${x2} ${y2}`;
        }

        nextPaths.push({
          id: edge.id,
          from: edge.from,
          to: edge.to,
          kind: edge.kind,
          d,
          x1,
          y1,
          x2,
          y2,
        });
      }

      setSvgSize({
        width: Math.ceil(canvasRect.width),
        height: Math.ceil(canvasRect.height),
      });
      setPaths(nextPaths);
    };

    const scheduleMeasure = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(measure);
    };

    scheduleMeasure();
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(canvasEl);
    window.addEventListener("resize", scheduleMeasure);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edgeSignature, filter, groupMode, showCves, showApis, showInternet, showCloudBand]);

  // Search spotlight matching across all node IDs
  const trimmedSearch = searchQuery.trim().toLowerCase();
  const searchMatchedIds = new Set<string>();
  if (trimmedSearch) {
    if ("public internet wan isp firewall nat zero open ports external".includes(trimmedSearch)) {
      searchMatchedIds.add("internet-wan");
    }
    if ("remote devices phone laptop cellular tailscale wireguard vpn tunnel external".includes(trimmedSearch)) {
      searchMatchedIds.add("internet-remote");
    }
    if ("upstream dns forwarder registries docker hub github cloudflare quad9 internet".includes(trimmedSearch)) {
      searchMatchedIds.add("internet-upstream");
    }
    if ("home lan 192.168.86.0/24".includes(trimmedSearch)) searchMatchedIds.add("lan");
    if (`adguard home dns ${adguardHostIp}`.toLowerCase().includes(trimmedSearch)) searchMatchedIds.add("adguard");
    if (
      "caddy proxy reverse https step-ca".includes(trimmedSearch) ||
      effectiveRoutes.some((r) => r.host.toLowerCase().includes(trimmedSearch))
    ) {
      searchMatchedIds.add("caddy");
    }
    if (`proxmox pve ${pve?.node || ""} ${pveHostIp}`.toLowerCase().includes(trimmedSearch)) {
      searchMatchedIds.add("pve-host");
    }
    for (const g of visibleGuests) {
      const gRoutes = routesByGuestId.get(g.vmid) || [];
      const hay = `${g.name} ${g.type} ${g.vmid} ${g.resolvedIp || ""} ${gRoutes.map((r) => r.host).join(" ")}`.toLowerCase();
      if (hay.includes(trimmedSearch)) searchMatchedIds.add(`guest-${g.vmid}`);
    }
    for (const c of visibleContainers) {
      const cRoutes = routesByContainerId.get(c.id) || [];
      const hay = `${c.name} ${c.image} ${c.composeProject || ""} ${(c.networks || []).join(" ")} ${cRoutes.map((r) => r.host).join(" ")}`.toLowerCase();
      if (hay.includes(trimmedSearch)) searchMatchedIds.add(`container-${c.id}`);
    }
    if (merchant) {
      const mHay = `${merchant.name} firebase ${merchant.firebaseProjectId || ""} ${merchant.storeProbe?.url || ""}`.toLowerCase();
      if (mHay.includes(trimmedSearch)) searchMatchedIds.add("cloud-merchant");
      for (const ch of merchantChannels) {
        if (`${ch.name} ${ch.key} ${ch.detail || ""}`.toLowerCase().includes(trimmedSearch)) {
          searchMatchedIds.add(ch.id);
        }
      }
      if (merchant.deploy && `github ${merchant.deploy.repo}`.toLowerCase().includes(trimmedSearch)) {
        searchMatchedIds.add("cloud-github");
      }
    }
  }

  // Active highlight tracking (hover / selection / search spotlight)
  const activeId = hoveredId || selectedId;
  const connectedNodeIds = new Set<string>();
  const activeEdgeIds = new Set<string>();

  if (activeId) {
    connectedNodeIds.add(activeId);
    for (const e of edges) {
      if (e.from === activeId || e.to === activeId) {
        activeEdgeIds.add(e.id);
        connectedNodeIds.add(e.from);
        connectedNodeIds.add(e.to);
      }
    }
  } else if (trimmedSearch) {
    for (const id of searchMatchedIds) {
      connectedNodeIds.add(id);
    }
    for (const e of edges) {
      if (searchMatchedIds.has(e.from) || searchMatchedIds.has(e.to)) {
        activeEdgeIds.add(e.id);
        connectedNodeIds.add(e.from);
        connectedNodeIds.add(e.to);
      }
    }
  }

  const hasSpotlight = Boolean(activeId) || Boolean(trimmedSearch);

  function nodeToneClass(id: string): string {
    if (!hasSpotlight) return "";
    if (id === selectedId) return "selected";
    if (trimmedSearch && searchMatchedIds.has(id)) return "selected";
    if (connectedNodeIds.has(id)) return "connected";
    return "dimmed";
  }

  function handleSelect(id: string) {
    setSelectedId((prev) => (prev === id ? null : id));
  }

  // Helper to render live Inbound / Outbound API flows for any inspected node
  function renderApiConnectionsFor(nodeId: string) {
    const related = apiLinks.filter((l) => l.from === nodeId || l.to === nodeId);
    if (related.length === 0) return null;
    return (
      <>
        <div className="ops-subhead">
          <span>API &amp; Sync Connections ({related.length})</span>
        </div>
        <div className="topo-inspector-list">
          {related.map((link) => {
            const isOutbound = link.from === nodeId;
            const peerId = isOutbound ? link.to : link.from;
            const peerLabel = isOutbound ? link.toLabel : link.fromLabel;
            const dot =
              link.status === "ok"
                ? "ok"
                : link.status === "error"
                  ? "danger"
                  : link.status === "warn"
                    ? "warn"
                    : "muted";
            return (
              <button
                key={link.id}
                type="button"
                className="ops-row ops-row-btn"
                onClick={() => setSelectedId(peerId)}
                title={`Inspect ${peerLabel}`}
              >
                <div className="mini-row-left">
                  <span className={`status-dot ${dot}`} />
                  <div style={{ minWidth: 0 }}>
                    <div className="mini-row-title">
                      {isOutbound ? "→" : "←"} {peerLabel}
                    </div>
                    <div className="mini-row-sub mono">
                      {link.endpoint}
                      {link.latencyMs !== null ? ` · ${link.latencyMs}ms` : ""}
                    </div>
                  </div>
                </div>
                <span className="type-tag">{link.auth}</span>
              </button>
            );
          })}
        </div>
      </>
    );
  }

  // Stats for summary header & inspector
  const uniqueNetworks = new Set<string>();
  for (const c of allContainers) {
    for (const n of c.networks || []) uniqueNetworks.add(n);
  }
  const stepCaRoutesCount = effectiveRoutes.filter(
    (r) => r.tlsMode === "step-ca"
  ).length;

  // Resolve selected node details for inspector panel
  const selectedGuest =
    selectedId && selectedId.startsWith("guest-")
      ? guests.find((g) => `guest-${g.vmid}` === selectedId) || null
      : null;
  const selectedContainer =
    selectedId && selectedId.startsWith("container-")
      ? allContainers.find((c) => `container-${c.id}` === selectedId) || null
      : null;
  const selectedChannel =
    selectedId && selectedId.startsWith("cloud-channel-")
      ? merchantChannels.find((ch) => ch.id === selectedId) || null
      : null;

  return (
    <div className="topo-wrap">
      {/* ===== Topology Toolbar ===== */}
      <div className="topo-toolbar">
        <div className="topo-toolbar-left">
          <div className="filter-chips" role="tablist" aria-label="Topology filter">
            {(
              [
                { id: "all", label: "Full Map" },
                { id: "wan", label: "WAN / VPN" },
                { id: "https", label: "HTTPS Routes" },
                { id: "apis", label: "API Flows" },
                { id: "docker", label: "Docker Only" },
                { id: "issues", label: "Issues" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`filter-chip ${filter === tab.id ? "active" : ""}`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="filter-chips" role="group" aria-label="Docker grouping">
            <button
              type="button"
              className={`filter-chip ${groupMode === "network" ? "active" : ""}`}
              onClick={() => setGroupMode("network")}
            >
              By Network
            </button>
            <button
              type="button"
              className={`filter-chip ${groupMode === "stack" ? "active" : ""}`}
              onClick={() => setGroupMode("stack")}
            >
              By Stack
            </button>
          </div>

          {filter !== "wan" && filter !== "docker" && (
            <button
              type="button"
              className={`btn btn-sm ${showInternet ? "btn-active-pill" : ""}`}
              onClick={() => setShowInternet((v) => !v)}
              title="Show or hide the Greater Internet & Tailscale VPN perimeter band"
            >
              <Globe size={13} />
              Internet
            </button>
          )}

          {filter !== "apis" && (
            <button
              type="button"
              className={`btn btn-sm ${showApis ? "btn-active-pill" : ""}`}
              onClick={() => setShowApis((v) => !v)}
              title="Overlay live API integration lines on top of the infrastructure map"
            >
              <Webhook size={13} />
              APIs ({apiLinks.length})
            </button>
          )}

          {trivy && (
            <button
              type="button"
              className={`btn btn-sm ${showCves ? "btn-active-pill" : ""}`}
              onClick={() => setShowCves((v) => !v)}
              title="Toggle Trivy Critical/High CVE badges on container nodes"
            >
              <ShieldAlert size={13} />
              CVEs
            </button>
          )}

          <div className="topo-search-box">
            <Search size={13} style={{ color: "var(--ink-muted)", flexShrink: 0 }} />
            <input
              type="text"
              className="topo-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Spotlight node..."
              aria-label="Spotlight node in topology"
            />
            {searchQuery && (
              <button
                type="button"
                className="topo-search-clear"
                onClick={() => setSearchQuery("")}
                aria-label="Clear topology search"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        <div className="topo-sources mono">
          <span className="topo-source-pill">
            <span className={`status-dot ${pve ? "ok" : "muted"}`} />
            PVE {pve ? `${pve.runningGuests}/${pve.totalGuests}` : "off"}
          </span>
          <span className="topo-source-pill">
            <span className={`status-dot ${docker ? "ok" : "muted"}`} />
            Docker {docker ? `${docker.running}/${docker.total}` : "off"}
          </span>
          <span
            className="topo-source-pill"
            title={
              caddyLive
                ? `Live parsed from ${caddyLive.path || "Caddyfile"}`
                : "Inferred from Settings/Services — restart homelab-updater for live Caddyfile parsing"
            }
          >
            <span className={`status-dot ${caddyLive ? "ok" : "warn"}`} />
            Caddy {effectiveRoutes.length} {caddyLive ? "live" : "inferred"}
          </span>
        </div>
      </div>

      {/* ===== Main Split: Topology Map Canvas + Inspector Panel ===== */}
      <div className="topo-workspace">
        <div
          ref={canvasRef}
          className={`topo-canvas ${filter === "docker" ? "docker-only" : ""}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedId(null);
          }}
        >
          {/* SVG Connection Layer */}
          <svg
            className="topo-svg"
            width={svgSize.width}
            height={svgSize.height}
            aria-hidden="true"
          >
            {paths.map((p) => {
              const isActive = activeEdgeIds.has(p.id);
              const isDimmed = hasSpotlight && !isActive;
              return (
                <g key={p.id}>
                  <path
                    d={p.d}
                    className={`topo-edge kind-${p.kind} ${isActive ? "active" : ""} ${isDimmed ? "dimmed" : ""}`}
                  />
                  {isActive && (
                    <>
                      <circle
                        cx={p.x1}
                        cy={p.y1}
                        r={3.5}
                        className={`topo-port kind-${p.kind}`}
                      />
                      <circle
                        cx={p.x2}
                        cy={p.y2}
                        r={3.5}
                        className={`topo-port kind-${p.kind}`}
                      />
                    </>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Top Full-Width Band: Greater Internet & WAN Perimeter */}
          {internetVisible && (
            <div className="topo-wan-band">
              <div className="topo-col-head">
                <span>Greater Internet · External WAN</span>
                <span className="mono">
                  {tailscaleGuest
                    ? `Zero Open Ports · Tailscale LXC ${tailscaleGuest.vmid}`
                    : "Zero Open Ports · NAT Firewall"}
                </span>
              </div>

              <div className="topo-wan-grid">
                <button
                  ref={registerNode("internet-wan")}
                  type="button"
                  className={`topo-node topo-node-wan ${nodeToneClass("internet-wan")}`}
                  onClick={() => handleSelect("internet-wan")}
                  onMouseEnter={() => setHoveredId("internet-wan")}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="topo-node-top">
                    <div className="topo-node-icon wan-icon">
                      <Globe size={15} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="topo-node-title">Public Internet (WAN)</div>
                      <div className="topo-node-sub mono">ISP · NAT Firewall Boundary</div>
                    </div>
                    <span className="pill pill-ok mono">0 ports</span>
                  </div>
                  <div className="topo-node-meta mono">
                    <span>Outbound NAT only</span>
                    <span>LAN isolated</span>
                  </div>
                </button>

                <button
                  ref={registerNode("internet-remote")}
                  type="button"
                  className={`topo-node topo-node-vpn ${nodeToneClass("internet-remote")}`}
                  onClick={() => handleSelect("internet-remote")}
                  onMouseEnter={() => setHoveredId("internet-remote")}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="topo-node-top">
                    <div className="topo-node-icon vpn-icon">
                      <Smartphone size={15} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="topo-node-title">Remote Devices</div>
                      <div className="topo-node-sub mono">
                        Cellular / Away Wi-Fi · WireGuard
                      </div>
                    </div>
                    <span
                      className={`status-dot ${
                        tailscaleGuest
                          ? tailscaleGuest.status === "running"
                            ? "ok"
                            : "warn"
                          : "muted"
                      }`}
                    />
                  </div>
                  <div className="topo-node-meta mono">
                    <span>Tailscale E2E Mesh</span>
                    <span>
                      {tailscaleGuest
                        ? `→ LXC ${tailscaleGuest.vmid} (${tailscaleGuest.resolvedIp || tailscaleGuest.name})`
                        : "Add LXC 105"}
                    </span>
                  </div>
                </button>

                <button
                  ref={registerNode("internet-upstream")}
                  type="button"
                  className={`topo-node topo-node-wan ${nodeToneClass("internet-upstream")}`}
                  onClick={() => handleSelect("internet-upstream")}
                  onMouseEnter={() => setHoveredId("internet-upstream")}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="topo-node-top">
                    <div className="topo-node-icon wan-icon">
                      <Cloud size={15} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="topo-node-title">Upstream DNS &amp; Registries</div>
                      <div className="topo-node-sub mono">
                        AdGuard Upstreams · Docker · GitHub
                      </div>
                    </div>
                    <span className={`status-dot ${ag || docker ? "ok" : "muted"}`} />
                  </div>
                  <div className="topo-node-meta mono">
                    <span>
                      {ag
                        ? `${ag.dnsQueries.toLocaleString("en-US")} q/24h`
                        : "DNS Forwarders"}
                    </span>
                    <span>{merchant ? "Firebase + CI" : "Image Pulls"}</span>
                  </div>
                </button>
              </div>

              <div className="topo-perimeter-divider" aria-hidden="true">
                <span className="topo-perimeter-pill mono">
                  <ShieldCheck size={12} />
                  Private Homelab Perimeter · Zero Inbound Ports Exposed
                </span>
              </div>
            </div>
          )}

          {/* Column 1: Network Edge (LAN -> AdGuard -> Caddy) */}
          {filter !== "docker" && (
            <div className="topo-col">
              <div className="topo-col-head">
                <span>Network Edge</span>
                <span className="mono">.home.arpa</span>
              </div>

              {filter !== "apis" && (
                <button
                  ref={registerNode("lan")}
                  type="button"
                  className={`topo-node ${nodeToneClass("lan")}`}
                  onClick={() => handleSelect("lan")}
                  onMouseEnter={() => setHoveredId("lan")}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="topo-node-top">
                    <div className="topo-node-icon">
                      <Router size={15} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="topo-node-title">Home LAN</div>
                      <div className="topo-node-sub mono">192.168.86.0/24</div>
                    </div>
                    <span className="status-dot ok" />
                  </div>
                  <div className="topo-node-meta mono">
                    <span>*.home.arpa</span>
                    <span>{data.services.length} services</span>
                  </div>
                </button>
              )}

              <button
                ref={registerNode("adguard")}
                type="button"
                className={`topo-node ${nodeToneClass("adguard")}`}
                onClick={() => handleSelect("adguard")}
                onMouseEnter={() => setHoveredId("adguard")}
                onMouseLeave={() => setHoveredId(null)}
              >
                <div className="topo-node-top">
                  <div className="topo-node-icon">
                    <Shield size={15} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="topo-node-title">AdGuard Home</div>
                    <div className="topo-node-sub mono">
                      {adguardHostIp || "dns.home.arpa"}
                    </div>
                  </div>
                  <span
                    className={`status-dot ${
                      ag ? (ag.protectionEnabled ? "ok" : "warn") : "muted"
                    }`}
                  />
                </div>
                <div className="topo-node-meta mono">
                  {ag ? (
                    <>
                      <span>{ag.dnsQueries.toLocaleString("en-US")} q/24h</span>
                      <span>{ag.blockedPct}% blocked</span>
                    </>
                  ) : (
                    <span>Split DNS · *.home.arpa</span>
                  )}
                </div>
              </button>

              {filter !== "apis" && (
                <button
                  ref={registerNode("caddy")}
                  type="button"
                  className={`topo-node topo-node-accent ${nodeToneClass("caddy")}`}
                  onClick={() => handleSelect("caddy")}
                  onMouseEnter={() => setHoveredId("caddy")}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="topo-node-top">
                    <div className="topo-node-icon accent">
                      <Lock size={15} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="topo-node-title">Caddy Proxy</div>
                      <div className="topo-node-sub mono">
                        {stepCaRoutesCount > 0
                          ? "HTTPS · step-ca ACME"
                          : "Reverse Proxy · 80/443"}
                      </div>
                    </div>
                    <span className="pill pill-ok mono">
                      {effectiveRoutes.length} routes
                    </span>
                  </div>
                  <div className="topo-node-meta mono">
                    <span>
                      {effectiveRoutes.filter((r) => r.targetKind === "docker").length}{" "}
                      Docker
                    </span>
                    <span>
                      {effectiveRoutes.filter((r) => r.targetKind === "lan").length}{" "}
                      LAN bridges
                    </span>
                  </div>
                </button>
              )}
            </div>
          )}

          {/* Column 2: Proxmox VE Host & Live Guests */}
          {filter !== "docker" && (
            <div className="topo-col">
              <div className="topo-col-head">
                <span>Proxmox Compute</span>
                <span className="mono">{pveHostIp || "pve"}</span>
              </div>

              <div className="topo-host-frame">
                <button
                  ref={registerNode("pve-host")}
                  type="button"
                  className={`topo-host-header ${nodeToneClass("pve-host")}`}
                  onClick={() => handleSelect("pve-host")}
                  onMouseEnter={() => setHoveredId("pve-host")}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="topo-node-top">
                    <div className="topo-node-icon">
                      <Server size={15} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="topo-node-title">
                        Proxmox VE · {pve?.node || data.settings.proxmoxNode || "pve"}
                      </div>
                      <div className="topo-node-sub mono">
                        {pve
                          ? `${pveHostIp || "host"} · up ${formatUptime(pve.uptimeSec)}`
                          : "Connect Proxmox in Settings"}
                      </div>
                    </div>
                    <span className={`status-dot ${pve ? "ok" : "muted"}`} />
                  </div>

                  {pve && (
                    <div className="topo-mini-meters mono">
                      <span>CPU {pve.cpuPct}%</span>
                      <span>RAM {pve.memPct}%</span>
                      <span>SSD {pve.diskPct}%</span>
                    </div>
                  )}

                  {pveHostRoutes.length > 0 && (
                    <div className="topo-route-chips">
                      {pveHostRoutes.map((r) => (
                        <span key={r.host} className="topo-route-chip mono">
                          {r.host}
                        </span>
                      ))}
                    </div>
                  )}
                </button>

                {pve ? (
                  visibleGuests.length === 0 ? (
                    <div className="topo-empty-note">
                      No VMs or LXCs match this filter.
                    </div>
                  ) : (
                    <div className="topo-guest-stack">
                      {visibleGuests.map((g) => {
                        const nodeId = `guest-${g.vmid}`;
                        const gRoutes = routesByGuestId.get(g.vmid) || [];
                        const isDockerHost =
                          dockerHostGuest !== null && g.vmid === dockerHostGuest.vmid;
                        const isVpnGateway =
                          tailscaleGuest !== null && g.vmid === tailscaleGuest.vmid;
                        return (
                          <button
                            key={nodeId}
                            ref={registerNode(nodeId)}
                            type="button"
                            className={`topo-node ${isDockerHost ? "topo-node-docker-host" : ""} ${isVpnGateway ? "topo-node-vpn-host" : ""} ${nodeToneClass(nodeId)}`}
                            onClick={() => handleSelect(nodeId)}
                            onMouseEnter={() => setHoveredId(nodeId)}
                            onMouseLeave={() => setHoveredId(null)}
                          >
                            <div className="topo-node-top">
                              <span
                                className={`status-dot ${g.status === "running" ? "ok" : "warn"}`}
                              />
                              <span className="type-tag">
                                {g.type === "lxc" ? "LXC" : "VM"} {g.vmid}
                              </span>
                              <span className="topo-node-title" style={{ flex: 1 }}>
                                {g.name}
                              </span>
                              {isDockerHost && (
                                <span className="pill pill-info mono">Docker</span>
                              )}
                              {isVpnGateway && (
                                <span className="pill pill-ok mono">VPN</span>
                              )}
                            </div>

                            <div className="topo-node-meta mono">
                              <span>{g.resolvedIp || g.status}</span>
                              {g.status === "running" && (
                                <span>
                                  {g.cpuPct}% · {formatBytes(g.memUsedBytes)}
                                </span>
                              )}
                            </div>

                            {gRoutes.length > 0 && (
                              <div className="topo-route-chips">
                                {gRoutes.map((r) => (
                                  <span key={r.host} className="topo-route-chip mono">
                                    {r.host}
                                  </span>
                                ))}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <div className="topo-empty-note">
                    <span>Proxmox VE not connected.</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onOpenSettings("infra")}
                    >
                      Configure
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Column 3: Docker Stacks & Containers */}
          <div className="topo-col topo-col-docker">
            <div className="topo-col-head">
              <span>
                Docker Engine {dockerHostGuest ? `(${dockerHostGuest.name})` : ""}
              </span>
              <span className="mono">
                {visibleContainers.length} containers · {uniqueNetworks.size} nets
              </span>
            </div>

            {docker ? (
              containerGroups.length === 0 ? (
                <div className="topo-empty-note">
                  No containers match the current filter.
                </div>
              ) : (
                <div className="topo-docker-groups">
                  {containerGroups.map((grp) => (
                    <div
                      key={grp.key}
                      ref={registerNode(`group-${grp.key}`)}
                      className={`topo-group-box ${grp.isProxyNet ? "proxy-net" : ""}`}
                    >
                      <div className="topo-group-head">
                        <span className="topo-group-title mono">
                          {groupMode === "network" ? (
                            <Network size={12} />
                          ) : (
                            <Layers size={12} />
                          )}
                          {grp.label}
                        </span>
                        <span className="type-tag">{grp.badge}</span>
                      </div>

                      <div className="topo-container-grid">
                        {grp.containers.map((c) => {
                          const nodeId = `container-${c.id}`;
                          const cRoutes = routesByContainerId.get(c.id) || [];
                          const cve = trivyByContainerId.get(c.id);
                          const isCollector = dashContainer?.id === c.id;
                          const isGluetun = gluetunContainer?.id === c.id;
                          const dot =
                            c.health === "unhealthy"
                              ? "danger"
                              : c.state === "running"
                                ? "ok"
                                : "warn";
                          return (
                            <button
                              key={nodeId}
                              ref={registerNode(nodeId)}
                              type="button"
                              className={`topo-node topo-container-card ${isCollector && apisVisible ? "topo-node-accent" : ""} ${isGluetun ? "topo-node-vpn-host" : ""} ${nodeToneClass(nodeId)}`}
                              onClick={() => handleSelect(nodeId)}
                              onMouseEnter={() => setHoveredId(nodeId)}
                              onMouseLeave={() => setHoveredId(null)}
                            >
                              <div className="topo-node-top">
                                <span className={`status-dot ${dot}`} />
                                <span className="topo-node-title" style={{ flex: 1 }}>
                                  {c.name}
                                </span>
                                {isGluetun && vpnSummary?.vpn.configured && (
                                  <span
                                    className={`pill ${vpnSummary.vpn.connected ? "pill-ok" : "pill-danger"} mono`}
                                  >
                                    {vpnSummary.vpn.connected
                                      ? vpnSummary.vpn.city || "Mullvad"
                                      : "VPN Down"}
                                  </span>
                                )}
                                {showCves &&
                                  cve &&
                                  (cve.critical > 0 ? (
                                    <span className="pill pill-danger mono">
                                      {cve.critical}C
                                    </span>
                                  ) : cve.high > 0 ? (
                                    <span className="pill pill-warn mono">
                                      {cve.high}H
                                    </span>
                                  ) : (
                                    <span className="pill pill-ok">Clean</span>
                                  ))}
                              </div>

                              <div className="topo-node-sub mono">{c.image}</div>

                              {cRoutes.length > 0 && (
                                <div className="topo-route-chips">
                                  {cRoutes.map((r) => (
                                    <span key={r.host} className="topo-route-chip mono">
                                      {r.host}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="topo-empty-note">
                <span>Docker Socket Proxy not connected.</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenSettings("infra")}
                >
                  Configure
                </button>
              </div>
            )}
          </div>

          {/* Bottom Full-Width Band: External Cloud & Production (Untitled Merchant on Firebase) */}
          {showCloudBand && merchant && (
            <div className="topo-cloud-band">
              <div className="topo-col-head">
                <span>External Cloud · Production</span>
                <span className="mono">
                  Firebase{merchant.firebaseProjectId ? ` · ${merchant.firebaseProjectId}` : ""}
                </span>
              </div>

              <div className="topo-cloud-row">
                <button
                  ref={registerNode("cloud-merchant")}
                  type="button"
                  className={`topo-node topo-cloud-primary ${nodeToneClass("cloud-merchant")}`}
                  onClick={() => handleSelect("cloud-merchant")}
                  onMouseEnter={() => setHoveredId("cloud-merchant")}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="topo-node-top">
                    <div className="topo-node-icon merchant-icon">
                      <Store size={15} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="topo-node-title">{merchant.name}</div>
                      <div className="topo-node-sub mono">
                        {merchant.storeProbe?.url
                          ? extractHostFromUrl(merchant.storeProbe.url)
                          : merchant.firebaseProjectId || "Firebase Webstore"}
                      </div>
                    </div>
                    <span
                      className={`status-dot ${
                        merchant.liveStatsError ||
                        merchant.storeProbe?.reachability === "offline"
                          ? "danger"
                          : merchant.liveStats ||
                              merchant.storeProbe?.reachability === "online"
                            ? "ok"
                            : "muted"
                      }`}
                    />
                  </div>
                  <div className="topo-node-meta mono">
                    <span>
                      {merchant.liveStats
                        ? `${merchant.liveStats.inventory?.activeCount ?? merchant.liveStats.inventory?.totalItems ?? "—"} active`
                        : merchant.storeProbe?.reachability === "online"
                          ? `HTTP ${merchant.storeProbe.statusCode ?? 200} · ${merchant.storeProbe.latencyMs ?? 0}ms`
                          : "Configure URL in Settings"}
                    </span>
                    <span>
                      {data.settings.merchantSummaryUrl
                        ? "/api/summary"
                        : "Firebase"}
                    </span>
                  </div>
                </button>

                <div className="topo-cloud-channels">
                  {merchantChannels.map((ch) => {
                    const dot =
                      ch.status === "ok"
                        ? "ok"
                        : ch.status === "error" || ch.status === "disconnected"
                          ? "danger"
                          : ch.status === "warn" || ch.status === "syncing"
                            ? "warn"
                            : "muted";
                    return (
                      <button
                        key={ch.id}
                        ref={registerNode(ch.id)}
                        type="button"
                        className={`topo-node topo-cloud-channel ${nodeToneClass(ch.id)}`}
                        onClick={() => handleSelect(ch.id)}
                        onMouseEnter={() => setHoveredId(ch.id)}
                        onMouseLeave={() => setHoveredId(null)}
                      >
                        <div className="topo-node-top">
                          <span className={`status-dot ${dot}`} />
                          <span className="topo-node-title" style={{ flex: 1 }}>
                            {ch.name}
                          </span>
                          <ShoppingBag size={12} style={{ color: "var(--ink-muted)" }} />
                        </div>
                        <div className="topo-node-meta mono">
                          <span>
                            {ch.listedCount !== null
                              ? `${ch.listedCount} listed`
                              : ch.status === "configured"
                                ? "Sync target"
                                : ch.status}
                          </span>
                          {ch.errorCount && ch.errorCount > 0 ? (
                            <span style={{ color: "var(--status-danger)" }}>
                              {ch.errorCount} err
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}

                  {merchant.deploy && (
                    <button
                      ref={registerNode("cloud-github")}
                      type="button"
                      className={`topo-node topo-cloud-channel ${nodeToneClass("cloud-github")}`}
                      onClick={() => handleSelect("cloud-github")}
                      onMouseEnter={() => setHoveredId("cloud-github")}
                      onMouseLeave={() => setHoveredId(null)}
                    >
                      <div className="topo-node-top">
                        <span
                          className={`status-dot ${
                            merchant.deploy.status === "success"
                              ? "ok"
                              : merchant.deploy.status === "failure"
                                ? "danger"
                                : merchant.deploy.status === "running"
                                  ? "warn"
                                  : "muted"
                          }`}
                        />
                        <span className="topo-node-title" style={{ flex: 1 }}>
                          GitHub CI
                        </span>
                        <GitBranch size={12} style={{ color: "var(--ink-muted)" }} />
                      </div>
                      <div className="topo-node-meta mono">
                        <span>{merchant.deploy.commitSha || merchant.deploy.status}</span>
                        <span>Actions</span>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ===== Contextual Inspector Side Panel ===== */}
        <aside className="topo-inspector card" aria-label="Node Inspector">
          {selectedId === null ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <Radio size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">Live Topology</h3>
                    <div className="card-sub">Click any node to inspect</div>
                  </div>
                </div>
              </div>

              <div className="stat-strip">
                <div className="stat-tile">
                  <div className="stat-tile-label">Guests</div>
                  <div className="stat-tile-value">
                    {pve ? `${pve.runningGuests}/${pve.totalGuests}` : "—"}
                  </div>
                </div>
                <div className="stat-tile">
                  <div className="stat-tile-label">Containers</div>
                  <div className="stat-tile-value">
                    {docker ? `${docker.running}/${docker.total}` : "—"}
                  </div>
                </div>
              </div>

              <div className="stat-strip">
                <div className="stat-tile">
                  <div className="stat-tile-label">Caddy Routes</div>
                  <div className="stat-tile-value">{effectiveRoutes.length}</div>
                </div>
                <div className="stat-tile">
                  <div className="stat-tile-label">API Flows</div>
                  <div className="stat-tile-value">{apiLinks.length}</div>
                </div>
              </div>

              <div className="topo-legend">
                <div className="ops-subhead">
                  <span>Traffic &amp; API Legend</span>
                </div>
                <div className="topo-legend-row">
                  <span className="topo-legend-line kind-vpn" />
                  <span>WireGuard / Tailscale VPN tunnel (E2E)</span>
                </div>
                <div className="topo-legend-row">
                  <span className="topo-legend-line kind-wan" />
                  <span>Greater Internet / WAN NAT egress</span>
                </div>
                <div className="topo-legend-row">
                  <span className="topo-legend-line kind-https" />
                  <span>Caddy HTTPS → Docker container</span>
                </div>
                <div className="topo-legend-row">
                  <span className="topo-legend-line kind-lan_proxy" />
                  <span>Caddy HTTPS → LAN VM / LXC</span>
                </div>
                <div className="topo-legend-row">
                  <span className="topo-legend-line kind-api" />
                  <span>Live API Collector / REST Flow</span>
                </div>
                <div className="topo-legend-row">
                  <span className="topo-legend-line kind-cloud_sync" />
                  <span>Firebase ↔ Channel Sync (Square/eBay/Poshmark)</span>
                </div>
                <div className="topo-legend-row">
                  <span className="topo-legend-line kind-dns" />
                  <span>LAN &amp; AdGuard *.home.arpa DNS</span>
                </div>
                <div className="topo-legend-row">
                  <span className="topo-legend-line kind-host" />
                  <span>Docker Host VM → Container network</span>
                </div>
                {stepCaContainer && (
                  <div className="topo-legend-row">
                    <span className="topo-legend-line kind-tls" />
                    <span>step-ca ACME TLS certificate issuer</span>
                  </div>
                )}
              </div>

              {apiLinks.length > 0 && (
                <>
                  <div className="ops-subhead">
                    <span>Active API Flows</span>
                    <button
                      type="button"
                      className="merchant-inline-cta"
                      style={{ padding: 0, fontSize: 11 }}
                      onClick={() => setFilter(filter === "apis" ? "all" : "apis")}
                    >
                      {filter === "apis" ? "Show Full Map" : "Focus APIs →"}
                    </button>
                  </div>
                  <div className="topo-inspector-list">
                    {apiLinks.slice(0, 7).map((link) => (
                      <button
                        key={link.id}
                        type="button"
                        className="ops-row ops-row-btn"
                        onClick={() => setSelectedId(link.to)}
                      >
                        <div className="mini-row-left">
                          <span
                            className={`status-dot ${
                              link.status === "ok"
                                ? "ok"
                                : link.status === "error"
                                  ? "danger"
                                  : link.status === "warn"
                                    ? "warn"
                                    : "muted"
                            }`}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div className="mini-row-title">
                              {link.fromLabel} <ArrowRight size={10} style={{ verticalAlign: "middle" }} /> {link.toLabel}
                            </div>
                            <div className="mini-row-sub mono">{link.endpoint}</div>
                          </div>
                        </div>
                        <span className="type-tag">
                          {link.latencyMs !== null ? `${link.latencyMs}ms` : link.auth}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div className="card-footer-note">
                <span>Auto-updates on every dashboard refresh</span>
              </div>
            </>
          ) : selectedId === "internet-wan" ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <Globe size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">Public Internet (WAN)</h3>
                    <div className="card-sub mono">ISP · NAT Firewall Perimeter</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="stat-strip">
                <div className="stat-tile">
                  <div className="stat-tile-label">Inbound Ports</div>
                  <div className="stat-tile-value">0 open</div>
                </div>
                <div className="stat-tile">
                  <div className="stat-tile-label">Remote Entry</div>
                  <div className="stat-tile-value">
                    {tailscaleGuest ? "Tailscale" : "LAN Only"}
                  </div>
                </div>
              </div>

              <p className="modal-desc">
                Your home router NAT blocks all unsolicited inbound connections.
                All <code>*.home.arpa</code> services stay invisible to public internet
                scanners; only outbound traffic and encrypted WireGuard tunnels cross
                the perimeter.
              </p>

              <div className="ops-subhead">
                <span>Perimeter Connections</span>
              </div>
              <div className="topo-inspector-list">
                <button
                  type="button"
                  className="ops-row ops-row-btn"
                  onClick={() => setSelectedId("lan")}
                >
                  <div className="mini-row-left">
                    <span className="status-dot ok" />
                    <div style={{ minWidth: 0 }}>
                      <div className="mini-row-title">Home LAN (192.168.86.0/24)</div>
                      <div className="mini-row-sub mono">Outbound NAT egress</div>
                    </div>
                  </div>
                  <span className="type-tag">NAT</span>
                </button>
                <button
                  type="button"
                  className="ops-row ops-row-btn"
                  onClick={() =>
                    setSelectedId(
                      tailscaleGuest ? `guest-${tailscaleGuest.vmid}` : "internet-remote"
                    )
                  }
                >
                  <div className="mini-row-left">
                    <span
                      className={`status-dot ${
                        tailscaleGuest?.status === "running" ? "ok" : "muted"
                      }`}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div className="mini-row-title">
                        {tailscaleGuest
                          ? `${tailscaleGuest.name} (LXC ${tailscaleGuest.vmid})`
                          : "Tailscale Subnet Router"}
                      </div>
                      <div className="mini-row-sub mono">
                        {tailscaleGuest
                          ? `${tailscaleGuest.resolvedIp || "192.168.86.55"} · WireGuard`
                          : "Not detected on Proxmox yet"}
                      </div>
                    </div>
                  </div>
                  <span className="type-tag">VPN</span>
                </button>
                {merchant && (
                  <button
                    type="button"
                    className="ops-row ops-row-btn"
                    onClick={() => setSelectedId("cloud-merchant")}
                  >
                    <div className="mini-row-left">
                      <span
                        className={`status-dot ${
                          merchant.storeProbe?.reachability === "online" ? "ok" : "warn"
                        }`}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div className="mini-row-title">{merchant.name}</div>
                        <div className="mini-row-sub mono">
                          Public Firebase Production
                        </div>
                      </div>
                    </div>
                    <span className="type-tag">Cloud</span>
                  </button>
                )}
              </div>
            </>
          ) : selectedId === "internet-remote" ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge ok">
                    <Smartphone size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">Remote Devices</h3>
                    <div className="card-sub mono">Tailscale WireGuard Mesh</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="topo-kv-list mono">
                <div className="topo-kv">
                  <span>Encryption</span>
                  <strong>WireGuard E2E</strong>
                </div>
                <div className="topo-kv">
                  <span>Subnet Router</span>
                  <strong>
                    {tailscaleGuest
                      ? `LXC ${tailscaleGuest.vmid} (${tailscaleGuest.status})`
                      : "Pending setup"}
                  </strong>
                </div>
                <div className="topo-kv">
                  <span>Gateway IP</span>
                  <strong>{tailscaleGuest?.resolvedIp || "192.168.86.55"}</strong>
                </div>
                <div className="topo-kv">
                  <span>Split DNS</span>
                  <strong>home.arpa → {adguardHostIp || "192.168.86.51"}</strong>
                </div>
              </div>

              <p className="modal-desc">
                Remote phones and laptops connect over an outbound-punched WireGuard
                tunnel directly into your subnet router, resolving{" "}
                <code>*.home.arpa</code> through AdGuard and hitting Caddy over
                internal HTTPS with zero router ports opened.
              </p>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {tailscaleGuest && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSelectedId(`guest-${tailscaleGuest.vmid}`)}
                  >
                    <KeyRound size={13} />
                    Inspect LXC {tailscaleGuest.vmid}
                  </button>
                )}
                <a
                  href="https://login.tailscale.com/admin/machines"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-primary btn-sm"
                >
                  Tailscale Admin <ArrowUpRight size={13} />
                </a>
              </div>
            </>
          ) : selectedId === "internet-upstream" ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <Cloud size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">Upstream DNS &amp; Registries</h3>
                    <div className="card-sub mono">External Outbound Services</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="topo-kv-list mono">
                <div className="topo-kv">
                  <span>DNS Forwarder</span>
                  <strong>AdGuard Home ({adguardHostIp || "192.168.86.51"})</strong>
                </div>
                {ag && (
                  <>
                    <div className="topo-kv">
                      <span>24h Queries</span>
                      <strong>{ag.dnsQueries.toLocaleString("en-US")}</strong>
                    </div>
                    <div className="topo-kv">
                      <span>Blocked</span>
                      <strong>{ag.blockedPct}%</strong>
                    </div>
                  </>
                )}
                <div className="topo-kv">
                  <span>Registries</span>
                  <strong>Docker Hub · GHCR · Trivy DB</strong>
                </div>
                <div className="topo-kv">
                  <span>Source Control</span>
                  <strong>GitHub (git pull &amp; Actions)</strong>
                </div>
              </div>

              <p className="modal-desc">
                Non-<code>.home.arpa</code> DNS lookups are forwarded upstream by
                AdGuard Home after ad/tracker filtering. Outbound HTTPS is also used
                for container image pulls, Trivy vulnerability DB updates, and GitHub
                repository syncs.
              </p>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSelectedId("adguard")}
                >
                  Inspect AdGuard
                </button>
                {merchant && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSelectedId("cloud-merchant")}
                  >
                    Inspect {merchant.name}
                  </button>
                )}
              </div>
            </>
          ) : selectedId === "lan" ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <Router size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">Home LAN</h3>
                    <div className="card-sub mono">192.168.86.0/24</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>
              <p className="modal-desc">
                Local clients resolve <code>*.home.arpa</code> via AdGuard Home and
                connect over HTTPS through Caddy on the Docker host.
              </p>
              <div className="ops-subhead">
                <span>Quick-Launch Endpoints ({data.services.length})</span>
              </div>
              <div className="topo-inspector-list">
                {data.services.map((svc) => (
                  <a
                    key={svc.id}
                    href={svc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="ops-row ops-row-btn"
                    style={{ textDecoration: "none" }}
                  >
                    <div className="mini-row-left">
                      <span
                        className={`status-dot ${svc.reachability === "online" ? "ok" : svc.reachability === "offline" ? "danger" : "muted"}`}
                      />
                      <span className="mini-row-title">{svc.name}</span>
                    </div>
                    <ArrowUpRight size={13} style={{ color: "var(--ink-muted)" }} />
                  </a>
                ))}
              </div>
            </>
          ) : selectedId === "adguard" ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <Shield size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">AdGuard Home</h3>
                    <div className="card-sub mono">
                      {adguardHostIp || "dns.home.arpa"}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>
              {ag ? (
                <>
                  <div className="stat-strip">
                    <div className="stat-tile">
                      <div className="stat-tile-label">24h Queries</div>
                      <div className="stat-tile-value">
                        {ag.dnsQueries.toLocaleString("en-US")}
                      </div>
                    </div>
                    <div className="stat-tile">
                      <div className="stat-tile-label">Blocked</div>
                      <div className="stat-tile-value">{ag.blockedPct}%</div>
                    </div>
                  </div>
                  <div className="stat-strip">
                    <div className="stat-tile">
                      <div className="stat-tile-label">Latency</div>
                      <div className="stat-tile-value">{ag.avgProcessingMs} ms</div>
                    </div>
                    <div className="stat-tile">
                      <div className="stat-tile-label">Status</div>
                      <div className="stat-tile-value">
                        {ag.protectionEnabled ? "Protected" : "Paused"}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <p className="modal-desc">
                  AdGuard Home API metrics are not configured yet.
                </p>
              )}
              {renderApiConnectionsFor("adguard")}
              <a
                href="https://dns.home.arpa"
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
                style={{ alignSelf: "flex-start" }}
              >
                Open AdGuard Admin <ArrowUpRight size={13} />
              </a>
            </>
          ) : selectedId === "caddy" ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <Lock size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">Caddy Reverse Proxy</h3>
                    <div className="card-sub mono">
                      {caddyLive ? "Live Caddyfile" : "Inferred Routes"} ·{" "}
                      {effectiveRoutes.length} hosts
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="topo-inspector-list">
                {effectiveRoutes.map((r) => (
                  <a
                    key={r.host}
                    href={r.url}
                    target="_blank"
                    rel="noreferrer"
                    className="ops-row ops-row-btn"
                    style={{ textDecoration: "none" }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="mini-row-title mono">{r.host}</div>
                      <div className="mini-row-sub mono">→ {r.upstream}</div>
                    </div>
                    <span
                      className={`pill ${r.tlsMode === "http" ? "pill-warn" : "pill-ok"} mono`}
                    >
                      {r.tlsMode}
                    </span>
                  </a>
                ))}
              </div>
            </>
          ) : selectedId === "pve-host" ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <Server size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">
                      Proxmox VE · {pve?.node || "pve"}
                    </h3>
                    <div className="card-sub mono">{pveHostIp || "hypervisor"}</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>

              {pve ? (
                <>
                  <div className="stat-strip-3">
                    <div className="stat-tile">
                      <div className="stat-tile-label">CPU</div>
                      <div className="stat-tile-value">{pve.cpuPct}%</div>
                    </div>
                    <div className="stat-tile">
                      <div className="stat-tile-label">RAM</div>
                      <div className="stat-tile-value">{pve.memPct}%</div>
                    </div>
                    <div className="stat-tile">
                      <div className="stat-tile-label">SSD</div>
                      <div className="stat-tile-value">{pve.diskPct}%</div>
                    </div>
                  </div>
                  <div className="topo-kv-list mono">
                    <div className="topo-kv">
                      <span>Uptime</span>
                      <strong>{formatUptime(pve.uptimeSec)}</strong>
                    </div>
                    <div className="topo-kv">
                      <span>Memory</span>
                      <strong>
                        {formatBytes(pve.memUsedBytes)} / {formatBytes(pve.memTotalBytes)}
                      </strong>
                    </div>
                    <div className="topo-kv">
                      <span>Root SSD</span>
                      <strong>
                        {formatBytes(pve.diskUsedBytes)} / {formatBytes(pve.diskTotalBytes)}
                      </strong>
                    </div>
                    {pve.pveVersion && (
                      <div className="topo-kv">
                        <span>Version</span>
                        <strong>{pve.pveVersion}</strong>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="modal-desc">Proxmox VE is not configured.</p>
              )}

              {renderApiConnectionsFor("pve-host")}

              <a
                href={pveHostRoutes[0]?.url || data.settings.proxmoxUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
                style={{ alignSelf: "flex-start" }}
              >
                Open Proxmox Console <ArrowUpRight size={13} />
              </a>
            </>
          ) : selectedGuest ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <Cpu size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h3 className="card-title">{selectedGuest.name}</h3>
                    <div className="card-sub mono">
                      {selectedGuest.type === "lxc" ? "LXC Container" : "QEMU VM"}{" "}
                      #{selectedGuest.vmid}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="stat-strip">
                <div className="stat-tile">
                  <div className="stat-tile-label">CPU</div>
                  <div className="stat-tile-value">{selectedGuest.cpuPct}%</div>
                </div>
                <div className="stat-tile">
                  <div className="stat-tile-label">Memory</div>
                  <div className="stat-tile-value">
                    {formatBytes(selectedGuest.memUsedBytes)}
                  </div>
                </div>
              </div>

              <div className="topo-kv-list mono">
                <div className="topo-kv">
                  <span>Status</span>
                  <strong>{selectedGuest.status}</strong>
                </div>
                <div className="topo-kv">
                  <span>LAN IP</span>
                  <strong>{selectedGuest.resolvedIp || "—"}</strong>
                </div>
                <div className="topo-kv">
                  <span>Allocated RAM</span>
                  <strong>{formatBytes(selectedGuest.memTotalBytes)}</strong>
                </div>
                <div className="topo-kv">
                  <span>Uptime</span>
                  <strong>{formatUptime(selectedGuest.uptimeSec)}</strong>
                </div>
              </div>

              {(routesByGuestId.get(selectedGuest.vmid) || []).length > 0 && (
                <>
                  <div className="ops-subhead">
                    <span>Caddy HTTPS Routes</span>
                  </div>
                  <div className="topo-inspector-list">
                    {(routesByGuestId.get(selectedGuest.vmid) || []).map((r) => (
                      <a
                        key={r.host}
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className="ops-row ops-row-btn"
                        style={{ textDecoration: "none" }}
                      >
                        <div className="mini-row-left">
                          <Globe size={13} style={{ color: "var(--accent-primary)" }} />
                          <span className="mini-row-title mono">{r.host}</span>
                        </div>
                        <ArrowUpRight size={13} style={{ color: "var(--ink-muted)" }} />
                      </a>
                    ))}
                  </div>
                </>
              )}

              {tailscaleGuest && selectedGuest.vmid === tailscaleGuest.vmid && (
                <>
                  <div className="topo-cve-box">
                    <div className="ops-subhead">
                      <span>Tailscale Subnet Router</span>
                      <span className="pill pill-ok">
                        <ShieldCheck size={11} /> E2E VPN
                      </span>
                    </div>
                    <div className="field-hint mono">
                      Split DNS: home.arpa → {adguardHostIp || "192.168.86.51"} · Zero
                      open router ports
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setSelectedId("internet-remote")}
                    >
                      <Smartphone size={13} />
                      Remote Devices
                    </button>
                    <a
                      href="https://login.tailscale.com/admin/machines"
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-primary btn-sm"
                    >
                      Tailscale Admin <ArrowUpRight size={13} />
                    </a>
                  </div>
                </>
              )}

              {jellyfinGuest &&
                selectedGuest.vmid === jellyfinGuest.vmid &&
                jellyfinSummary && (
                  <>
                    <div className="topo-cve-box">
                      <div className="ops-subhead">
                        <span>Jellyfin Media Server</span>
                        <span
                          className={`pill ${jellyfinSummary.activeStreams > 0 ? "pill-ok" : "pill-neutral"}`}
                        >
                          <Tv size={11} />{" "}
                          {jellyfinSummary.activeStreams > 0
                            ? `${jellyfinSummary.activeStreams} Streaming`
                            : "Idle"}
                        </span>
                      </div>
                      <div className="stat-strip-3" style={{ marginTop: 6 }}>
                        <div className="stat-tile">
                          <div className="stat-tile-label">Movies</div>
                          <div className="stat-tile-value">
                            {jellyfinSummary.movieCount.toLocaleString("en-US")}
                          </div>
                        </div>
                        <div className="stat-tile">
                          <div className="stat-tile-label">Shows</div>
                          <div className="stat-tile-value">
                            {jellyfinSummary.seriesCount.toLocaleString("en-US")}
                          </div>
                        </div>
                        <div className="stat-tile">
                          <div className="stat-tile-label">Episodes</div>
                          <div className="stat-tile-value">
                            {jellyfinSummary.episodeCount.toLocaleString("en-US")}
                          </div>
                        </div>
                      </div>
                      <div className="field-hint mono" style={{ marginTop: 6 }}>
                        {jellyfinSummary.serverName}
                        {jellyfinSummary.version ? ` v${jellyfinSummary.version}` : ""} ·
                        Bind-mounted /mnt/media
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <a
                        href={
                          data.settings.jellyfinPublicUrl ||
                          "https://jellyfin.home.arpa"
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-primary btn-sm"
                      >
                        Open Jellyfin <ArrowUpRight size={13} />
                      </a>
                      <a
                        href="https://requests.home.arpa"
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm"
                      >
                        Open Seerr <ArrowUpRight size={13} />
                      </a>
                    </div>
                  </>
                )}

              {renderApiConnectionsFor(`guest-${selectedGuest.vmid}`)}
            </>
          ) : selectedContainer ? (
            (() => {
              const c = selectedContainer;
              const cRoutes = routesByContainerId.get(c.id) || [];
              const cve = trivyByContainerId.get(c.id);
              const stack = findUpdaterStack(c.name, c.composeProject, updaterStacks);
              return (
                <>
                  <div className="card-head">
                    <div className="card-title-group">
                      <div className="app-badge infra">
                        <Container size={16} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h3 className="card-title">{c.name}</h3>
                        <div className="card-sub mono">{c.status || c.state}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm btn-ghost"
                      onClick={() => setSelectedId(null)}
                      aria-label="Clear selection"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="topo-kv-list mono">
                    <div className="topo-kv">
                      <span>Image</span>
                      <strong title={c.image}>{c.image}</strong>
                    </div>
                    {c.composeProject && (
                      <div className="topo-kv">
                        <span>Compose Stack</span>
                        <strong>{c.composeProject}</strong>
                      </div>
                    )}
                    <div className="topo-kv">
                      <span>Networks</span>
                      <strong>
                        {(c.networks || []).length > 0
                          ? (c.networks || []).join(", ")
                          : "default"}
                      </strong>
                    </div>
                    {(c.ports || []).length > 0 && (
                      <div className="topo-kv">
                        <span>Ports</span>
                        <strong>{(c.ports || []).join(", ")}</strong>
                      </div>
                    )}
                    <div className="topo-kv">
                      <span>Health</span>
                      <strong>{c.health === "none" ? c.state : c.health}</strong>
                    </div>
                  </div>

                  {((gluetunContainer && c.id === gluetunContainer.id) ||
                    (qbitContainer && c.id === qbitContainer.id)) &&
                    vpnSummary?.vpn.configured && (
                      <div className="topo-cve-box">
                        <div className="ops-subhead">
                          <span>Mullvad WireGuard Exit</span>
                          <span
                            className={`pill ${vpnSummary.vpn.connected ? "pill-ok" : "pill-danger"}`}
                          >
                            {vpnSummary.vpn.connected ? "Protected" : "Disconnected"}
                          </span>
                        </div>
                        <div className="field-hint mono">
                          {vpnSummary.vpn.connected
                            ? `${[vpnSummary.vpn.city, vpnSummary.vpn.country].filter(Boolean).join(", ") || "Connected"}${vpnSummary.vpn.publicIp ? ` · ${vpnSummary.vpn.publicIp}` : ""} · Kill-switch ON`
                            : vpnSummary.vpn.error || "Tunnel not active"}
                        </div>
                      </div>
                    )}

                  {cve && (
                    <div className="topo-cve-box">
                      <div className="ops-subhead">
                        <span>Trivy Image Scan</span>
                        {cve.critical === 0 && cve.high === 0 ? (
                          <span className="pill pill-ok">
                            <ShieldCheck size={11} /> Clean
                          </span>
                        ) : (
                          <span className="mono">
                            {cve.critical}C · {cve.high}H
                          </span>
                        )}
                      </div>
                      {cve.pkgs.length > 0 && (
                        <div className="field-hint mono">
                          Top pkgs: {cve.pkgs.join(", ")}
                        </div>
                      )}
                    </div>
                  )}

                  {cRoutes.length > 0 && (
                    <>
                      <div className="ops-subhead">
                        <span>Exposed Routes</span>
                      </div>
                      <div className="topo-inspector-list">
                        {cRoutes.map((r) => (
                          <a
                            key={r.host}
                            href={r.url}
                            target="_blank"
                            rel="noreferrer"
                            className="ops-row ops-row-btn"
                            style={{ textDecoration: "none" }}
                          >
                            <div className="mini-row-left">
                              <Globe size={13} style={{ color: "var(--accent-primary)" }} />
                              <span className="mini-row-title mono">{r.host}</span>
                            </div>
                            <ArrowUpRight size={13} style={{ color: "var(--ink-muted)" }} />
                          </a>
                        ))}
                      </div>
                    </>
                  )}

                  {renderApiConnectionsFor(`container-${c.id}`)}

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                    {stack && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onSelectRebuild(stack)}
                      >
                        <DownloadCloud size={13} />
                        {stack.mode === "git" ? "Pull & Rebuild" : "Pull Image"}
                      </button>
                    )}
                    {cRoutes[0] && (
                      <a
                        href={cRoutes[0].url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm"
                      >
                        Open App <ArrowUpRight size={13} />
                      </a>
                    )}
                  </div>
                </>
              );
            })()
          ) : selectedId === "cloud-merchant" && merchant ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge merchant">
                    <Store size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h3 className="card-title">{merchant.name}</h3>
                    <div className="card-sub mono">
                      Firebase{merchant.firebaseProjectId ? ` · ${merchant.firebaseProjectId}` : ""}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="topo-kv-list mono">
                <div className="topo-kv">
                  <span>Storefront</span>
                  <strong>
                    {merchant.storeProbe
                      ? `${merchant.storeProbe.reachability} (${merchant.storeProbe.latencyMs ?? 0}ms)`
                      : "Not set"}
                  </strong>
                </div>
                <div className="topo-kv">
                  <span>Summary API</span>
                  <strong>
                    {merchant.liveStats
                      ? "Connected"
                      : merchant.liveStatsError
                        ? "Error"
                        : "Not configured"}
                  </strong>
                </div>
                {merchant.liveStats?.inventory && (
                  <div className="topo-kv">
                    <span>Active Items</span>
                    <strong>
                      {merchant.liveStats.inventory.activeCount ??
                        merchant.liveStats.inventory.totalItems ??
                        "—"}
                    </strong>
                  </div>
                )}
                {merchant.liveStats?.orders?.pendingFulfillment !== null &&
                  merchant.liveStats?.orders?.pendingFulfillment !== undefined && (
                    <div className="topo-kv">
                      <span>Open Orders</span>
                      <strong>{merchant.liveStats.orders.pendingFulfillment}</strong>
                    </div>
                  )}
              </div>

              {renderApiConnectionsFor("cloud-merchant")}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {merchant.storeProbe?.url && (
                  <a
                    href={merchant.storeProbe.url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary btn-sm"
                  >
                    Open Store <ArrowUpRight size={13} />
                  </a>
                )}
                <a
                  href={
                    merchant.firebaseProjectId
                      ? `https://console.firebase.google.com/project/${encodeURIComponent(merchant.firebaseProjectId)}/overview`
                      : "https://console.firebase.google.com"
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                >
                  <Flame size={13} />
                  Firebase
                </a>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenSettings("merchant")}
                >
                  Configure
                </button>
              </div>
            </>
          ) : selectedChannel ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge merchant">
                    <Cloud size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">{selectedChannel.name}</h3>
                    <div className="card-sub mono">Channel Sync Target</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="topo-kv-list mono">
                <div className="topo-kv">
                  <span>Status</span>
                  <strong>{selectedChannel.status}</strong>
                </div>
                {selectedChannel.listedCount !== null && (
                  <div className="topo-kv">
                    <span>Listed</span>
                    <strong>{selectedChannel.listedCount.toLocaleString("en-US")}</strong>
                  </div>
                )}
                {selectedChannel.pendingCount !== null && (
                  <div className="topo-kv">
                    <span>Pending</span>
                    <strong>{selectedChannel.pendingCount}</strong>
                  </div>
                )}
                {selectedChannel.errorCount !== null && (
                  <div className="topo-kv">
                    <span>Errors</span>
                    <strong>{selectedChannel.errorCount}</strong>
                  </div>
                )}
                {selectedChannel.detail && (
                  <div className="topo-kv">
                    <span>Note</span>
                    <strong title={selectedChannel.detail}>{selectedChannel.detail}</strong>
                  </div>
                )}
              </div>

              {renderApiConnectionsFor(selectedChannel.id)}

              {selectedChannel.href && (
                <a
                  href={selectedChannel.href}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-primary btn-sm"
                  style={{ alignSelf: "flex-start" }}
                >
                  Open {selectedChannel.name} <ArrowUpRight size={13} />
                </a>
              )}
            </>
          ) : selectedId === "cloud-github" && merchant?.deploy ? (
            <>
              <div className="card-head">
                <div className="card-title-group">
                  <div className="app-badge infra">
                    <GitBranch size={16} />
                  </div>
                  <div>
                    <h3 className="card-title">GitHub Actions</h3>
                    <div className="card-sub mono">{merchant.deploy.repo}</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-sm btn-ghost"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selection"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="topo-kv-list mono">
                <div className="topo-kv">
                  <span>Workflow</span>
                  <strong>{merchant.deploy.workflowName || "—"}</strong>
                </div>
                <div className="topo-kv">
                  <span>Status</span>
                  <strong>{merchant.deploy.status}</strong>
                </div>
                {merchant.deploy.commitSha && (
                  <div className="topo-kv">
                    <span>Commit</span>
                    <strong>{merchant.deploy.commitSha}</strong>
                  </div>
                )}
              </div>
              {merchant.deploy.commitMessage && (
                <p className="modal-desc">{merchant.deploy.commitMessage}</p>
              )}
              {renderApiConnectionsFor("cloud-github")}
              <a
                href={merchant.deploy.htmlUrl || `https://github.com/${merchant.deploy.repo}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
                style={{ alignSelf: "flex-start" }}
              >
                Open GitHub <ArrowUpRight size={13} />
              </a>
            </>
          ) : (
            <div className="topo-empty-note">
              <AlertTriangle size={16} />
              <span>Select a node on the map to inspect details.</span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
