import { NextRequest, NextResponse } from "next/server";
import { listSessions } from "@/lib/archive";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const contact = request.nextUrl.searchParams.get("contact");
  if (!contact) return NextResponse.json({ error: "Missing contact" }, { status: 400 });

  try {
    return NextResponse.json({ sessions: await listSessions(contact) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not list conversations";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
