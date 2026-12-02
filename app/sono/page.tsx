import { getDashboard } from "@/lib/data";
import { readDb } from "@/lib/store";
import { formatClock, formatDuration, weekdayShort } from "@/lib/date";
import { PageHeader, Card, Row, SectionTitle, Stat, Pill, EmptyState } from "@/components/ui";
import { DayBars, SleepStagesBar, Sparkline } from "@/components/charts";
import { Ring } from "@/components/ring";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sono" };

export default async function SonoPage() {
  const db = await readDb();
  const data = getDashboard(db);
  const tz = data.settings.timezone;
  const today = data.day;
  const sleep = today.record?.sleep;

  const last14 = data.month.slice(-14);
  const withSleep = last14.filter((d) => d.record?.sleep);

  const avgMinutes = withSleep.length
    ? Math.round(withSleep.reduce((a, d) => a + (d.record?.sleep?.totalMinutes ?? 0), 0) / withSleep.length)
    : 0;
  const avgEfficiency = withSleep.length
    ? Math.round(withSleep.reduce((a, d) => a + (d.record?.sleep?.efficiency ?? 0), 0) / withSleep.length)
    : 0;
  const avgScore = withSleep.length
    ? Math.round(withSleep.reduce((a, d) => a + (d.sleepScore ?? 0), 0) / withSleep.length)
    : 0;

  if (!sleep) {
    return (
      <>
        <PageHeader title="Sono" subtitle="Últimas duas semanas" />
        <div className="px-4">
          <EmptyState
            title="Sem registro de sono"
            body="Quando o Redmi Watch 5 sincronizar com o Mi Fitness, registre a noite para acompanhar duração, etapas e consistência."
          />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Sono"
        subtitle={`Média de ${formatDuration(avgMinutes)} nas últimas ${withSleep.length} noites`}
        right={<Pill color="#4A9EFF">{avgScore}/100</Pill>}
      />

      <div className="space-y-4 px-4">
        <Card className="rise">
          <div className="flex items-center gap-4">
            <Ring value={today.sleepScore ?? 0} size={96} stroke={9} color="#4A9EFF">
              <span className="numeral text-[26px] leading-none">{today.sleepScore ?? 0}</span>
              <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#4A9EFF]">nota</span>
            </Ring>
            <div className="min-w-0 flex-1">
              <p className="numeral text-[24px] leading-none">{formatDuration(sleep.totalMinutes)}</p>
              <p className="mt-1 text-[11.5px] text-[var(--color-muted)]">
                {sleep.bedtime && sleep.wakeTime
                  ? `${formatClock(sleep.bedtime, tz)} → ${formatClock(sleep.wakeTime, tz)} · `
                  : ""}
                {sleep.efficiency > 0 ? `${sleep.efficiency}% de eficiência` : "sem fases registradas"}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Pill color="#34D399">meta {data.plan.sleepHours}h</Pill>
                {sleep.hrv ? <Pill color="#A78BFA">HRV {sleep.hrv} ms</Pill> : null}
                {sleep.restingHr ? <Pill color="#F87171">FC {sleep.restingHr}</Pill> : null}
              </div>
            </div>
          </div>
        </Card>

        <div>
          <SectionTitle>Etapas desta noite</SectionTitle>
          <Card>
            <SleepStagesBar stages={sleep.stages} total={sleep.totalMinutes} />
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--color-line)] pt-3">
              <Stat label="Duração" value={formatDuration(sleep.totalMinutes)} />
              <Stat
                label="Eficiência"
                value={sleep.efficiency > 0 ? sleep.efficiency : "—"}
                unit={sleep.efficiency > 0 ? "%" : undefined}
              />
              <Stat
                label="Acordado"
                value={sleep.stages.awake > 0 ? `${sleep.stages.awake}` : "—"}
                unit={sleep.stages.awake > 0 ? "min" : undefined}
              />
            </div>
          </Card>
        </div>

        <div>
          <SectionTitle action={<span className="text-[11px] text-[var(--color-dim)]">14 noites</span>}>
            Duração por noite
          </SectionTitle>
          <Card>
            <DayBars
              data={last14.map((d) => ({
                label: weekdayShort(d.date).slice(0, 1),
                value: d.record?.sleep ? Math.round((d.record.sleep.totalMinutes / 60) * 10) / 10 : null,
              }))}
              color="#4A9EFF"
              max={Math.max(data.plan.sleepHours + 1, ...last14.map((d) => (d.record?.sleep?.totalMinutes ?? 0) / 60))}
              height={84}
            />
            <div className="mt-3 border-t border-[var(--color-line)] pt-3">
              <p className="mb-1 text-[10.5px] uppercase tracking-wide text-[var(--color-dim)]">Nota de sono</p>
              <Sparkline values={last14.map((d) => d.sleepScore)} color="#4A9EFF" height={40} />
            </div>
          </Card>
        </div>

        <div>
          <SectionTitle>Consistência</SectionTitle>
          <Card>
            <Row label="Média de duração" value={formatDuration(avgMinutes)} hint={`${withSleep.length} noites registradas`} />
            <Row
              label="Eficiência média"
              value={avgEfficiency > 0 ? `${avgEfficiency}%` : "—"}
              hint={avgEfficiency > 0 ? "tempo dormindo / tempo na cama" : "a fonte não registra fases do sono"}
            />
            <Row label="Nota média" value={`${avgScore}/100`} hint="duração, eficiência e composição" />
            <Row
              label="Noites dentro da meta"
              value={`${withSleep.filter((d) => (d.record?.sleep?.totalMinutes ?? 0) >= data.plan.sleepHours * 60).length}/${withSleep.length}`}
              hint={`meta de ${data.plan.sleepHours}h`}
              last
            />
          </Card>
        </div>

        <div>
          <SectionTitle>Últimas noites</SectionTitle>
          <Card className="p-0">
            <ul>
              {[...withSleep].reverse().slice(0, 10).map((d, i) => (
                <li
                  key={d.date}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 ${i > 0 ? "border-t border-[var(--color-line)]" : ""}`}
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium">
                      {weekdayShort(d.date)} · {d.date.slice(8)}/{d.date.slice(5, 7)}
                    </p>
                    <p className="text-[10.5px] text-[var(--color-dim)]">
                      {d.record?.sleep?.bedtime && d.record?.sleep?.wakeTime
                        ? `${formatClock(d.record.sleep.bedtime, tz)} → ${formatClock(d.record.sleep.wakeTime, tz)}`
                        : "horário não registrado"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="numeral text-[13px]">{formatDuration(d.record?.sleep?.totalMinutes ?? 0)}</p>
                    <p className="text-[10px] text-[var(--color-dim)]">nota {d.sleepScore ?? "—"}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
