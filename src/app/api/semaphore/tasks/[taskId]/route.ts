import { NextRequest, NextResponse } from "next/server";
import { invalidateDashboardCache } from "@/lib/collectors";
import { requestJson, trimTrailingSlash } from "@/lib/http";
import { getResolvedConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

interface SemaphoreTaskRaw {
  id: number;
  template_id: number;
  status: string;
  created?: string | null;
  start?: string | null;
  end?: string | null;
}

interface SemaphoreOutputLine {
  task_id?: number;
  time?: string;
  output?: string;
}

// Strip ANSI color escape codes so logs render crisply in our monospace viewer
function stripAnsi(str: string): string {
  return str.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, "");
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ taskId: string }> }
) {
  try {
    const { taskId } = await context.params;
    const numTaskId = Number(taskId);
    const projectId = Number(req.nextUrl.searchParams.get("projectId"));

    if (!Number.isInteger(numTaskId) || numTaskId <= 0) {
      return NextResponse.json({ error: "Invalid taskId" }, { status: 400 });
    }
    if (!Number.isInteger(projectId) || projectId <= 0) {
      return NextResponse.json({ error: "Invalid projectId" }, { status: 400 });
    }

    const config = getResolvedConfig();
    const base = trimTrailingSlash(config.semaphoreUrl);
    const token = config.semaphoreToken?.trim();

    if (!config.semaphoreEnabled || !base || !token) {
      return NextResponse.json(
        { error: "Semaphore UI is not configured." },
        { status: 400 }
      );
    }

    const opts = {
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 6000,
      allowInsecureTls: true,
    };

    const [taskRes, outRes] = await Promise.all([
      requestJson<SemaphoreTaskRaw>(
        `${base}/api/project/${projectId}/tasks/${numTaskId}`,
        opts
      ),
      requestJson<SemaphoreOutputLine[]>(
        `${base}/api/project/${projectId}/tasks/${numTaskId}/output`,
        opts
      ).catch(() => ({ data: [] as SemaphoreOutputLine[] })),
    ]);

    const task = taskRes.data;
    const status = (task.status || "unknown").toLowerCase();
    const lines = Array.isArray(outRes.data) ? outRes.data : [];
    const output = stripAnsi(lines.map((l) => l.output ?? "").join("\n"));

    if (status === "success" || status === "error" || status === "stopped") {
      invalidateDashboardCache();
    }

    return NextResponse.json({
      taskId: task.id,
      projectId,
      templateId: task.template_id,
      status,
      created: task.created || null,
      start: task.start || null,
      end: task.end || null,
      output,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to fetch Semaphore task status.",
      },
      { status: 502 }
    );
  }
}
