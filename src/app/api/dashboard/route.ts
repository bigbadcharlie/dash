import { NextRequest, NextResponse } from "next/server";
import { getDashboardData } from "@/lib/collectors";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const refresh = req.nextUrl.searchParams.get("refresh") === "1";
    const data = await getDashboardData(refresh);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load dashboard data",
      },
      { status: 500 }
    );
  }
}
