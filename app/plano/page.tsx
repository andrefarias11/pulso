import { getDashboard } from "@/lib/data";
import { readDb } from "@/lib/store";
import { formatDuration } from "@/lib/date";
import { Card, PageHeader, Pill, Row, SectionTitle } from "@/components/ui";
import { Meter } from "@/components/ring";
import { PlanForm, SettingsForm } from "@/components/forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plano" };

export default async function PlanoPage() {
  const db = await readDb();
  const data = getDashboard(db);
  const p = data.planProgress;

  return (
    <>
      <PageHeader
        title="Meu plano"
        subtitle="Metas semanais que guiam o painel"
        right={<Pill color="#34D399">{p.overall}%</Pill>}
      />

      <div className="space-y-4 px-4">
        <Card className="rise">
          <div className="flex items-end justify-between">
            <div>
              <p className="eyebrow">Plano personalizado</p>
              <p className="numeral mt-1 text-[30px] leading-none">{p.overall}%</p>
              <p className="mt-1 text-[11px] text-[var(--color-muted)]">cumprido na semana atual</p>
            </div>
            <svg width="52" height="30" viewBox="0 0 52 30" fill="none" aria-hidden>
              <path d="M2 26 14 16l8 5 8-11 8 6 10-9" stroke="#34D399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="mt-3">
            <Meter value={p.overall} color="#34D399" />
          </div>
        </Card>

        <Card className="space-y-3.5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[12.5px]">Passos por dia</p>
              <p className="numeral text-[12px] text-[var(--color-muted)]">
                {p.steps.value.toLocaleString("pt-BR")} / {p.steps.goal.toLocaleString("pt-BR")}
              </p>
            </div>
            <Meter value={p.steps.pct} color="#38BDF8" />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[12.5px]">Sono por noite</p>
              <p className="numeral text-[12px] text-[var(--color-muted)]">
                {formatDuration(p.sleep.value)} / {data.plan.sleepHours}h
              </p>
            </div>
            <Meter value={p.sleep.pct} color="#4A9EFF" />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[12.5px]">Zonas de FC na semana</p>
              <p className="numeral text-[12px] text-[var(--color-muted)]">
                {p.hrZones.value} / {p.hrZones.goal} min
              </p>
            </div>
            <Meter value={p.hrZones.pct} color="#FBBF24" />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[12.5px]">Treinos de força</p>
              <p className="numeral text-[12px] text-[var(--color-muted)]">
                {p.strength.value} / {p.strength.goal}
              </p>
            </div>
            <Meter value={p.strength.pct} color="#A78BFA" />
          </div>
        </Card>

        <div>
          <SectionTitle>Ajustar metas</SectionTitle>
          <PlanForm plan={data.plan} />
        </div>

        <div>
          <SectionTitle>Resumo dos 30 dias</SectionTitle>
          <Card>
            <Row label="Passos" value={data.totals.stepsMonth.toLocaleString("pt-BR")} hint="soma dos últimos 30 dias" />
            <Row label="Sono médio" value={formatDuration(data.totals.sleepWeekAvg)} hint="média da semana" />
            <Row label="Minutos em zonas" value={`${data.totals.hrZoneMinutesWeek} min`} hint="semana atual" />
            <Row label="Treinos" value={data.totals.activitiesMonth} hint="últimos 30 dias" />
            <Row label="Distância" value={`${data.totals.distanceMonth} km`} hint="últimos 30 dias" />
            <Row label="Calorias em treino" value={data.totals.caloriesMonth.toLocaleString("pt-BR")} hint="kcal" last />
          </Card>
        </div>

        <div>
          <SectionTitle>Seus dados</SectionTitle>
          <SettingsForm settings={data.settings} />
          <p className="mt-2 px-1 text-[10.5px] leading-relaxed text-[var(--color-dim)]">
            A FC máxima é usada para calcular as zonas. Se você não informar, estimamos com a fórmula de Tanaka
            (208 − 0,7 × idade).
          </p>
        </div>
      </div>
    </>
  );
}
