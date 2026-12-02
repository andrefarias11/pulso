import Link from "next/link";
import { getDashboard } from "@/lib/data";
import { readDb } from "@/lib/store";
import {
  formatClock,
  formatDuration,
  recommendedBedtime,
  relativeFromNow,
  relativeLabel,
  weekdayLong,
  weekdayShort,
} from "@/lib/date";
import { MAX_STRAIN, recoveryBand, strainBand, sumZones } from "@/lib/metrics";
import { MiniRing, Meter, Ring } from "@/components/ring";
import { Card, EmptyState, PageHeader, Pill, Row, SectionTitle } from "@/components/ui";
import { syncHealthOf } from "@/lib/sync";
import { Sparkline } from "@/components/charts";
import { SeedButton } from "@/components/forms";
import { ActivityIcon } from "@/components/activity-icon";

export const dynamic = "force-dynamic";

const TONE = {
  good: { color: "#34D399" },
  warn: { color: "#FBBF24" },
  alert: { color: "#F87171" },
  neutral: { color: "#8B929C" },
} as const;

export default async function DashboardPage() {
  const db = await readDb();
  const data = getDashboard(db);
  const { day, plan, today } = data;
  const record = day.record;
  const tz = data.settings.timezone;

  /* --------------------------- Estado vazio --------------------------- */
  if (!data.hasData) {
    return (
      <>
        <PageHeader title="Hoje" subtitle={`${weekdayLong(today)} · ${today.slice(8)}/${today.slice(5, 7)}`} />
        <div className="space-y-4 px-4">
          <EmptyState
            title="Seu painel está vazio"
            body="Sincronize o Redmi Watch 5 (pelo Mi Fitness ou por um Atalho do iOS) ou explore o app com 45 dias de dados de exemplo."
            action={
              <div className="flex w-full flex-col gap-2 pt-1">
                <Link href="/conexoes" className="btn btn-primary w-full">
                  Configurar sincronização
                </Link>
                <SeedButton />
              </div>
            }
          />

          <Card>
            <SectionTitle>Como funciona</SectionTitle>
            <div className="space-y-0">
              <Row label="1 · Conecte a fonte" value="Atalho · CSV · API" hint="um token protege a entrada" />
              <Row label="2 · O Pulso calcula" value="Sono · Recuperação · Esforço" hint="heurísticas explicadas" />
              <Row
                label="3 · Instale no iPhone"
                value="Tela de Início"
                hint="Compartilhar → Adicionar à Tela de Início"
                last
              />
            </div>
          </Card>
        </div>
      </>
    );
  }

  /* ----------------------------- Com dados ---------------------------- */
  const recovery = day.recoveryScore ?? 0;
  const band = recoveryBand(recovery);
  const strain = day.strainScore;
  const strainInfo = strainBand(strain);
  const sleep = record?.sleep;
  const zones = record?.strain?.hrZoneMinutes ?? { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
  const zoneMinutes = sumZones(zones);
  const sleepPct = sleep ? Math.min(100, Math.round((sleep.totalMinutes / (plan.sleepHours * 60)) * 100)) : 0;
  const trend = data.month.slice(-14).map((d) => d.recoveryScore);
  const recommended = recommendedBedtime(sleep?.wakeTime, plan.sleepHours, tz);
  const wakeTarget = sleep?.wakeTime ? formatClock(sleep.wakeTime, tz) : "07:00";
  const tone = TONE[data.insight.tone];

  // O ponto do cabeçalho e o aviso usam a MESMA regra da tela de Conexões:
  // o pior estado entre as automações. Olhar só o envio mais recente escondia
  // uma automação parada quando a outra estava funcionando.
  const sync = syncHealthOf(db.sync);
  const lastSyncAt = sync.latestAt;
  const syncColor = sync.color;
  const showSyncWarning = sync.tone === "alert" || sync.tone === "warn";

  return (
    <>
      <PageHeader
        title="Hoje"
        subtitle={`${relativeLabel(today, today)} · ${weekdayLong(today)}`}
        right={
          <Link
            href="/conexoes"
            aria-label="Conexões e sincronização"
            className="press flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-line)] bg-[var(--color-surface-2)]"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: syncColor, boxShadow: `0 0 10px ${syncColor}` }}
            />
          </Link>
        }
      />

      <div className="space-y-4 px-4">
        {showSyncWarning ? (
          <Link
            href="/conexoes"
            className="press flex items-center gap-2.5 rounded-xl border px-3 py-2.5"
            style={{
              borderColor: `${syncColor}40`,
              background: `${syncColor}10`,
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
              <path
                d="M12 8v5m0 3.5v.5M10.3 3.9 2.6 17a1.6 1.6 0 0 0 1.4 2.4h16a1.6 1.6 0 0 0 1.4-2.4L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z"
                stroke={syncColor}
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-semibold" style={{ color: syncColor }}>
                {sync.headline}
              </p>
              <p className="text-[10.5px] text-[var(--color-muted)]">
                {sync.worstPhrase
                  ? `${sync.worstPhrase} · toque para verificar`
                  : "Nenhum envio automático ainda · toque para configurar"}
              </p>
            </div>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
              <path d="M9 6l6 6-6 6" stroke={syncColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        ) : null}

        {/* Anéis superiores */}
        <Card className="rise">
          <div className="flex items-start justify-between">
            <MiniRing
              value={day.sleepScore}
              label="Sono"
              color="#4A9EFF"
              sub={sleep ? formatDuration(sleep.totalMinutes) : "—"}
            />
            <MiniRing value={recovery} label="Recuperação" color={band.color} sub={band.label} />
            <MiniRing
              value={(strain / MAX_STRAIN) * 100}
              label="Esforço"
              color="#38BDF8"
              sub={`${strain.toFixed(1)}/21`}
            />
            <MiniRing
              value={record?.stress ?? null}
              label="Estresse"
              color="#FBBF24"
              sub={record?.stress != null ? "nível" : "—"}
            />
          </div>
        </Card>

        {/* Recuperação + insight */}
        <Card className="rise">
          <div className="flex items-center gap-4">
            <Ring value={recovery} size={100} stroke={10} color={band.color}>
              <span className="numeral text-[28px] leading-none">{recovery}</span>
              <span
                className="mt-0.5 text-[8.5px] font-bold uppercase tracking-[0.14em]"
                style={{ color: band.color }}
              >
                {band.label}
              </span>
            </Ring>
            <div className="min-w-0 flex-1">
              <p className="eyebrow">Recuperação</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--color-fg)]">{band.advice}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {record?.recovery?.hrv ? (
                  <Pill color="#34D399">HRV {record.recovery.hrv} ms</Pill>
                ) : null}
                <Pill color="#F87171">FC {record?.recovery?.restingHr || "—"}</Pill>
                {record?.recovery?.spo2 ? <Pill color="#4A9EFF">SpO₂ {record.recovery.spo2}%</Pill> : null}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2.5 border-t border-[var(--color-line)] pt-3.5">
            <span
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
              style={{ background: `${tone.color}1f`, color: tone.color }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div className="min-w-0">
              <p className="text-[12.5px] font-semibold leading-snug">{data.insight.title}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--color-muted)]">{data.insight.body}</p>
            </div>
          </div>
        </Card>

        {/* Dois monitores */}
        <div className="grid grid-cols-2 gap-3">
          <Link href="/sono" className="press">
            <Card className="h-full p-3.5">
              <div className="flex items-center justify-between">
                <p className="eyebrow text-[9.5px]">Sono</p>
                <Chevron />
              </div>
              <p className="numeral mt-1.5 text-[22px] leading-none" style={{ color: "#4A9EFF" }}>
                {sleep ? formatDuration(sleep.totalMinutes) : "—"}
              </p>
              <p className="mt-1 text-[10px] text-[var(--color-dim)]">
                {!sleep
                  ? "sem registro"
                  : sleep.efficiency > 0
                    ? `${sleep.efficiency}% de eficiência`
                    : "duração apenas"}
              </p>
              <div className="mt-2.5">
                <Meter value={sleepPct} color="#4A9EFF" />
              </div>
              <p className="mt-1.5 text-[9px] uppercase tracking-[0.08em] text-[var(--color-dim)]">
                meta {plan.sleepHours}h
              </p>
            </Card>
          </Link>

          <Link href="/recuperacao" className="press">
            <Card className="h-full p-3.5">
              <div className="flex items-center justify-between">
                <p className="eyebrow text-[9.5px]">Tendência</p>
                <Chevron />
              </div>
              <p className="numeral mt-1.5 text-[22px] leading-none">
                {data.baseline.hrv > 0 ? Math.round(data.baseline.hrv) : "—"}
                {data.baseline.hrv > 0 ? (
                  <span className="ml-1 text-[10px] font-medium text-[var(--color-muted)]">ms</span>
                ) : null}
              </p>
              <p className="mt-1 text-[10px] text-[var(--color-dim)]">
                {data.baseline.hrv > 0
                  ? `${data.baseline.days} dias de referência`
                  : "HRV não disponível nesta fonte"}
              </p>
              <div className="mt-1.5">
                <Sparkline values={trend} color={band.color} height={32} />
              </div>
            </Card>
          </Link>
        </div>

        {/* Treinos de hoje */}
        <div>
          <SectionTitle
            action={
              <Link href="/treinos" className="text-[11px] font-semibold text-[var(--color-muted)]">
                ver todos
              </Link>
            }
          >
            Treinos de hoje
          </SectionTitle>
          <Card className="p-0">
            {data.todayActivities.length === 0 ? (
              <div className="flex items-center gap-3 px-4 py-3.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--color-surface-2)] text-[var(--color-dim)]">
                  <ActivityIcon type="outro" size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-medium">Nenhum treino registrado</p>
                  <p className="text-[10.5px] text-[var(--color-dim)]">
                    {zoneMinutes > 0 ? `${zoneMinutes} min em zonas de FC hoje` : "Sem zonas de FC hoje"}
                  </p>
                </div>
              </div>
            ) : (
              <ul>
                {data.todayActivities.map((activity, i) => (
                  <li
                    key={activity.id}
                    className={`flex items-center gap-3 px-4 py-3 ${i > 0 ? "border-t border-[var(--color-line)]" : ""}`}
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--color-surface-2)] text-[var(--color-sleep)]">
                      <ActivityIcon type={activity.type} size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium">{activity.label}</p>
                      <p className="tabular text-[10.5px] text-[var(--color-dim)]">
                        {formatClock(activity.start, tz)} · {activity.durationMinutes} min · {activity.avgHr} bpm
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="numeral text-[13px] text-[var(--color-strain)]">{activity.strain.toFixed(1)}</p>
                      <p className="text-[8.5px] uppercase tracking-[0.08em] text-[var(--color-dim)]">esforço</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-2 gap-2 border-t border-[var(--color-line)] p-2.5">
              <Link href="/registrar" className="btn btn-ghost text-[12px]">
                <PlusIcon /> Registrar dia
              </Link>
              <Link href="/treinos/novo" className="btn text-[12px]">
                <ActivityIcon type="forca" size={13} /> Novo treino
              </Link>
            </div>
          </Card>
        </div>

        {/* Sono desta noite */}
        <div>
          <SectionTitle>Sono desta noite</SectionTitle>
          <Card>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Deitar</p>
                <p className="numeral mt-1 text-[24px] leading-none">{recommended}</p>
              </div>
              <svg width="42" height="10" viewBox="0 0 42 10" fill="none" aria-hidden className="mb-2">
                <path d="M0 5h30" stroke="var(--color-line-strong)" strokeWidth="1.5" strokeDasharray="2 3" />
                <path
                  d="M31 1l5 4-5 4"
                  stroke="var(--color-line-strong)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="text-right">
                <p className="eyebrow">Acordar</p>
                <p className="numeral mt-1 text-[24px] leading-none">{wakeTarget}</p>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-[var(--color-surface-2)] px-3 py-2.5">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
                <circle cx="12" cy="13" r="7.2" stroke="#4A9EFF" strokeWidth="1.7" />
                <path d="M12 9.5V13l2.4 1.6M9 3h6" stroke="#4A9EFF" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-medium">
                  {sleep ? `${formatDuration(sleep.totalMinutes)} dormidas` : "Sem registro de sono"}
                </p>
                <p className="text-[10px] text-[var(--color-dim)]">
                  {sleep?.bedtime && sleep?.wakeTime
                    ? `${formatClock(sleep.bedtime, tz)} → ${formatClock(sleep.wakeTime, tz)}`
                    : "Sincronize para calcular a janela ideal"}
                </p>
              </div>
              <Pill color="#4A9EFF">meta {plan.sleepHours}h</Pill>
            </div>
          </Card>
        </div>

        {/* Diário */}
        <div>
          <SectionTitle
            action={
              <Link href="/diario" className="text-[11px] font-semibold text-[var(--color-muted)]">
                abrir diário
              </Link>
            }
          >
            Meu diário
          </SectionTitle>
          <Card>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <p className="text-[12.5px] font-medium">Sequência</p>
                <Pill color="#34D399">{data.journalStreak} dia(s)</Pill>
              </div>
              <p className="text-[10.5px] text-[var(--color-dim)]">{data.journalDates.length}/14 registros</p>
            </div>

            <div className="mt-3 flex justify-between">
              {data.month.slice(-7).map((d) => {
                const done = Boolean(db.journal[d.date]);
                return (
                  <div key={d.date} className="flex flex-col items-center gap-1">
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full border"
                      style={{
                        borderColor: done ? "rgba(52,211,153,0.5)" : "var(--color-line)",
                        background: done ? "rgba(52,211,153,0.14)" : "transparent",
                        color: done ? "#34D399" : "var(--color-dim)",
                      }}
                    >
                      {done ? (
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden>
                          <path
                            d="M4 12.5l5 5L20 6.5"
                            stroke="currentColor"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      ) : (
                        <span className="h-1 w-1 rounded-full bg-current" />
                      )}
                    </span>
                    <span className="text-[8.5px] uppercase tracking-[0.06em] text-[var(--color-dim)]">
                      {weekdayShort(d.date).slice(0, 1)}
                    </span>
                  </div>
                );
              })}
            </div>

            {data.journal ? (
              <p className="mt-3 line-clamp-2 rounded-xl bg-[var(--color-surface-2)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--color-muted)]">
                “{data.journal.note}”
              </p>
            ) : (
              <Link
                href="/diario"
                className="mt-3 flex items-center justify-between rounded-xl border border-dashed border-[var(--color-line-strong)] px-3 py-2.5 text-[11.5px] text-[var(--color-muted)]"
              >
                Como você está hoje?
                <Chevron />
              </Link>
            )}
          </Card>
        </div>

        {/* Plano */}
        <div>
          <SectionTitle
            action={
              <Link href="/plano" className="text-[11px] font-semibold text-[var(--color-muted)]">
                ajustar
              </Link>
            }
          >
            Meu plano
          </SectionTitle>
          <Card>
            <div className="flex items-end justify-between">
              <div>
                <p className="eyebrow">Plano personalizado</p>
                <p className="numeral mt-1 text-[24px] leading-none">{data.planProgress.overall}%</p>
              </div>
              <Pill color="#34D399">semana atual</Pill>
            </div>
            <div className="mt-3">
              <Meter value={data.planProgress.overall} color="#34D399" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-4">
              <Row
                label="Passos/dia"
                value={data.planProgress.steps.value.toLocaleString("pt-BR")}
                hint={`meta ${plan.steps.toLocaleString("pt-BR")}`}
              />
              <Row
                label="Sono/noite"
                value={formatDuration(data.planProgress.sleep.value)}
                hint={`meta ${plan.sleepHours}h`}
              />
              <Row
                label="Zonas de FC"
                value={`${data.planProgress.hrZones.value} min`}
                hint={`meta ${plan.hrZoneMinutes} min`}
              />
              <Row
                label="Força"
                value={`${data.planProgress.strength.value}/${plan.strengthSessions}`}
                hint="sessões"
                last
              />
            </div>
          </Card>
        </div>

        <p className="px-1 pb-2 text-center text-[10px] leading-relaxed text-[var(--color-dim)]">
          {data.settings.device}
          {record ? ` · atualizado ${new Date(record.updatedAt).toLocaleString("pt-BR", { timeZone: tz })}` : ""}
          {strainInfo.label ? ` · esforço ${strainInfo.label.toLowerCase()}` : ""}
        </p>
      </div>
    </>
  );
}

function Chevron() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M9 6l6 6-6 6" stroke="var(--color-dim)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
