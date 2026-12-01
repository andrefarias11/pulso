import { todayInTz } from "@/lib/date";
import { readDb } from "@/lib/store";
import { PageHeader } from "@/components/ui";
import { DayForm } from "@/components/forms";

export const dynamic = "force-dynamic";

export default async function RegistrarPage() {
  const db = await readDb();
  const today = todayInTz(db.settings.timezone);

  return (
    <>
      <PageHeader
        title="Registrar o dia"
        subtitle="Preencha o que o relógio mostrou hoje"
        back="/"
      />
      <div className="px-4">
        <p className="mb-4 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--color-muted)]">
          No Mi Fitness, abra <strong className="text-[var(--color-fg)]">Sono</strong> e{" "}
          <strong className="text-[var(--color-fg)]">Saúde</strong> para ver HRV, FC de repouso e minutos por zona. Leva
          cerca de um minuto por dia.
        </p>
        <DayForm date={today} />
      </div>
    </>
  );
}
