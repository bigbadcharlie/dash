import { NextRequest, NextResponse } from "next/server";
import {
  collectAdGuard,
  collectBudget,
  collectDocker,
  collectGarage,
  collectProxmox,
  collectSemaphore,
  collectTravel,
  collectUpdater,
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
  | "semaphore";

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
