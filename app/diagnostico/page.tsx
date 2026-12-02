import { diagnoseStorage } from "@/lib/store";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Diagnóstico" };

const MODE_LABEL = {
  redis: { label: "Upstash Redis", color: "#34D399" },
  file: { label: "Arquivo local", color: "#38BDF8" },
  memory: { label: "Memória temporária", color: "#F87171" },
} as const;

export default async function DiagnosticoPage() {
  const diag = await diagnoseStorage();
  const mode = MODE_LABEL[diag.mode];
  const ok = diag.ok;

  return (
    <>
      <PageHeader title="Diagnóstico" subtitle="A persistência está funcionando?" back="/conexoes" />

      <div className="space-y-4 px-4">
        <Card className={ok ? "border-[rgba(52,211,153,0.3)]" : "border-[rgba(248,113,113,0.3)]"}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">Modo de armazenamento</p>
              <p className="mt-1 text-[17px] font-semibold" style={{ color: mode.color }}>
                {mode.label}
              </p>
            </div>
            <Pill color={ok ? "#34D399" : "#F87171"}>{ok ? "funcionando" : "atenção"}</Pill>
          </div>

          <div className="mt-3 space-y-2">
            {diag.checks.map((check) => (
              <div
                key={check.name}
                className="flex items-start gap-2.5 rounded-xl bg-[var(--color-surface-2)] px-3 py-2.5"
              >
                <span
                  className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold"
                  style={{
                    background: check.ok ? "rgba(52,211,153,0.18)" : "rgba(248,113,113,0.18)",
                    color: check.ok ? "#34D399" : "#F87171",
                  }}
                >
                  {check.ok ? "✓" : "!"}
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-medium">{check.name}</p>
                  <p className="mt-0.5 break-words text-[10.5px] leading-relaxed text-[var(--color-muted)]">
                    {check.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {diag.recommendation ? (
          <Card className="border-[rgba(251,191,36,0.3)]">
            <SectionTitle>O que fazer</SectionTitle>
            <p className="text-[11.5px] leading-relaxed text-[var(--color-muted)]">{diag.recommendation}</p>
          </Card>
        ) : null}

        <Card>
          <SectionTitle>Variáveis de ambiente</SectionTitle>
          <p className="mb-2.5 text-[10.5px] leading-relaxed text-[var(--color-dim)]">
            Só os nomes — nenhum valor é exibido.
          </p>

          <div className="space-y-1.5">
            {diag.envPresent.length === 0 ? (
              <p className="text-[11px] text-[var(--color-muted)]">Nenhuma variável de Redis encontrada.</p>
            ) : (
              diag.envPresent.map((name) => (
                <EnvRow key={name} name={name} state="ok" note="definida" />
              ))
            )}

            {diag.envUnsupported.map((name) => (
              <EnvRow key={name} name={name} state="warn" note="TCP — o Pulso usa REST" />
            ))}

            {diag.mode !== "redis"
              ? diag.envMissing
                  .filter((name) => name.startsWith("KV_REST"))
                  .map((name) => <EnvRow key={name} name={name} state="missing" note="ausente" />)
              : null}
          </div>
        </Card>

        <Card>
          <SectionTitle>Como conectar o Upstash</SectionTitle>
          <ol className="space-y-2.5">
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-3)] text-[9.5px] font-bold text-[var(--color-muted)]">
                1
              </span>
              <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
                No painel da Vercel, abra o projeto → <strong className="text-[var(--color-fg)]">Storage</strong> →
                <strong className="text-[var(--color-fg)]"> Create Database</strong> → escolha{" "}
                <strong className="text-[var(--color-fg)]">Upstash Redis</strong> (o plano gratuito basta).
              </p>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-3)] text-[9.5px] font-bold text-[var(--color-muted)]">
                2
              </span>
              <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
                Clique em <strong className="text-[var(--color-fg)]">Connect Project</strong> e selecione este projeto.
                A Vercel injeta as variáveis sozinha.
              </p>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-3)] text-[9.5px] font-bold text-[var(--color-muted)]">
                3
              </span>
              <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
                Faça um <strong className="text-[var(--color-fg)]">Redeploy</strong>. Variáveis novas só valem em
                deploys novos.
              </p>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-3)] text-[9.5px] font-bold text-[var(--color-muted)]">
                4
              </span>
              <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
                Volte aqui e recarregue. Tudo deve ficar verde.
              </p>
            </li>
          </ol>
        </Card>
      </div>
    </>
  );
}

function EnvRow({
  name,
  state,
  note,
}: {
  name: string;
  state: "ok" | "warn" | "missing";
  note: string;
}) {
  const color = state === "ok" ? "#34D399" : state === "warn" ? "#FBBF24" : "#8B929C";

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--color-surface-2)] px-2.5 py-1.5">
      <code className="truncate font-mono text-[10.5px] text-[var(--color-fg)]">{name}</code>
      <span className="shrink-0 text-[9.5px] font-semibold" style={{ color }}>
        {note}
      </span>
    </div>
  );
}
