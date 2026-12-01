import Link from "next/link";
import { getDashboard } from "@/lib/data";
import { readDb } from "@/lib/store";
import { formatClock, weekdayShort } from "@/lib/date";
import { strainBand, sumZones } from "@/lib/metrics";
import { ActivityIcon } from "@/components/activity-icon";
import { Card, EmptyState, PageHeader, Pill, Row, SectionTitle } from "@/components/ui";
import { ZoneBars, DayBars } from "@/components/charts";
import { DeleteActivityButton } from "@/components/forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Treinos" };

export default async function TreinosPage() {
  const db = await readDb();
  const data = getDashboard(db);
  const tz = data.settings.timezone;

  const weekZones = data.week.reduce(
    (acc, d) => {
      const z = d.record?.strain?.hrZoneMinutes;
      if (!z) return acc;
      return {
        z1: acc.z1 + z.z1,
        z2: acc.z2 + z.z2,
        z3: acc.z3 + z.z3,
        z4: acc.z4 + z.z4,
        z5: acc.z5 + z.z5,
      };
    },
    { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 },
  );

  const activities = [...db.activities].sort((a, b) => (a.start < b.start ? 1 : -1)).slice(0, 30);
  const totalStrain = Math.round(data.week.reduce((a, d) => a + d.strainScore, 0) * 10) / 10;
  const last14 = data.month.slice(-14);

  return (
    <>
      <PageHeader
        title="Treinos"
        subtitle={`${data.totals.activitiesMonth} treinos nos últimos 30 dias`}
        right={
          <Link
            href="/treinos/novo"
            className="press flex h-9 items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 text-[12px] font-semibold"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            Novo
          </Link>
        }
      />

      <div className="space-y-4 px-4">
        <div className="grid grid-cols-3 gap-2.5">
          <Card className="p-3">
            <p className="eyebrow text-[9.5px]">Esforço 7d</p>
            <p className="numeral mt-1 text-[20px] leading-none text-[var(--color-strain)]">{totalStrain}</p>
            <p className="mt-1 text-[9.5px] text-[var(--color-dim)]">de 21/dia</p>
          </Card>
          <Card className="p-3">
            <p className="eyebrow text-[9.5px]">Zonas 7d</p>
            <p className="numeral mt-1 text-[20px] leading-none">{sumZones(weekZones)}</p>
            <p className="mt-1 text-[9.5px] text-[var(--color-dim)]">minutos</p>
          </Card>
          <Card className="p-3">
            <p className="eyebrow text-[9.5px]">Distância</p>
            <p className="numeral mt-1 text-[20px] leading-none">{data.totals.distanceMonth}</p>
            <p className="mt-1 text-[9.5px] text-[var(--color-dim)]">km em 30d</p>
          </Card>
        </div>

        <div>
          <SectionTitle>Esforço por dia</SectionTitle>
          <Card>
            <DayBars
              data={last14.map((d) => ({
                label: weekdayShort(d.date).slice(0, 1),
                value: d.strainScore,
                highlight: d.strainScore > 0,
              }))}
              color="#38BDF8"
              max={21}
              height={78}
            />
            <p className="mt-2 text-[10.5px] text-[var(--color-dim)]">
              Escala de 0 a 21 · {strainBand(data.day.strainScore).label} hoje
            </p>
          </Card>
        </div>

        <div>
          <SectionTitle>Zonas de FC da semana</SectionTitle>
          <Card>
            <ZoneBars zones={weekZones} maxHr={data.maxHr} />
            <div className="mt-3 border-t border-[var(--color-line)] pt-2.5">
              <Row
                label="Meta semanal"
                value={`${sumZones(weekZones)} / ${data.plan.hrZoneMinutes} min`}
                hint="ajustável na aba Plano"
                last
              />
            </div>
          </Card>
        </div>

        <div>
          <SectionTitle>Histórico</SectionTitle>
          {activities.length === 0 ? (
            <EmptyState
              title="Nenhum treino ainda"
              body="Adicione treinos manualmente ou envie pelo Atalho do iOS com o campo activities."
              action={
                <Link href="/treinos/novo" className="btn btn-primary w-full">
                  Adicionar treino
                </Link>
              }
            />
          ) : (
            <Card className="p-0">
              <ul>
                {activities.map((activity, index) => {
                  const band = strainBand(activity.strain);
                  return (
                    <li
                      key={activity.id}
                      className={`flex items-center gap-3 px-4 py-3 ${index > 0 ? "border-t border-[var(--color-line)]" : ""}`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-surface-2)] text-[var(--color-sleep)]">
                        <ActivityIcon type={activity.type} size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-[13px] font-medium">{activity.label}</p>
                          <Pill color={band.color}>{band.label}</Pill>
                        </div>
                        <p className="tabular mt-0.5 text-[10.5px] text-[var(--color-dim)]">
                          {weekdayShort(activity.date)} {activity.date.slice(8)}/{activity.date.slice(5, 7)} ·{" "}
                          {formatClock(activity.start, tz)} · {activity.durationMinutes} min · {activity.avgHr} bpm
                          {activity.distanceKm ? ` · ${activity.distanceKm} km` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="numeral text-[13px]" style={{ color: band.color }}>
                          {activity.strain.toFixed(1)}
                        </p>
                        <DeleteActivityButton id={activity.id} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
