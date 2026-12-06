import { NextRequest, NextResponse } from "next/server";
import { invalidateDashboardCache } from "@/lib/collectors";
import { deleteServiceLink, updateServiceLink } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const numId = Number(id);
    if (!Number.isInteger(numId) || numId <= 0) {
      return NextResponse.json({ error: "Invalid service ID" }, { status: 400 });
    }
    const body = (await req.json()) as Record<string, unknown>;
    const updated = updateServiceLink(numId, body);
    if (!updated) {
      return NextResponse.json({ error: "Service not found" }, { status: 404 });
    }
    invalidateDashboardCache();
    return NextResponse.json({ service: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update service link",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "Invalid service ID" }, { status: 400 });
  }
  const ok = deleteServiceLink(numId);
  if (!ok) {
    return NextResponse.json({ error: "Service not found" }, { status: 404 });
  }
  invalidateDashboardCache();
  return NextResponse.json({ deleted: true });
}
