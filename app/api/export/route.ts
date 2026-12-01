import { NextResponse } from "next/server";
import { readDb } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/export — baixa todo o banco em JSON (backup / migração). */
export async function GET() {
  const db = await readDb();
  return new NextResponse(JSON.stringify(db, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="pulso-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
