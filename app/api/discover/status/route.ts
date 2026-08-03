import { NextResponse } from "next/server";
import { getIndexStatus, startIndexing } from "@/lib/discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(await getIndexStatus());
}

export async function POST() {
  startIndexing();
  return NextResponse.json(await getIndexStatus(), { status: 202 });
}
