import { NextRequest, NextResponse } from "next/server";
import { invalidateDashboardCache } from "@/lib/collectors";
import { requestJson, trimTrailingSlash } from "@/lib/http";
import { getResolvedConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

const STACK_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { stack?: string };
    const stack = (body.stack || "").trim();
    if (!STACK_NAME_RE.test(stack)) {
      return NextResponse.json(
        { error: "Invalid stack name." },
        { status: 400 }
      );
    }

    const config = getResolvedConfig();
    const base = trimTrailingSlash(config.updaterUrl);
    const token = config.updaterToken?.trim();

    if (!config.updaterEnabled || !base || !token) {
      return NextResponse.json(
        {
          error:
            "Host Updater is not configured. Enable it and add UPDATER_TOKEN in Settings → Infrastructure.",
        },
        { status: 400 }
      );
    }

    const { data } = await requestJson<{
      jobId: string;
      stack: string;
      mode: "git" | "image";
      status: string;
    }>(`${base}/stacks/${encodeURIComponent(stack)}/update`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 8000,
    });

    invalidateDashboardCache();
    return NextResponse.json(data, { status: 202 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to trigger stack update.",
      },
      { status: 502 }
    );
  }
}
