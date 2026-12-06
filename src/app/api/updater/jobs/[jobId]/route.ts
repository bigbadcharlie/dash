import { NextRequest, NextResponse } from "next/server";
import { invalidateDashboardCache } from "@/lib/collectors";
import { requestJson, trimTrailingSlash } from "@/lib/http";
import { getResolvedConfig } from "@/lib/settings";
import type { UpdaterJob } from "@/lib/types";

export const dynamic = "force-dynamic";

const JOB_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await context.params;
    if (!JOB_ID_RE.test(jobId)) {
      return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });
    }

    const config = getResolvedConfig();
    const base = trimTrailingSlash(config.updaterUrl);
    const token = config.updaterToken?.trim();

    if (!config.updaterEnabled || !base || !token) {
      return NextResponse.json(
        { error: "Host Updater is not configured." },
        { status: 400 }
      );
    }

    const { data } = await requestJson<UpdaterJob>(
      `${base}/jobs/${encodeURIComponent(jobId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeoutMs: 5000,
      }
    );

    if (data.status !== "running") {
      invalidateDashboardCache();
    }

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to fetch job status.",
      },
      { status: 502 }
    );
  }
}
