import Link from "next/link";
import { getDashboard } from "@/lib/data";
import { readDb } from "@/lib/store";
import { todayInTz, weekdayShort } from "@/lib/date";
import { Card, EmptyState, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { JournalForm } from "@/components/forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Diário" };

const MOOD_EMOJI = ["😖", "🙁", "😐", "🙂", "😄"];

export default async function DiarioPage() {
  const db = await readDb();
  const data = getDashboard(db);
  const today = todayInTz(data.settings.timezone);
  const current = db.journal[today] ?? null;

  const entries = Object.values(db.journal)
    .filter((e) => e.date !== today)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 20);

  return (
    <>
      <PageHeader
        title="Diário"
        subtitle="O contexto que o relógio não captura"
        back="/"
        right={<Pill color="#34D399">{data.journalStreak} dia(s)</Pill>}
      />

      <div className="space-y-4 px-4">
        <JournalForm
          date={today}
          note={current?.note ?? ""}
          mood={current?.mood ?? null}
          tags={current?.tags ?? []}
        />

        <div>
          <SectionTitle>Registros anteriores</SectionTitle>
          {entries.length === 0 ? (
            <EmptyState
              title="Nada por aqui ainda"
              body="Anotar sono, treino e estresse ajuda a explicar por que a recuperação sobe ou desce."
            />
          ) : (
            <div className="space-y-2.5">
              {entries.map((entry) => (
                <Card key={entry.date} className="p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] font-semibold">
                      {weekdayShort(entry.date)} · {entry.date.slice(8)}/{entry.date.slice(5, 7)}
                    </p>
                    <span className="text-[15px]">{entry.mood ? MOOD_EMOJI[entry.mood - 1] : "·"}</span>
                  </div>
                  {entry.note ? (
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--color-muted)]">{entry.note}</p>
                  ) : null}
                  {entry.tags.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {entry.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-[var(--color-surface-3)] px-2 py-0.5 text-[9.5px] uppercase tracking-wide text-[var(--color-muted)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </Card>
              ))}
            </div>
          )}
        </div>

        <Link
          href="/conexoes"
          className="block px-1 pb-2 text-center text-[11px] text-[var(--color-dim)] underline decoration-[var(--color-line-strong)] underline-offset-4"
        >
          Enviar anotações pelo Atalho do iOS
        </Link>
      </div>
    </>
  );
}
