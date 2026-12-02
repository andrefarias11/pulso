import Link from "next/link";
import { readDb } from "@/lib/store";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { CopyButton } from "@/components/copy-button";
import { TestarEnvio } from "@/components/testar-envio";

export const dynamic = "force-dynamic";
export const metadata = { title: "Automação gratuita" };

export default async function AtalhoPage() {
  const db = await readDb();

  const headers = await import("next/headers").then((m) => m.headers());
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  const proto = headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const endpoint = `${proto}://${host}`;

  return (
    <>
      <PageHeader
        title="Automação gratuita"
        subtitle="Atalhos lendo o Health, sem digitar nada"
        back="/conexoes"
        right={<Pill color="#34D399">grátis</Pill>}
      />

      <div className="space-y-4 px-4">
        <Card className="border-[rgba(52,211,153,0.28)]">
          <SectionTitle>Como isso funciona</SectionTitle>
          <p className="text-[11.5px] leading-relaxed text-[var(--color-muted)]">
            O app <strong className="text-[var(--color-fg)]">Atalhos</strong> do iOS tem uma ação nativa chamada{" "}
            <strong className="text-[var(--color-fg)]">Localizar Amostras de Saúde</strong>. Ela lê o Apple Health
            direto — sem app de terceiros e sem custo. O atalho soma o dia, monta o JSON e envia ao Pulso.
          </p>

          <div className="mt-3 rounded-xl bg-[var(--color-surface-2)] px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--color-muted)]">
              Antes de começar
            </p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-[var(--color-dim)]">
              Em <strong className="text-[var(--color-fg)]">Saúde → seu perfil → Apps e Serviços → Atalhos</strong>,
              ligue <em>Acesso a Dados de Saúde</em>. Sem isso, o atalho não encontra nenhuma amostra.
            </p>
          </div>
        </Card>

        <Card className="border-[rgba(56,189,248,0.28)]">
          <SectionTitle>Teste antes de montar</SectionTitle>
          <p className="mb-3 text-[11px] leading-relaxed text-[var(--color-muted)]">
            Montar o atalho leva alguns minutos. Vale confirmar que token e URL funcionam{" "}
            <strong className="text-[var(--color-fg)]">antes</strong> — o erro mais comum é token copiado errado.
          </p>
          <TestarEnvio />
        </Card>

        <Card>
          <SectionTitle>1 · Passos do dia</SectionTitle>
          <ol className="space-y-2.5">
            <Passo n={1}>
              Ação <Acao>Localizar Amostras de Saúde</Acao>, tipo{" "}
              <Acao>Contagem de Passos</Acao>, período <Acao>Hoje</Acao>.
            </Passo>
            <Passo n={2}>
              Ação <Acao>Calcular Estatísticas</Acao> → <Acao>Soma</Acao>.
            </Passo>
            <Passo n={3}>
              Ação <Acao>Definir Variável</Acao> → nome <Acao>passos</Acao>.
            </Passo>
          </ol>
        </Card>

        <Card>
          <SectionTitle>2 · FC de repouso e HRV</SectionTitle>
          <p className="mb-2.5 text-[10.5px] leading-relaxed text-[var(--color-dim)]">
            Estes dois são o coração da recuperação. Repita o padrão para cada um:
          </p>
          <ol className="space-y-2.5">
            <Passo n={1}>
              <Acao>Localizar Amostras de Saúde</Acao> → <Acao>Frequência Cardíaca de Repouso</Acao> →{" "}
              <Acao>Últimas 24 horas</Acao>.
            </Passo>
            <Passo n={2}>
              <Acao>Calcular Estatísticas</Acao> → <Acao>Média</Acao> → variável <Acao>fcRepouso</Acao>.
            </Passo>
            <Passo n={3}>
              Repita com <Acao>Variabilidade da Frequência Cardíaca</Acao> → variável <Acao>hrv</Acao>.
            </Passo>
          </ol>
        </Card>

        <Card>
          <SectionTitle>3 · Energia ativa</SectionTitle>
          <ol className="space-y-2.5">
            <Passo n={1}>
              <Acao>Localizar Amostras de Saúde</Acao> → <Acao>Energia Ativa</Acao> → <Acao>Hoje</Acao>.
            </Passo>
            <Passo n={2}>
              <Acao>Calcular Estatísticas</Acao> → <Acao>Soma</Acao> → variável <Acao>energia</Acao>.
            </Passo>
          </ol>
        </Card>

        <Card>
          <SectionTitle>4 · Sono (a parte chata)</SectionTitle>
          <p className="mb-2.5 text-[10.5px] leading-relaxed text-[var(--color-muted)]">
            O sono vem em segmentos, não em um número. O jeito mais simples é filtrar as amostras de{" "}
            <Acao>Análise de Sono</Acao> cujo valor seja <Acao>Dormindo</Acao> e somar a duração.
          </p>
          <ol className="space-y-2.5">
            <Passo n={1}>
              <Acao>Localizar Amostras de Saúde</Acao> → <Acao>Análise de Sono</Acao> → período{" "}
              <Acao>Desde ontem 18:00</Acao>.
            </Passo>
            <Passo n={2}>
              <Acao>Filtrar Amostras de Saúde</Acao> → valor <Acao>é Dormindo</Acao>.
            </Passo>
            <Passo n={3}>
              <Acao>Calcular Estatísticas</Acao> → <Acao>Soma</Acao> sobre <Acao>Duração</Acao> → variável{" "}
              <Acao>sono</Acao>.
            </Passo>
          </ol>
          <p className="mt-2 text-[10px] leading-relaxed text-[var(--color-dim)]">
            Se preferir, pule esta parte: o Pulso calcula o resto e você preenche o sono no app quando quiser, ou deixa
            que a importação do <code className="text-[var(--color-fg)]">export.xml</code> traga o histórico.
          </p>
        </Card>

        <Card>
          <SectionTitle>5 · Enviar para o Pulso</SectionTitle>
          <ol className="space-y-2.5">
            <Passo n={1}>
              Ação <Acao>Obter Conteúdo de URL</Acao>, método <Acao>POST</Acao>, URL abaixo.
            </Passo>
            <Passo n={2}>
              Em <Acao>Cabeçalhos</Acao>: <code className="text-[var(--color-fg)]">Authorization</code> ={" "}
              <code className="text-[var(--color-fg)]">Bearer SEU_TOKEN</code> (gere em Conexões).
            </Passo>
            <Passo n={3}>
              Em <Acao>Corpo da Requisição</Acao>, escolha <Acao>JSON</Acao> e monte com as variáveis.
            </Passo>
          </ol>

          <div className="mt-3 space-y-2">
            <CopyLine label="URL do envio" value={`${endpoint}/api/ingest`} />
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-dim)]">
                  Corpo (JSON)
                </p>
                <CopyButton
                  value={`{
  "steps": "passos",
  "hrv": "hrv",
  "resting_hr": "fcRepouso",
  "active_calories": "energia",
  "sleep_minutes": "sono"
}`}
                  label="copiar modelo"
                  className="px-2 py-1 text-[9.5px]"
                />
              </div>
              <pre className="overflow-x-auto rounded-xl bg-black/50 p-3 text-[10px] leading-relaxed text-[var(--color-muted)]">
{`{
  "steps": "passos",
  "hrv": "hrv",
  "resting_hr": "fcRepouso",
  "active_calories": "energia",
  "sleep_minutes": "sono"
}`}
              </pre>
              <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--color-dim)]">
                Troque cada <code className="text-[var(--color-fg)]">&quot;nome&quot;</code> pela variável
                correspondente. Pule as linhas do que não coletou — campos ausentes são preservados.
              </p>
            </div>
          </div>
        </Card>

        <Card>
          <SectionTitle>6 · Rodar sozinho todo dia</SectionTitle>
          <ol className="space-y-2.5">
            <Passo n={1}>
              Abra <Acao>Atalhos</Acao> → aba <Acao>Automação</Acao> → <Acao>+</Acao>.
            </Passo>
            <Passo n={2}>
              Escolha <Acao>Hora do Dia</Acao>, defina <Acao>07:30</Acao> e <Acao>Diariamente</Acao>.
            </Passo>
            <Passo n={3}>
              Selecione <Acao>Executar Atalho</Acao> e escolha o seu atalho do Pulso.
            </Passo>
            <Passo n={4}>
              <strong className="text-[var(--color-fg)]">Desligue</strong> &quot;Perguntar Antes de Executar&quot;. É
              isso que faz rodar sem você tocar em nada.
            </Passo>
          </ol>
        </Card>

        <Card>
          <SectionTitle>Quanto custa cada caminho</SectionTitle>
          <div className="space-y-2">
            <Caminho
              titulo="Atalhos nativo"
              preco="Grátis"
              cor="#34D399"
              texto="Lê o Health direto. Mais ações para montar, mas zero custo e nenhum app extra."
              atual
            />
            <Caminho
              titulo="Health Auto Export · Basic"
              preco="US$ 2,99 único"
              cor="#38BDF8"
              texto="Exporta pelo Atalhos (o app faz a leitura, o atalho envia). Menos montagem."
            />
            <Caminho
              titulo="Health Auto Export · Premium"
              preco="US$ 6,99/ano ou 24,99 vitalício"
              cor="#FBBF24"
              texto="Automação completa: envia sozinho a cada hora, sem atalho. É o caminho da seção 2."
            />
          </div>
          <p className="mt-2.5 text-[10px] leading-relaxed text-[var(--color-dim)]">
            Preços de referência da App Store americana. O plano gratuito do Health Auto Export serve por 7 dias;
            depois disso a exportação exige um dos planos pagos.
          </p>
        </Card>

        <Card>
          <SectionTitle>Limites honestos</SectionTitle>
          <div className="space-y-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
            <p>
              <strong className="text-[var(--color-fg)]">O iPhone precisa estar desbloqueado</strong> quando o atalho
              rodar — o iOS não libera leitura de saúde com a tela bloqueada.
            </p>
            <p>
              <strong className="text-[var(--color-fg)]">A hora não é garantida.</strong> Automações de horário podem
              atrasar se o aparelho estiver dormindo ou em Modo de Pouca Energia.
            </p>
            <p>
              <strong className="text-[var(--color-fg)]">Confira se está funcionando</strong> em{" "}
              <Link href="/conexoes" className="text-[var(--color-sleep)] underline decoration-[var(--color-line-strong)] underline-offset-2">
                Conexões
              </Link>{" "}
              — o card de sincronização mostra o último envio de cada fonte.
            </p>
          </div>
        </Card>

        <p className="px-1 pb-2 text-[10px] leading-relaxed text-[var(--color-dim)]">
          O <Link href="/importar" className="underline decoration-[var(--color-line-strong)] underline-offset-2">export.xml</Link>{" "}
          é só para o histórico inicial. A partir daí, um atalho como este mantém tudo atualizado sem você exportar de
          novo.
        </p>
      </div>
    </>
  );
}

function Passo({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-3)] text-[9.5px] font-bold text-[var(--color-muted)]">
        {n}
      </span>
      <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">{children}</p>
    </li>
  );
}

function Acao({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded bg-[var(--color-surface-3)] px-1 py-0.5 text-[10px] font-medium text-[var(--color-fg)]">
      {children}
    </span>
  );
}

function CopyLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--color-surface-2)] px-2.5 py-2">
      <div className="min-w-0">
        <p className="text-[9px] uppercase tracking-[0.08em] text-[var(--color-dim)]">{label}</p>
        <p className="truncate font-mono text-[10.5px] text-[var(--color-fg)]">{value}</p>
      </div>
      <CopyButton value={value} label="copiar" className="shrink-0 px-2 py-1 text-[9.5px]" />
    </div>
  );
}

function Caminho({
  titulo,
  preco,
  texto,
  cor,
  atual,
}: {
  titulo: string;
  preco: string;
  texto: string;
  cor: string;
  atual?: boolean;
}) {
  return (
    <div
      className="rounded-xl border px-3 py-2.5"
      style={{
        borderColor: atual ? `${cor}55` : "var(--color-line)",
        background: atual ? `${cor}0f` : "var(--color-surface-2)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11.5px] font-semibold">{titulo}</p>
        <span className="shrink-0 text-[9.5px] font-bold" style={{ color: cor }}>
          {preco}
        </span>
      </div>
      <p className="mt-1 text-[10px] leading-relaxed text-[var(--color-muted)]">{texto}</p>
    </div>
  );
}
