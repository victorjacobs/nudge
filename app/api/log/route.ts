import { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/archive";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing log id" }, { status: 400 });

  try {
    return NextResponse.json(await readSession(id));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read this conversation";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
