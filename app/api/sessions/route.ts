import { NextRequest, NextResponse } from "next/server";
import { listSessions } from "@/lib/archive";
import { listIndexedSessions } from "@/lib/discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const contact = request.nextUrl.searchParams.get("contact");
  if (!contact) return NextResponse.json({ error: "Missing contact" }, { status: 400 });

  try {
    const sessions = await listIndexedSessions(contact) ?? await listSessions(contact);

    return NextResponse.json({ sessions });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not list conversations";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
