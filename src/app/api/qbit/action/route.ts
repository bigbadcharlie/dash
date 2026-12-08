import { NextRequest, NextResponse } from "next/server";
import { invalidateDashboardCache, loginQbitSession } from "@/lib/collectors";
import { requestText, trimTrailingSlash } from "@/lib/http";
import { getResolvedConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

type QbitAction = "pause_all" | "resume_all" | "toggle_alt_speed";

interface QbitActionBody {
  action?: QbitAction;
}

async function postQbitCommand(
  qbitBase: string,
  primaryPath: string,
  fallbackPath: string | null,
  headers: Record<string, string>,
  body?: string
): Promise<void> {
  const postHeaders: Record<string, string> = {
    ...headers,
    ...(body !== undefined
      ? { "Content-Type": "application/x-www-form-urlencoded" }
      : {}),
  };

  let res = await requestText(`${qbitBase}${primaryPath}`, {
    method: "POST",
    headers: postHeaders,
    body,
    timeoutMs: 4500,
  });

  if (res.status === 404 && fallbackPath) {
    res = await requestText(`${qbitBase}${fallbackPath}`, {
      method: "POST",
      headers: postHeaders,
      body,
      timeoutMs: 4500,
    });
  }

  if (res.status < 200 || res.status >= 300) {
    const detail = res.body.trim();
    throw new Error(
      detail
        ? `qBittorrent HTTP ${res.status}: ${detail}`
        : `qBittorrent returned HTTP ${res.status}`
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as QbitActionBody;
    const action = body.action;

    if (
      action !== "pause_all" &&
      action !== "resume_all" &&
      action !== "toggle_alt_speed"
    ) {
      return NextResponse.json(
        { ok: false, error: "Invalid qBittorrent action." },
        { status: 400 }
      );
    }

    const config = getResolvedConfig();
    const qbitBase = trimTrailingSlash(config.qbitUrl);
    if (!qbitBase) {
      return NextResponse.json(
        { ok: false, error: "qBittorrent URL is not configured." },
        { status: 400 }
      );
    }

    const qHeaders = await loginQbitSession(
      qbitBase,
      config.qbitUsername || "admin",
      config.qbitPassword
    );

    let altSpeedEnabled: boolean | undefined;

    if (action === "pause_all") {
      // qBittorrent 5.0+ uses /torrents/stop; fall back to /torrents/pause for v4
      await postQbitCommand(
        qbitBase,
        "/api/v2/torrents/stop",
        "/api/v2/torrents/pause",
        qHeaders,
        "hashes=all"
      );
    } else if (action === "resume_all") {
      // qBittorrent 5.0+ uses /torrents/start; fall back to /torrents/resume for v4
      await postQbitCommand(
        qbitBase,
        "/api/v2/torrents/start",
        "/api/v2/torrents/resume",
        qHeaders,
        "hashes=all"
      );
    } else {
      await postQbitCommand(
        qbitBase,
        "/api/v2/transfer/toggleSpeedLimitsMode",
        null,
        qHeaders
      );
      const modeRes = await requestText(
        `${qbitBase}/api/v2/transfer/speedLimitsMode`,
        {
          headers: qHeaders,
          timeoutMs: 3000,
        }
      ).catch(() => null);
      if (modeRes && modeRes.status >= 200 && modeRes.status < 300) {
        altSpeedEnabled = modeRes.body.trim() === "1";
      }
    }

    invalidateDashboardCache();

    return NextResponse.json({
      ok: true,
      action,
      ...(altSpeedEnabled !== undefined ? { altSpeedEnabled } : {}),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to run qBittorrent action.",
      },
      { status: 500 }
    );
  }
}
