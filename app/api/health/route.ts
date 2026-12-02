import { NextResponse } from "next/server";
import { applyHealthExport, decodeHeaderText } from "@/lib/health";
import { mutateDb } from "@/lib/store";
import { extractToken, findToken } from "@/lib/token";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Pulso-Token, automation-name, automation-id",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

/**
 * POST /api/health
 *
 * Recebe o JSON do app **Health Auto Export** (iOS), que lê o Apple HealthKit
 * e envia automaticamente a cada N minutos. Funciona com os dois tipos de
 * automação do app: "Health Metrics" e "Workouts".
 *
 * Autenticação igual à /api/ingest:
 *   Authorization: Bearer <token>
 *
 * Configure no Health Auto Export, na automação:
 *   - Automation Type: REST API
 *   - URL: https://SEU-APP.vercel.app/api/health
 *   - HTTP Header: Authorization = Bearer SEU_TOKEN
 *   - Export Format: JSON
 *   - Date Range: Since Last Sync (ou Default)
 */
export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "JSON inválido. No Health Auto Export, use Export Format = JSON." },
      { status: 400, headers: CORS },
    );
  }

  const token = extractToken(request, payload);
  const automation = decodeHeaderText(request.headers.get("automation-name"));

  let summary: {
    days: number;
    dates: string[];
    activitiesAdded: number;
    metricsSeen: string[];
    metricsIgnored: string[];
    warnings: string[];
  } | null = null;

  try {
    await mutateDb((db) => {
      const match = findToken(db, token);
      if (!match) {
        throw new HealthAuthError(
          token
            ? "Token inválido ou revogado. Gere outro em Conexões."
            : "Faltou o token. Adicione o cabeçalho Authorization: Bearer <token> na automação.",
        );
      }
      match.lastUsedAt = new Date().toISOString();

      const applied = applyHealthExport(db, payload, { timezone: db.settings.timezone });
      summary = {
        days: applied.days.length,
        dates: applied.days.map((d) => d.date),
        activitiesAdded: applied.activitiesAdded,
        metricsSeen: applied.metricsSeen,
        metricsIgnored: applied.metricsIgnored,
        warnings: applied.warnings,
      };

      // Guarda o resumo para a tela de Conexões mostrar que a sincronização
      // está viva — e o que chegou na última rodada. Métricas e treinos vêm
      // de automações diferentes, então cada um tem seu próprio registro.
      const record = {
        at: new Date().toISOString(),
        automation,
        days: summary.days,
        activities: summary.activitiesAdded,
        metricsSeen: summary.metricsSeen,
        metricsIgnored: summary.metricsIgnored,
        dates: summary.dates,
        warnings: summary.warnings,
      };

      const isWorkoutExport = summary.days === 0 && summary.activitiesAdded > 0;
      if (isWorkoutExport) {
        db.sync.healthWorkouts = record;
      } else {
        db.sync.healthMetrics = record;
      }
      db.sync.healthCount += 1;

      return db;
    });

    return NextResponse.json({ ok: true, automation, ...(summary ?? {}) }, { headers: CORS });
  } catch (error) {
    if (error instanceof HealthAuthError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 401, headers: CORS });
    }
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: CORS });
  }
}

class HealthAuthError extends Error {}

/**
 * GET /api/health devolve um exemplo de payload aceito.
 * Serve para você testar o endpoint no navegador antes de configurar o app.
 */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      endpoint: "/api/health",
      comoUsar: {
        app: "Health Auto Export (iOS)",
        automacao: "REST API",
        metodo: "POST",
        cabecalho: "Authorization: Bearer <token gerado em /conexoes>",
        formato: "JSON",
        tiposDeAutomacao: ["Health Metrics", "Workouts"],
      },
      exemploAceito: {
        data: {
          metrics: [
            {
              name: "step_count",
              units: "count",
              data: [{ qty: 8200, date: "2026-12-01 18:00:00 -0300", source: "Redmi Watch 5" }],
            },
            {
              name: "heart_rate_variability",
              units: "ms",
              data: [{ qty: 62, date: "2026-12-01 07:00:00 -0300" }],
            },
            {
              name: "resting_heart_rate",
              units: "count/min",
              data: [{ qty: 54, date: "2026-12-01 07:00:00 -0300" }],
            },
            {
              name: "sleep_analysis",
              units: "hr",
              data: [
                {
                  date: "2026-12-01 00:00:00 -0300",
                  totalSleep: 7.4,
                  deep: 1.5,
                  core: 3.6,
                  rem: 2.3,
                  awake: 0.2,
                  inBed: 8.0,
                  sleepStart: "2026-11-30 23:10:00 -0300",
                  sleepEnd: "2026-12-01 06:50:00 -0300",
                },
              ],
            },
          ],
        },
      },
    },
    { headers: CORS },
  );
}
