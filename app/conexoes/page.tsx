import Link from "next/link";
import { PageHeader, Card, SectionTitle, Row, Pill, Divider } from "@/components/ui";
import { readDb, storageDescription, storageMode } from "@/lib/store";
import { CopyButton } from "@/components/copy-button";
import { CsvSection, DataControls, TokenSection } from "@/components/connections";
import { SyncStatusCard } from "@/components/sync-status";

export const dynamic = "force-dynamic";
export const metadata = { title: "Conexões" };

export default async function ConexoesPage() {
  const db = await readDb();
  const mode = storageMode();
  const lastDay = Object.values(db.days).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
  const hasToken = db.tokens.length > 0;

  const headers = await import("next/headers").then((m) => m.headers());
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  const proto = headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const endpoint = `${proto}://${host}`;

  return (
    <>
      <PageHeader title="Conexões" subtitle="De onde vêm os seus dados" back="/" />

      <div className="space-y-4 px-4">
        {/* Fonte + saúde da sincronização */}
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">Fonte principal</p>
              <p className="mt-1 text-[15px] font-semibold">{db.settings.device}</p>
              <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                {lastDay
                  ? `Último registro em ${new Date(lastDay.updatedAt).toLocaleString("pt-BR", { timeZone: db.settings.timezone })}`
                  : "Nenhum dado recebido ainda"}
              </p>
            </div>
            <Pill color={mode === "redis" ? "#34D399" : mode === "file" ? "#38BDF8" : "#FBBF24"}>
              {mode === "redis" ? "nuvem" : mode === "file" ? "local" : "memória"}
            </Pill>
          </div>

          {mode === "memory" && (
            <p className="mt-3 rounded-xl bg-[rgba(251,191,36,0.08)] px-3 py-2 text-[10.5px] leading-relaxed text-[var(--color-warn)]">
              Na Vercel o disco é somente leitura. Conecte um Upstash Redis em Storage → Marketplace e defina{" "}
              <code className="text-[var(--color-fg)]">KV_REST_API_URL</code> e{" "}
              <code className="text-[var(--color-fg)]">KV_REST_API_TOKEN</code> para os dados persistirem.
            </p>
          )}
        </Card>

        <SyncStatusCard sync={db.sync} storage={storageDescription()} />

        {mode !== "redis" ? (
          <Link
            href="/diagnostico"
            className="press flex items-center gap-2.5 rounded-xl border border-[rgba(248,113,113,0.35)] bg-[rgba(248,113,113,0.08)] px-3 py-2.5"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[rgba(248,113,113,0.2)] text-[11px] font-bold text-[var(--color-alert)]">
              !
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-semibold text-[var(--color-alert)]">
                Dados não estão sendo salvos
              </p>
              <p className="text-[10.5px] text-[var(--color-muted)]">
                O Upstash não está ativo · toque para diagnosticar
              </p>
            </div>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
              <path d="M9 6l6 6-6 6" stroke="var(--color-alert)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        ) : (
          <Link
            href="/diagnostico"
            className="press flex items-center justify-between rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-2.5"
          >
            <p className="text-[11.5px] text-[var(--color-muted)]">Testar a conexão com o banco</p>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M9 6l6 6-6 6" stroke="var(--color-dim)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        )}

        {/* Caminho automático: Apple Health */}
        <Card className="border-[rgba(52,211,153,0.28)]">
          <div className="flex items-start justify-between gap-2">
            <SectionTitle>1 · Automático (recomendado)</SectionTitle>
            <Pill color="#34D399">sem digitar nada</Pill>
          </div>

          <p className="text-[11.5px] leading-relaxed text-[var(--color-muted)]">
            O Mi Fitness escreve no <strong className="text-[var(--color-fg)]">Apple Health</strong>. O app{" "}
            <strong className="text-[var(--color-fg)]">Health Auto Export</strong> lê o Health e envia o JSON para o
            Pulso a cada N minutos. Você configura uma vez e nunca mais mexe.
          </p>

          <div className="mt-3 space-y-2.5">
            <Route
              n="1"
              title="Instale o Health Auto Export"
              tag="App Store"
              color="#34D399"
              body="Gratuito para configurar. Ao abrir, permita o acesso às métricas que quer exportar (passos, sono, HRV, FC de repouso, energia ativa)."
            />
            <Route
              n="2"
              title="Crie uma automação REST API"
              tag="Export → Automated"
              color="#34D399"
              body={`Tipo: REST API. URL: ${endpoint}/api/health. Cabeçalho Authorization = Bearer <seu token>. Formato JSON. Frequência: a cada 1 hora.`}
            />
            <Route
              n="3"
              title="Repita para treinos"
              tag="2ª automação"
              color="#34D399"
              body="O app exporta um tipo de dado por automação. Crie uma segunda automação com Data Type = Workouts, mesma URL e mesmo token."
            />
            <Route
              n="4"
              title="Rode o upload manual"
              tag="Manual Upload"
              color="#34D399"
              body="Em cada automação, use Manual Upload com um intervalo de datas para trazer o histórico de uma vez."
            />
          </div>

          <div className="mt-3 rounded-xl bg-[var(--color-surface-2)] px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--color-muted)]">
              Cole isto na automação
            </p>
            <div className="mt-1.5 space-y-1.5">
              <CopyLine label="URL" value={`${endpoint}/api/health`} />
              <CopyLine label="Método" value="POST" />
              <CopyLine label="Cabeçalho" value="Authorization: Bearer SEU_TOKEN" />
              <CopyLine label="Formato" value="JSON" />
            </div>
          </div>

          <p className="mt-2 text-[10px] leading-relaxed text-[var(--color-dim)]">
            O iPhone precisa estar desbloqueado quando o app lê o Health, e o iOS não garante a hora exata das execuções
            em segundo plano. Na prática: os dados chegam algumas vezes por dia, sem você fazer nada.
          </p>
        </Card>

        {/* Caminhos manuais */}
        <Card>
          <SectionTitle>Outros caminhos</SectionTitle>
          <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
            A Xiaomi não publica API para o Mi Fitness e no iPhone não existe Health Connect. Além do Apple Health,
            restam estas opções:
          </p>

          <div className="mt-3 space-y-2.5">
            <Route
              n="2"
              title="Atalho do iOS"
              tag="manual"
              color="#38BDF8"
              body="Um Atalho pergunta os números do dia e envia para /api/ingest. Útil para o que o Health não tem, como zonas de FC."
            />
            <Route
              n="3"
              title="CSV do Mi Fitness"
              tag="histórico"
              color="#38BDF8"
              body="Exportação da conta Xiaomi, recebida como ZIP com CSVs. Bom para semear meses de histórico."
            />
            <Route
              n="4"
              title="Ponte via Android"
              tag="automático"
              color="#FBBF24"
              body="Gadgetbridge pareia o Redmi Watch 5 direto e exporta tudo; um script envia ao Pulso. Também há a nuvem da Xiaomi, mas é API não oficial."
            />
          </div>
        </Card>

        {/* Tokens */}
        <div>
          <SectionTitle>2 · Tokens de envio</SectionTitle>
          <Card className="space-y-3">
            <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
              O token é a senha do seu Atalho. Guardamos só o hash — se o banco vazar, ninguém reconstrói o token.
            </p>
            <TokenSection tokens={db.tokens} />
          </Card>
        </div>

        {/* Atalho */}
        <div>
          <SectionTitle>3 · Atalho do iOS (manual)</SectionTitle>
          <Card>
            <ol className="space-y-3">
              <Step n={1} title="Gere um token acima" />
              <Step n={2} title="Atalhos → novo atalho">
                Adicione <strong className="text-[var(--color-fg)]">Pedir entrada</strong> para cada número do dia (sono,
                HRV, FC de repouso, passos).
              </Step>
              <Step n={3} title="Obter conteúdo de URL">
                Método <code className="text-[var(--color-fg)]">POST</code> para{" "}
                <code className="break-all text-[var(--color-fg)]">https://SEU-APP.vercel.app/api/ingest</code>
              </Step>
              <Step n={4} title="Cabeçalho e corpo">
                Cabeçalho <code className="text-[var(--color-fg)]">Authorization: Bearer SEU_TOKEN</code>; corpo em JSON,
                montado com as variáveis das perguntas.
              </Step>
              <Step n={5} title="Automação diária">
                Automação → Hora do dia (07:30) → rodar o atalho, com “Perguntar antes de executar” desligado.
              </Step>
            </ol>

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-muted)]">
                  Corpo do envio
                </p>
                <CopyButton
                  value={`{
  "steps": 8200,
  "sleep_minutes": 445,
  "deep_sleep_minutes": 88,
  "rem_sleep_minutes": 96,
  "hrv": 62,
  "resting_hr": 54,
  "z1": 12, "z2": 25, "z3": 18, "z4": 6, "z5": 0
}`}
                />
              </div>
              <pre className="overflow-x-auto rounded-xl bg-black/50 p-3 text-[10px] leading-relaxed text-[var(--color-muted)]">
{`{
  "steps": 8200,
  "sleep_minutes": 445,
  "deep_sleep_minutes": 88,
  "rem_sleep_minutes": 96,
  "hrv": 62,
  "resting_hr": 54,
  "z1": 12, "z2": 25, "z3": 18, "z4": 6, "z5": 0
}`}
              </pre>
              <p className="mt-2 text-[10px] leading-relaxed text-[var(--color-dim)]">
                Envie só o que você tiver: campos ausentes são preservados. A data é preenchida com “hoje” no seu fuso.
              </p>
            </div>
          </Card>
        </div>

        {/* Importar export.xml */}
        <div>
          <SectionTitle>1.5 · Importar export.xml (histórico completo)</SectionTitle>
          <Card className="space-y-3 border-[rgba(52,211,153,0.22)]">
            <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
              O arquivo que o próprio iPhone gera em Saúde → Exportar Todos os Dados. Traz{" "}
              <strong className="text-[var(--color-fg)]">anos de histórico</strong> de uma vez: passos, energia, FC,
              sono e treinos. É o jeito mais rápido de começar.
            </p>
            <Link href="/importar" className="btn btn-primary w-full text-[13px]">
              Importar export.xml
            </Link>
          </Card>
        </div>

        {/* CSV */}
        <div>
          <SectionTitle>4 · Importar CSV</SectionTitle>
          <Card className="space-y-3">
            <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
              Aceita exportações do Mi Fitness, Xiaomi Home, Google Fit e planilhas próprias. O importador reconhece
              colunas em português e inglês —{" "}
              <code className="text-[var(--color-fg)]">data</code>,{" "}
              <code className="text-[var(--color-fg)]">passos</code>,{" "}
              <code className="text-[var(--color-fg)]">hrv</code>, <code className="text-[var(--color-fg)]">sleep_minutes</code>.
            </p>
            <CsvSection />
          </Card>
        </div>

        {/* API */}
        <div>
          <SectionTitle>API</SectionTitle>
          <Card className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <code className="text-[11.5px] text-[var(--color-fg)]">POST /api/ingest</code>
              <CopyButton
                label="Copiar cURL"
                value={`curl -X POST https://SEU-APP.vercel.app/api/ingest \\
  -H "Authorization: Bearer SEU_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"steps":8200,"hrv":62,"resting_hr":54,"sleep_minutes":445}'`}
              />
            </div>
            <pre className="overflow-x-auto rounded-xl bg-black/50 p-3 text-[10px] leading-relaxed text-[var(--color-muted)]">
{`curl -X POST https://SEU-APP.vercel.app/api/ingest \\
  -H "Authorization: Bearer SEU_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"steps":8200,"hrv":62,"resting_hr":54,"sleep_minutes":445}'`}
            </pre>
            <Divider />
            <Row label="GET /api/export" value="backup .json" hint="baixa todo o banco" last />
          </Card>
        </div>

        {/* Dados */}
        <div>
          <SectionTitle>Dados</SectionTitle>
          <Card>
            <DataControls seeded={db.seeded} />
          </Card>
        </div>

        <p className="px-1 pb-2 text-[10px] leading-relaxed text-[var(--color-dim)]">
          O Pulso roda sem login: quem tiver a URL e um token consegue enviar dados. Não compartilhe o token e, se for
          usar em produção, considere proteger a URL com Vercel Password Protection.
          {hasToken ? "" : " Crie seu primeiro token acima para liberar os envios."}
        </p>
      </div>
    </>
  );
}

function Route({
  n,
  title,
  tag,
  body,
  color,
}: {
  n: string;
  title: string;
  tag: string;
  body: string;
  color: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-2)] p-3">
      <div className="flex items-center gap-2">
        <span
          className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold"
          style={{ background: `${color}22`, color }}
        >
          {n}
        </span>
        <p className="text-[12px] font-semibold">{title}</p>
        <span className="ml-auto text-[8.5px] uppercase tracking-[0.08em]" style={{ color }}>
          {tag}
        </span>
      </div>
      <p className="mt-1.5 text-[10.5px] leading-relaxed text-[var(--color-muted)]">{body}</p>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-3)] text-[9.5px] font-bold text-[var(--color-muted)]">
        {n}
      </span>
      <div className="min-w-0">
        <p className="text-[12px] font-medium">{title}</p>
        {children ? <p className="mt-0.5 text-[10.5px] leading-relaxed text-[var(--color-muted)]">{children}</p> : null}
      </div>
    </li>
  );
}

/** Linha de configuração com botão de copiar. */
function CopyLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-[9px] uppercase tracking-[0.08em] text-[var(--color-dim)]">{label}</p>
        <p className="truncate font-mono text-[10.5px] text-[var(--color-fg)]">{value}</p>
      </div>
      <CopyButton value={value} label="copiar" className="shrink-0 px-2 py-1 text-[9.5px]" />
    </div>
  );
}
