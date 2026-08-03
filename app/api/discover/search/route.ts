import { NextRequest, NextResponse } from "next/server";
import { searchDiscovery } from "@/lib/discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") ?? "";
  const contact = request.nextUrl.searchParams.get("contact") ?? "";
  const year = request.nextUrl.searchParams.get("year") ?? "";

  try {
    return NextResponse.json({ results: await searchDiscovery(query, contact, year) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not search the archive";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
