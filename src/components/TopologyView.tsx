"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Container,
  Cpu,
  DownloadCloud,
  Globe,
  Layers,
  Lock,
  Network,
  Radio,
  Router,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  CaddyRouteItem,
  DashboardPayload,
  DockerContainerItem,
  ProxmoxGuest,
  TrivyImageReport,
  UpdaterStack,
} from "@/lib/types";

type TopoFilter = "all" | "https" | "docker" | "issues";
type DockerGroupMode = "network" | "stack";
type EdgeKind = "dns" | "https" | "lan_proxy" | "host" | "tls";

interface TopoEdge {
  id: string;
  from: string;
  to: string;
  kind: EdgeKind;
  label?: string;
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
  onOpenSettings: (tab: "apps" | "infra" | "services" | "prefs") => void;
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
  if (cProject && cProject === target && !cName.includes("proxy") && !cName.includes("db")) {
    return true;
  }
  return false;
}

function matchTrivyImage(
  image: string,
  trivyImages: TrivyImageReport[]
): TrivyImageReport | null {
  if (!image || trivyImages.length === 0) return null;
  const norm = (s: string) => s.toLowerCase().replace(/:latest$/, "");
  const exact = trivyImages.find((t) => t.image.toLowerCase() === image.toLowerCase());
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

export function TopologyView({
  data,
  onSelectRebuild,
  onOpenSettings,
}: TopologyViewProps) {
  const [filter, setFilter] = useState<TopoFilter>("all");
  const [groupMode, setGroupMode] = useState<DockerGroupMode>("network");
  const [showCves, setShowCves] = useState<boolean>(true);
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

  const pveHostIp = extractHostFromUrl(data.settings.proxmoxUrl);
  const adguardHostIp = extractHostFromUrl(data.settings.adguardUrl);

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

  // Detect Docker host guest on Proxmox
  const dockerHostGuest =
    guests.find((g) => g.name.toLowerCase().includes("docker")) ||
    guests.find((g) => g.type === "qemu" && g.status === "running") ||
    null;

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

  // Filter containers according to toolbar filter
  const visibleContainers = allContainers.filter((c) => {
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

    if (filter === "https") return hasRoute || isStepCa;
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

  // Filter Proxmox guests when "issues" filter is active
  const visibleGuests = guests.filter((g) => {
    if (filter === "issues") return g.status !== "running";
    if (filter === "https") {
      return (
        (routesByGuestId.get(g.vmid)?.length || 0) > 0 ||
        (dockerHostGuest !== null && g.vmid === dockerHostGuest.vmid)
      );
    }
    return true;
  });

  // Detect step-ca container for live ACME TLS edge
  const stepCaContainer = visibleContainers.find(
    (c) =>
      c.name.toLowerCase().includes("step-ca") ||
      c.image.toLowerCase().includes("step-ca")
  );

  // Build live edges between visible node IDs
  const edges: TopoEdge[] = [];
  if (filter !== "docker") {
    edges.push({ id: "lan-ag", from: "lan", to: "adguard", kind: "dns" });
    edges.push({ id: "lan-caddy", from: "lan", to: "caddy", kind: "https" });
    edges.push({ id: "ag-caddy", from: "adguard", to: "caddy", kind: "dns" });
  }

  if (pve && pveHostRoutes.length > 0 && filter !== "docker") {
    edges.push({
      id: "caddy-pve",
      from: "caddy",
      to: "pve-host",
      kind: "lan_proxy",
    });
  }

  for (const g of visibleGuests) {
    const gRoutes = routesByGuestId.get(g.vmid) || [];
    if (gRoutes.length > 0 && filter !== "docker") {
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
    if (dockerSourceId) {
      edges.push({
        id: `host-grp-${grp.key}`,
        from: dockerSourceId,
        to: `group-${grp.key}`,
        kind: "host",
      });
    }
    for (const c of grp.containers) {
      const cRoutes = routesByContainerId.get(c.id) || [];
      if (cRoutes.length > 0 && filter !== "docker") {
        edges.push({
          id: `caddy-c-${c.id}`,
          from: "caddy",
          to: `container-${c.id}`,
          kind: "https",
        });
      }
    }
  }

  if (stepCaContainer && filter !== "docker") {
    edges.push({
      id: `tls-stepca-caddy`,
      from: `container-${stepCaContainer.id}`,
      to: "caddy",
      kind: "tls",
    });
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

        if (Math.abs(fromCenterX - toCenterX) < 80) {
          // Same column: connect bottom of upper card to top of lower card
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
          const dx = Math.max(36, Math.min(130, (x2 - x1) * 0.48));
          d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
        } else {
          // Right-to-left (e.g., step-ca ACME TLS back to Caddy)
          x1 = r1.left - canvasRect.left;
          y1 = fromCenterY;
          x2 = r2.right - canvasRect.left;
          y2 = toCenterY;
          const dx = Math.max(40, Math.min(140, (x1 - x2) * 0.45));
          const lift = -26;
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
  }, [edgeSignature, filter, groupMode, showCves]);

  // Active highlight tracking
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
  }

  function nodeToneClass(id: string): string {
    if (!activeId) return "";
    if (id === selectedId) return "selected";
    if (connectedNodeIds.has(id)) return "connected";
    return "dimmed";
  }

  function handleSelect(id: string) {
    setSelectedId((prev) => (prev === id ? null : id));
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

  return (
    <div className="topo-wrap">
      {/* ===== Topology Toolbar ===== */}
      <div className="topo-toolbar">
        <div className="topo-toolbar-left">
          <div className="filter-chips" role="tablist" aria-label="Topology filter">
            {(
              [
                { id: "all", label: "Full Map" },
                { id: "https", label: "HTTPS Routes" },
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
              const isDimmed = Boolean(activeId) && !isActive;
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

          {/* Column 1: Network Edge (LAN -> AdGuard -> Caddy) */}
          {filter !== "docker" && (
            <div className="topo-col">
              <div className="topo-col-head">
                <span>Network Edge</span>
                <span className="mono">.home.arpa</span>
              </div>

              {/* Home LAN Node */}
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

              {/* AdGuard Home DNS Node */}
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
                      ag
                        ? ag.protectionEnabled
                          ? "ok"
                          : "warn"
                        : "muted"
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

              {/* Caddy Reverse Proxy Node */}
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
                        return (
                          <button
                            key={nodeId}
                            ref={registerNode(nodeId)}
                            type="button"
                            className={`topo-node ${isDockerHost ? "topo-node-docker-host" : ""} ${nodeToneClass(nodeId)}`}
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
                Docker Engine{" "}
                {dockerHostGuest ? `(${dockerHostGuest.name})` : ""}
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
                              className={`topo-node topo-container-card ${nodeToneClass(nodeId)}`}
                              onClick={() => handleSelect(nodeId)}
                              onMouseEnter={() => setHoveredId(nodeId)}
                              onMouseLeave={() => setHoveredId(null)}
                            >
                              <div className="topo-node-top">
                                <span className={`status-dot ${dot}`} />
                                <span className="topo-node-title" style={{ flex: 1 }}>
                                  {c.name}
                                </span>
                                {showCves && cve && (
                                  cve.critical > 0 ? (
                                    <span className="pill pill-danger mono">
                                      {cve.critical}C
                                    </span>
                                  ) : cve.high > 0 ? (
                                    <span className="pill pill-warn mono">
                                      {cve.high}H
                                    </span>
                                  ) : (
                                    <span className="pill pill-ok">Clean</span>
                                  )
                                )}
                              </div>

                              <div className="topo-node-sub mono">
                                {c.image}
                              </div>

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
                  <div className="stat-tile-label">Docker Nets</div>
                  <div className="stat-tile-value">{uniqueNetworks.size}</div>
                </div>
              </div>

              <div className="topo-legend">
                <div className="ops-subhead">
                  <span>Traffic &amp; Link Legend</span>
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

              <div className="card-footer-note">
                <span>Auto-updates on every dashboard refresh</span>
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
