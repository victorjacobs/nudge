import { NextResponse } from "next/server";
import { listContacts, ownerAddress, profileName } from "@/lib/archive";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json({ contacts: await listContacts(), ownerAddress, profileName });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read the archive";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
