import { NextResponse } from "next/server";
import { diagnoseStorage } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/diagnostico
 *
 * Testa a persistência de verdade: conecta no Redis, grava, lê e apaga uma
 * chave temporária. Serve para responder "o Upstash está funcionando?" sem
 * adivinhação — o selo da tela de Conexões só prova que a variável existe.
 *
 * Nunca devolve valores de variáveis de ambiente, só os nomes.
 */
export async function GET() {
  try {
    const diagnosis = await diagnoseStorage();
    return NextResponse.json(
      { ...diagnosis, verificadoEm: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Falha inesperada no diagnóstico.",
      },
      { status: 500 },
    );
  }
}
