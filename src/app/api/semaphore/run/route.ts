import { NextRequest, NextResponse } from "next/server";
import { invalidateDashboardCache } from "@/lib/collectors";
import { requestJson, trimTrailingSlash } from "@/lib/http";
import { getResolvedConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

interface RunRequestBody {
  projectId?: number;
  templateId?: number;
}

interface SemaphoreTaskCreated {
  id: number;
  template_id: number;
  status: string;
  created?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as RunRequestBody;
    const projectId = Number(body.projectId);
    const templateId = Number(body.templateId);

    if (!Number.isInteger(projectId) || projectId <= 0) {
      return NextResponse.json({ error: "Invalid projectId" }, { status: 400 });
    }
    if (!Number.isInteger(templateId) || templateId <= 0) {
      return NextResponse.json({ error: "Invalid templateId" }, { status: 400 });
    }

    const config = getResolvedConfig();
    const base = trimTrailingSlash(config.semaphoreUrl);
    const token = config.semaphoreToken?.trim();

    if (!config.semaphoreEnabled || !base || !token) {
      return NextResponse.json(
        {
          error:
            "Semaphore UI is not configured. Add SEMAPHORE_API_TOKEN in Settings → Infrastructure.",
        },
        { status: 400 }
      );
    }

    const { data } = await requestJson<SemaphoreTaskCreated>(
      `${base}/api/project/${projectId}/tasks`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: { template_id: templateId },
        timeoutMs: 8000,
        allowInsecureTls: true,
      }
    );

    invalidateDashboardCache();
    return NextResponse.json(
      {
        taskId: data.id,
        projectId,
        templateId: data.template_id ?? templateId,
        status: data.status || "waiting",
      },
      { status: 202 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to trigger Semaphore task.",
      },
      { status: 502 }
    );
  }
}
