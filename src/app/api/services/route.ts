import { NextRequest, NextResponse } from "next/server";
import { invalidateDashboardCache } from "@/lib/collectors";
import { createServiceLink, listServiceLinks } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ services: listServiceLinks(true) });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      name?: string;
      subtitle?: string;
      url?: string;
      check_url?: string | null;
      category?: string;
      icon?: string;
      enabled?: boolean;
      sort_order?: number;
    };
    const created = createServiceLink({
      name: body.name || "",
      subtitle: body.subtitle,
      url: body.url || "",
      check_url: body.check_url,
      category: body.category,
      icon: body.icon,
      enabled: body.enabled,
      sort_order: body.sort_order,
    });
    invalidateDashboardCache();
    return NextResponse.json({ service: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create service link",
      },
      { status: 400 }
    );
  }
}
