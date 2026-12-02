import { NextResponse } from "next/server";
import { applyIngest, IngestError } from "@/lib/ingest";
import { mutateDb } from "@/lib/store";
import { extractToken, findToken } from "@/lib/token";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Pulso-Token",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

/**
 * POST /api/ingest
 *
 * Autenticação: `Authorization: Bearer <token>` (ou `X-Pulso-Token`,
 * `?token=` ou o campo `token` no corpo).
 *
 * Corpo aceito (tudo opcional, desde que sobre algo):
 * {
 *   "date": "2026-12-01",
 *   "steps": 8200,
 *   "hrv": 62,
 *   "resting_hr": 54,
 *   "sleep_minutes": 445,
 *   "deep_sleep_minutes": 88,
 *   "rem_sleep_minutes": 96,
 *   "z1": 12, "z2": 25, "z3": 18, "z4": 6, "z5": 0,
 *   "activities": [{ "type": "corrida", "durationMinutes": 42, "avgHr": 156 }]
 * }
 */
export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "JSON inválido. Envie um objeto JSON no corpo." },
      { status: 400, headers: CORS },
    );
  }

  const token = extractToken(request, payload);

  let result: Awaited<ReturnType<typeof applyIngest>> | null = null;
  let authorized = false;
  let label = "";

  try {
    await mutateDb((db) => {
      const match = findToken(db, token);
      if (!match) {
        throw new IngestError(
          token
            ? "Token inválido ou revogado. Gere outro em Conexões → Tokens."
            : "Faltou o token. Use o cabeçalho Authorization: Bearer <token>.",
        );
      }
      authorized = true;
      label = match.label;
      match.lastUsedAt = new Date().toISOString();
      result = applyIngest(db, payload, { source: `token:${match.label}` });

      db.sync.ingest = {
        at: new Date().toISOString(),
        automation: label,
        days: 1,
        activities: result.activitiesAdded,
        metricsSeen: result.updated,
        metricsIgnored: [],
        dates: [result.date],
        warnings: [],
      };
      db.sync.ingestCount += 1;

      return db;
    });
  } catch (error) {
    if (error instanceof IngestError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: authorized ? 422 : 401, headers: CORS },
      );
    }
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: CORS });
  }

  return NextResponse.json(
    { ok: true, token: label, ...(result as unknown as object) },
    { headers: CORS },
  );
}

export async function GET() {
  return NextResponse.json(
    {
      ok: false,
      error:
        "Use POST para enviar dados. Autentique com Authorization: Bearer <token> — os tokens são criados em /conexoes.",
    },
    { status: 405, headers: CORS },
  );
}
