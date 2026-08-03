import { NextResponse } from "next/server";
import { discoveryFeed } from "@/lib/discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json(await discoveryFeed());
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load discoveries";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
