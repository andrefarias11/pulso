import { getDashboard } from "@/lib/data";
import { readDb } from "@/lib/store";
import { weekdayShort } from "@/lib/date";
import { recoveryBand } from "@/lib/metrics";
import { Card, EmptyState, PageHeader, Pill, Row, SectionTitle } from "@/components/ui";
import { Sparkline, DayBars } from "@/components/charts";
import { Ring } from "@/components/ring";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recuperação" };

export default async function RecuperacaoPage() {
  const db = await readDb();
  const data = getDashboard(db);
  const day = data.day;
  const recovery = day.record?.recovery;

  if (!recovery) {
    return (
      <>
        <PageHeader title="Recuperação" subtitle="HRV, FC de repouso e sono" back="/" />
        <div className="px-4">
          <EmptyState
            title="Sem dados de recuperação"
            body="A recuperação depende de HRV e FC de repouso. Registre esses números ou importe um CSV para começar."
          />
        </div>
      </>
    );
  }

  const score = day.recoveryScore ?? 0;
  const band = recoveryBand(score);
  const baseline = data.baseline;

  const hrvDelta = baseline.hrv > 0 ? ((recovery.hrv - baseline.hrv) / baseline.hrv) * 100 : 0;
  const hrDelta = recovery.restingHr - baseline.restingHr;

  const last14 = data.month.slice(-14);

  return (
    <>
      <PageHeader
        title="Recuperação"
        subtitle={
          baseline.hrv > 0
            ? `Linha de base dos últimos ${baseline.days} dias`
            : `Sem HRV na fonte · base por FC de repouso (${baseline.days} dias)`
        }
        back="/"
        right={<Pill color={band.color}>{band.label}</Pill>}
      />

      <div className="space-y-4 px-4">
        <Card className="rise flex flex-col items-center py-6">
          <Ring value={score} size={150} stroke={12} color={band.color}>
            <span className="numeral text-[44px] leading-none">{score}</span>
            <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.16em]" style={{ color: band.color }}>
              recuperação
            </span>
          </Ring>
          <p className="mt-4 max-w-[280px] text-center text-[12.5px] leading-relaxed text-[var(--color-muted)]">
            {band.advice}
          </p>
        </Card>

        <div>
          <SectionTitle>De onde vem a nota</SectionTitle>
          <Card>
            <Row
              label={recovery.hrv > 0 ? "HRV (45%)" : "HRV (não disponível)"}
              value={recovery.hrv > 0 ? `${recovery.hrv} ms` : "—"}
              hint={
                recovery.hrv > 0
                  ? `base ${Math.round(baseline.hrv)} ms · ${hrvDelta >= 0 ? "+" : ""}${hrvDelta.toFixed(0)}%`
                  : "esta fonte não registra HRV — a nota usa FC de repouso e sono"
              }
              color={recovery.hrv > 0 ? (hrvDelta >= 0 ? "#34D399" : "#F87171") : undefined}
            />
            <Row
              label="FC de repouso (30%)"
              value={`${recovery.restingHr} bpm`}
              hint={`base ${Math.round(baseline.restingHr)} bpm · ${hrDelta >= 0 ? "+" : ""}${hrDelta.toFixed(0)} bpm`}
              color={hrDelta <= 0 ? "#34D399" : "#FBBF24"}
            />
            <Row label="Sono (20%)" value={day.sleepScore ?? "—"} hint={`meta ${data.plan.sleepHours}h`} />
            <Row
              label="Temperatura da pele (5%)"
              value={recovery.skinTempDelta != null ? `${recovery.skinTempDelta > 0 ? "+" : ""}${recovery.skinTempDelta}°C` : "—"}
              hint="variação em relação à sua base"
            />
            <Row
              label="Respiração"
              value={recovery.respiratoryRate ? `${recovery.respiratoryRate}/min` : "—"}
              hint={recovery.spo2 ? `SpO₂ ${recovery.spo2}%` : undefined}
              last
            />
          </Card>
        </div>

        <div>
          <SectionTitle>Tendência</SectionTitle>
          <Card>
            <div className="flex items-baseline justify-between">
              <div>
                <p className="eyebrow">{baseline.hrv > 0 ? "HRV" : "FC de repouso"}</p>
                <p className="numeral mt-1 text-[24px] leading-none">
                  {baseline.hrv > 0 ? Math.round(baseline.hrv) : Math.round(baseline.restingHr)}
                  <span className="ml-1 text-[11px] font-medium text-[var(--color-muted)]">
                    {baseline.hrv > 0 ? "ms base" : "bpm base"}
                  </span>
                </p>
              </div>
              <p className="text-[11px] text-[var(--color-dim)]">últimos 14 dias</p>
            </div>
            <div className="mt-2">
              <Sparkline
                values={last14.map((d) => (baseline.hrv > 0 ? (d.recovery?.hrv ?? null) : (d.recovery?.restingHr ?? null)))}
                color="#34D399"
                height={56}
                showDots
              />
            </div>
            <div className="mt-4 border-t border-[var(--color-line)] pt-3">
              <p className="eyebrow mb-2">Nota de recuperação</p>
              <DayBars
                data={last14.map((d) => ({
                  label: weekdayShort(d.date).slice(0, 1),
                  value: d.recoveryScore,
                }))}
                color="#34D399"
                max={100}
                height={70}
              />
            </div>
          </Card>
        </div>

        <div>
          <SectionTitle>Histórico</SectionTitle>
          <Card className="p-0">
            <ul>
              {[...last14]
                .reverse()
                .filter((d) => d.recoveryScore !== null)
                .slice(0, 10)
                .map((d, i) => {
                  const b = recoveryBand(d.recoveryScore ?? 0);
                  return (
                    <li
                      key={d.date}
                      className={`flex items-center justify-between gap-3 px-4 py-2.5 ${i > 0 ? "border-t border-[var(--color-line)]" : ""}`}
                    >
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-medium">
                          {weekdayShort(d.date)} · {d.date.slice(8)}/{d.date.slice(5, 7)}
                        </p>
                        <p className="text-[10.5px] text-[var(--color-dim)]">
                          {d.recovery?.hrv
                            ? `HRV ${d.recovery.hrv} · `
                            : ""}
                          FC {d.recovery?.restingHr ?? "—"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: b.color }} />
                        <p className="numeral text-[13px]" style={{ color: b.color }}>
                          {d.recoveryScore}
                        </p>
                      </div>
                    </li>
                  );
                })}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
