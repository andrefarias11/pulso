import { todayInTz } from "@/lib/date";
import { readDb } from "@/lib/store";
import { PageHeader } from "@/components/ui";
import { ActivityForm } from "@/components/forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Novo treino" };

export default async function NovoTreinoPage() {
  const db = await readDb();
  const today = todayInTz(db.settings.timezone);

  return (
    <>
      <PageHeader title="Novo treino" subtitle="Registre o que o relógio mediu" back="/treinos" />
      <div className="px-4">
        <ActivityForm date={today} />
        <p className="mt-4 px-1 text-[11px] leading-relaxed text-[var(--color-dim)]">
          O esforço do treino é estimado pela FC média em relação à sua FC de reserva e à duração. Se você enviar as
          zonas de FC junto (pela API ou CSV), o cálculo usa as zonas reais.
        </p>
      </div>
    </>
  );
}
