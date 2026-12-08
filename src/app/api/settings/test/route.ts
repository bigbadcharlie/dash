import { NextRequest, NextResponse } from "next/server";
import {
  collectAdGuard,
  collectBudget,
  collectDocker,
  collectDownloadsVpn,
  collectGarage,
  collectJellyfin,
  collectMerchant,
  collectProxmox,
  collectSemaphore,
  collectTravel,
  collectUpdater,
  fetchMerchantLiveStats,
} from "@/lib/collectors";
import { getResolvedConfig } from "@/lib/settings";
import type { ResolvedDashConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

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

interface TestRequestBody {
  target?: TestTarget;
  overrides?: {
    budgetInternalUrl?: string;
    budgetToken?: string;
    garageInternalUrl?: string;
    travelInternalUrl?: string;
    proxmoxUrl?: string;
    proxmoxNode?: string;
    proxmoxTokenId?: string;
    proxmoxTokenSecret?: string;
    proxmoxAllowInsecureTls?: boolean;
    adguardUrl?: string;
    adguardUsername?: string;
    adguardPassword?: string;
    dockerProxyUrl?: string;
    updaterUrl?: string;
    updaterToken?: string;
    semaphoreUrl?: string;
    semaphoreProjectId?: string;
    semaphoreToken?: string;
    gluetunUrl?: string;
    gluetunApiKey?: string;
    qbitUrl?: string;
    qbitUsername?: string;
    qbitPassword?: string;
    jellyfinUrl?: string;
    jellyfinApiKey?: string;
    merchantName?: string;
    merchantStoreUrl?: string;
    merchantAppUrl?: string;
    merchantFirebaseProjectId?: string;
    merchantGithubRepo?: string;
    merchantGithubToken?: string;
    merchantSummaryUrl?: string;
    merchantSummaryToken?: string;
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as TestRequestBody;
    const target = body.target;
    if (!target) {
      return NextResponse.json(
        { ok: false, message: "Missing test target." },
        { status: 400 }
      );
    }

    const base = getResolvedConfig();
    const ov = body.overrides || {};
    const merged: ResolvedDashConfig = {
      ...base,
      budgetInternalUrl: ov.budgetInternalUrl?.trim() ?? base.budgetInternalUrl,
      budgetToken: ov.budgetToken?.trim() ? ov.budgetToken.trim() : base.budgetToken,
      garageInternalUrl: ov.garageInternalUrl?.trim() ?? base.garageInternalUrl,
      travelInternalUrl: ov.travelInternalUrl?.trim() ?? base.travelInternalUrl,
      proxmoxUrl: ov.proxmoxUrl?.trim() ?? base.proxmoxUrl,
      proxmoxNode: ov.proxmoxNode?.trim() ?? base.proxmoxNode,
      proxmoxTokenId: ov.proxmoxTokenId?.trim() ?? base.proxmoxTokenId,
      proxmoxTokenSecret: ov.proxmoxTokenSecret?.trim()
        ? ov.proxmoxTokenSecret.trim()
        : base.proxmoxTokenSecret,
      proxmoxAllowInsecureTls:
        typeof ov.proxmoxAllowInsecureTls === "boolean"
          ? ov.proxmoxAllowInsecureTls
          : base.proxmoxAllowInsecureTls,
      adguardUrl: ov.adguardUrl?.trim() ?? base.adguardUrl,
      adguardUsername: ov.adguardUsername?.trim() ?? base.adguardUsername,
      adguardPassword: ov.adguardPassword?.trim()
        ? ov.adguardPassword.trim()
        : base.adguardPassword,
      dockerProxyUrl: ov.dockerProxyUrl?.trim() ?? base.dockerProxyUrl,
      dockerEnabled: true,
      updaterUrl: ov.updaterUrl?.trim() ?? base.updaterUrl,
      updaterToken: ov.updaterToken?.trim()
        ? ov.updaterToken.trim()
        : base.updaterToken,
      updaterEnabled: true,
      semaphoreUrl: ov.semaphoreUrl?.trim() ?? base.semaphoreUrl,
      semaphoreProjectId: ov.semaphoreProjectId?.trim() ?? base.semaphoreProjectId,
      semaphoreToken: ov.semaphoreToken?.trim()
        ? ov.semaphoreToken.trim()
        : base.semaphoreToken,
      semaphoreEnabled: true,
      vpnEnabled: true,
      gluetunUrl: ov.gluetunUrl?.trim() ?? base.gluetunUrl,
      gluetunApiKey: ov.gluetunApiKey?.trim()
        ? ov.gluetunApiKey.trim()
        : base.gluetunApiKey,
      qbitUrl: ov.qbitUrl?.trim() ?? base.qbitUrl,
      qbitUsername: ov.qbitUsername?.trim() ?? base.qbitUsername,
      qbitPassword: ov.qbitPassword?.trim()
        ? ov.qbitPassword.trim()
        : base.qbitPassword,
      jellyfinEnabled: true,
      jellyfinUrl: ov.jellyfinUrl?.trim() ?? base.jellyfinUrl,
      jellyfinApiKey: ov.jellyfinApiKey?.trim()
        ? ov.jellyfinApiKey.trim()
        : base.jellyfinApiKey,
      merchantEnabled: true,
      merchantName: ov.merchantName?.trim() || base.merchantName,
      merchantStoreUrl: ov.merchantStoreUrl?.trim() ?? base.merchantStoreUrl,
      merchantAppUrl: ov.merchantAppUrl?.trim() ?? base.merchantAppUrl,
      merchantFirebaseProjectId:
        ov.merchantFirebaseProjectId?.trim() ?? base.merchantFirebaseProjectId,
      merchantGithubRepo: ov.merchantGithubRepo?.trim() ?? base.merchantGithubRepo,
      merchantGithubToken: ov.merchantGithubToken?.trim()
        ? ov.merchantGithubToken.trim()
        : base.merchantGithubToken,
      merchantSummaryUrl: ov.merchantSummaryUrl?.trim() ?? base.merchantSummaryUrl,
      merchantSummaryToken: ov.merchantSummaryToken?.trim()
        ? ov.merchantSummaryToken.trim()
        : base.merchantSummaryToken,
    };

    switch (target) {
      case "budget": {
        const res = await collectBudget(merged);
        if (res.state === "ok" && res.data) {
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected (${res.latencyMs}ms) · Period: ${res.data.currentPeriod.label}, ${res.data.netWorth.accountCount} accounts`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach Budget.",
        });
      }
      case "garage": {
        const res = await collectGarage(merged);
        if (res.state === "ok" && res.data) {
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected (${res.latencyMs}ms) · ${res.data.vehicleCount} vehicles, ${res.data.recordCount} service logs`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach GarageLog.",
        });
      }
      case "travel": {
        const res = await collectTravel(merged);
        if (res.state === "ok" && res.data) {
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected (${res.latencyMs}ms) · ${res.data.countriesVisited} countries, ${res.data.tripCount} trips`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach PinAtlas.",
        });
      }
      case "proxmox": {
        const res = await collectProxmox(merged);
        if (res.state === "ok" && res.data) {
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected to node "${res.data.node}" (${res.latencyMs}ms) · ${res.data.runningGuests}/${res.data.totalGuests} guests running`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach Proxmox VE.",
        });
      }
      case "adguard": {
        const res = await collectAdGuard(merged);
        if (res.state === "ok" && res.data) {
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected (${res.latencyMs}ms) · ${res.data.dnsQueries.toLocaleString("en-US")} queries (${res.data.blockedPct}% blocked)`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach AdGuard Home.",
        });
      }
      case "docker": {
        const res = await collectDocker(merged);
        if (res.state === "ok" && res.data) {
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected (${res.latencyMs}ms) · ${res.data.running}/${res.data.total} containers running`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach Docker Socket Proxy.",
        });
      }
      case "updater": {
        const res = await collectUpdater(merged);
        if (res.state === "ok" && res.data) {
          const names = res.data.stacks.map((s) => s.name).join(", ");
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected (${res.latencyMs}ms) · ${res.data.stacks.length} stacks (${names || "none"})`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach Host Updater.",
        });
      }
      case "semaphore": {
        const res = await collectSemaphore(merged);
        if (res.state === "ok" && res.data) {
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected (${res.latencyMs}ms) · Project "${res.data.projectName}" (${res.data.templates.length} templates, ${res.data.recentTasks.length} recent runs)`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach Semaphore UI.",
        });
      }
      case "vpn": {
        const res = await collectDownloadsVpn(merged);
        if (res.data) {
          const parts: string[] = [];
          let ok = true;
          const v = res.data.vpn;
          const q = res.data.qbit;
          if (v.configured) {
            if (v.connected) {
              const loc = [v.city, v.country].filter(Boolean).join(", ");
              parts.push(
                `Mullvad OK${loc ? ` (${loc}` : ""}${v.publicIp ? `${loc ? " · " : " ("}${v.publicIp})` : loc ? ")" : ""}`
              );
            } else {
              ok = false;
              parts.push(`Gluetun VPN error (${v.error || v.status || "disconnected"})`);
            }
          }
          if (q.connected) {
            parts.push(`qBittorrent OK (${q.totalCount} total, ${q.activeCount} active)`);
          } else if (q.configured && q.error) {
            ok = false;
            parts.push(`qBittorrent error (${q.error})`);
          } else if (merged.qbitUrl) {
            parts.push("qBittorrent login not set (optional)");
          }
          if (parts.length > 0) {
            return NextResponse.json({
              ok,
              latencyMs: res.latencyMs,
              message: parts.join(" · "),
            });
          }
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach Gluetun or qBittorrent.",
        });
      }
      case "jellyfin": {
        const res = await collectJellyfin(merged);
        if (res.state === "ok" && res.data) {
          const jf = res.data;
          const ver = jf.version ? ` v${jf.version}` : "";
          const streamStr =
            jf.activeStreams > 0
              ? `${jf.activeStreams} streaming`
              : "idle";
          return NextResponse.json({
            ok: true,
            latencyMs: res.latencyMs,
            message: `Connected to ${jf.serverName}${ver} (${res.latencyMs}ms) · ${jf.movieCount} movies, ${jf.seriesCount} shows (${streamStr})`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: res.error || "Unable to reach Jellyfin.",
        });
      }
      case "merchant": {
        const res = await collectMerchant(merged);
        if (res.state !== "ok" || !res.data) {
          return NextResponse.json({
            ok: false,
            message: res.error || "Unable to check Untitled Merchant.",
          });
        }
        const parts: string[] = [];
        let ok = true;
        if (res.data.storeProbe) {
          if (res.data.storeProbe.reachability === "online") {
            parts.push(
              `Storefront OK (${res.data.storeProbe.statusCode ?? 200}, ${res.data.storeProbe.latencyMs ?? 0}ms)`
            );
          } else {
            ok = false;
            parts.push(`Storefront offline (${res.data.storeProbe.error})`);
          }
        }
        if (res.data.appProbe) {
          if (res.data.appProbe.reachability === "online") {
            parts.push(
              `Sync App OK (${res.data.appProbe.statusCode ?? 200}, ${res.data.appProbe.latencyMs ?? 0}ms)`
            );
          } else {
            ok = false;
            parts.push(`Sync App offline (${res.data.appProbe.error})`);
          }
        }
        if (res.data.deploy) {
          if (res.data.deploy.error) {
            ok = false;
            parts.push(`GitHub: ${res.data.deploy.error}`);
          } else {
            parts.push(
              `GitHub: ${res.data.deploy.workflowName || res.data.deploy.repo} (${res.data.deploy.commitSha || res.data.deploy.status})`
            );
          }
        }
        if (res.data.liveStats) {
          const inv = res.data.liveStats.inventory;
          const chCount = res.data.liveStats.channels.length;
          const active = inv?.activeCount ?? inv?.totalItems;
          parts.push(
            `Summary API OK (${active !== null && active !== undefined ? `${active} items, ` : ""}${chCount} channel${chCount === 1 ? "" : "s"})`
          );
        } else if (res.data.liveStatsError) {
          ok = false;
          parts.push(`Summary API error (${res.data.liveStatsError})`);
        }
        if (parts.length === 0) {
          return NextResponse.json({
            ok: false,
            message:
              "Enter a Storefront URL, Summary API URL, Firebase Project ID, or GitHub repo to test.",
          });
        }
        return NextResponse.json({
          ok,
          latencyMs: res.latencyMs,
          message: parts.join(" · "),
        });
      }
      case "merchant_summary": {
        const url = merged.merchantSummaryUrl.trim();
        if (!url) {
          return NextResponse.json({
            ok: false,
            message: "Enter a Summary Endpoint URL first.",
          });
        }
        const liveRes = await fetchMerchantLiveStats(
          url,
          merged.merchantSummaryToken
        );
        if (liveRes.data) {
          const inv = liveRes.data.inventory;
          const ord = liveRes.data.orders;
          const chCount = liveRes.data.channels.length;
          const details: string[] = [];
          const active = inv?.activeCount ?? inv?.totalItems;
          if (active !== null && active !== undefined) {
            details.push(`${active} items`);
          }
          if (ord?.pendingFulfillment !== null && ord?.pendingFulfillment !== undefined) {
            details.push(`${ord.pendingFulfillment} open orders`);
          }
          if (chCount > 0) {
            details.push(
              `${chCount} channel${chCount === 1 ? "" : "s"} (${liveRes.data.channels.map((c) => c.name).join(", ")})`
            );
          }
          return NextResponse.json({
            ok: true,
            latencyMs: liveRes.latencyMs,
            message: `Connected (${liveRes.latencyMs ?? 0}ms)${details.length ? ` · ${details.join(" · ")}` : " · Valid JSON summary received"}`,
          });
        }
        return NextResponse.json({
          ok: false,
          message: liveRes.error || "Unable to fetch Summary API.",
        });
      }
      default:
        return NextResponse.json(
          { ok: false, message: `Unknown target: ${target}` },
          { status: 400 }
        );
    }
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Connection test failed.",
      },
      { status: 500 }
    );
  }
}
