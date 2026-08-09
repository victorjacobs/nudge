import { NextResponse } from "next/server";
import { listContacts, ownerAddress, profileName } from "@/lib/archive";
import { listIndexedContacts, startIndexing } from "@/lib/discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const indexedContacts = await listIndexedContacts();
    if (indexedContacts) {
      return NextResponse.json({ contacts: indexedContacts, ownerAddress, profileName, indexed: true });
    }

    startIndexing();
    const contacts = await listContacts();

    return NextResponse.json({ contacts, ownerAddress, profileName, indexed: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read the archive";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
