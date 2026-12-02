import { relativeFromNow } from "@/lib/date";
import { syncHealthOf, syncLabel, toneForRecord } from "@/lib/sync";
import type { SyncRecord, SyncStatus } from "@/lib/types";

/**
 * "Saúde da sincronização".
 *
 * A pergunta que essa tela responde é sempre a mesma: *está chegando dado?*
 * Sem isso, uma automação quebrada no iPhone fica invisível — o painel só
 * mostra números velhos e você não sabe por quê.
 *
 * O Health Auto Export exporta um tipo de dado por automação, então métricas
 * e treinos são acompanhados separadamente: dá para ter um funcionando e o
 * outro parado, e isso precisa aparecer.
 */

const COLORS = {
  ok: "#34D399",
  warn: "#FBBF24",
  alert: "#F87171",
  idle: "#8B929C",
} as const;

type Tone = keyof typeof COLORS;

export function SyncStatusCard({ sync, storage }: { sync: SyncStatus; storage: string }) {
  const now = Date.now();
  const health = syncHealthOf(sync, now);

  const metricsTone = toneForRecord(sync.healthMetrics, now);
  const workoutsTone = toneForRecord(sync.healthWorkouts, now);
  const ingestTone = toneForRecord(sync.ingest, now);

  const color = health.color;

  return (
    <section className="card p-4">
      <div className="flex items-start gap-3">
        <span className="relative mt-1 flex h-2.5 w-2.5 shrink-0">
          {health.tone === "ok" ? (
            <span
              className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60"
              style={{ background: color }}
            />
          ) : null}
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13.5px] font-semibold" style={{ color }}>
              {health.headline}
            </p>
            <p className="shrink-0 text-[10.5px] text-[var(--color-dim)]">
              {sync.healthCount + sync.ingestCount} envio(s)
            </p>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-muted)]">{health.detail}</p>
        </div>
      </div>

      <div className="mt-3 space-y-1.5 border-t border-[var(--color-line)] pt-3">
        <SyncRow
          title="Métricas"
          record={sync.healthMetrics}
          tone={metricsTone}
          emptyHint="passos, sono, HRV, FC"
        />
        <SyncRow
          title="Treinos"
          record={sync.healthWorkouts}
          tone={workoutsTone}
          emptyHint="segunda automação, Data Type = Workouts"
        />
        <SyncRow title="Manual / Atalho" record={sync.ingest} tone={ingestTone} emptyHint="envios por token" />
      </div>

      {sync.healthMetrics && sync.healthMetrics.metricsSeen.length > 0 ? (
        <div className="mt-3 border-t border-[var(--color-line)] pt-2.5">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-dim)]">
            Métricas na última rodada
          </p>
          <p className="mt-1 text-[10.5px] leading-relaxed text-[var(--color-muted)]">
            {sync.healthMetrics.metricsSeen.join(" · ")}
          </p>
          {sync.healthMetrics.metricsIgnored.length > 0 ? (
            <p className="mt-1 text-[9.5px] leading-relaxed text-[var(--color-dim)]">
              Ignoradas: {sync.healthMetrics.metricsIgnored.join(" · ")}
            </p>
          ) : null}
        </div>
      ) : null}

      {[...(sync.healthMetrics?.warnings ?? []), ...(sync.healthWorkouts?.warnings ?? [])].length > 0 ? (
        <p className="mt-2 rounded-lg bg-[rgba(251,191,36,0.1)] px-2.5 py-2 text-[10.5px] leading-relaxed text-[var(--color-warn)]">
          {[...(sync.healthMetrics?.warnings ?? []), ...(sync.healthWorkouts?.warnings ?? [])].join(" ")}
        </p>
      ) : null}

      <div className="mt-3 border-t border-[var(--color-line)] pt-2.5">
        <p className="text-[10px] text-[var(--color-dim)]">Armazenamento: {storage}</p>
      </div>
    </section>
  );
}

function SyncRow({
  title,
  record,
  tone,
  emptyHint,
}: {
  title: string;
  record: SyncRecord | null;
  tone: Tone;
  emptyHint: string;
}) {
  const color = COLORS[tone];

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg px-1 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
        <div className="min-w-0">
          <p className="truncate text-[11.5px] font-medium">{title}</p>
          <p className="truncate text-[9.5px] text-[var(--color-dim)]">
            {record
              ? [
                  record.automation,
                  record.days > 0 ? `${record.days} dia(s)` : null,
                  record.activities > 0 ? `${record.activities} treino(s)` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || emptyHint
              : emptyHint}
          </p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[10.5px] font-medium" style={{ color }}>
          {syncLabel(tone)}
        </p>
        <p className="text-[9.5px] text-[var(--color-dim)]">{relativeFromNow(record?.at)}</p>
      </div>
    </div>
  );
}
