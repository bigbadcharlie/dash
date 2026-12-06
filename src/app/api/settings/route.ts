import { NextRequest, NextResponse } from "next/server";
import { invalidateDashboardCache } from "@/lib/collectors";
import { getPublicSettings, updateSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ settings: getPublicSettings() });
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const updated = updateSettings(body);
    invalidateDashboardCache();
    return NextResponse.json({ settings: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update settings",
      },
      { status: 400 }
    );
  }
}
