import Link from "next/link";
import { readDb } from "@/lib/store";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { AppleXmlImport } from "@/components/apple-import";

export const dynamic = "force-dynamic";
export const metadata = { title: "Importar export.xml" };

export default async function ImportarPage() {
  const db = await readDb();
  const days = Object.keys(db.days).length;

  return (
    <>
      <PageHeader
        title="Importar histórico"
        subtitle="Do arquivo export.xml do Apple Health"
        back="/conexoes"
        right={days > 0 ? <Pill color="#34D399">{days} dia(s)</Pill> : undefined}
      />

      <div className="space-y-4 px-4">
        <Card className="border-[rgba(52,211,153,0.28)]">
          <SectionTitle>Isto é uma vez só</SectionTitle>
          <p className="text-[11.5px] leading-relaxed text-[var(--color-muted)]">
            A importação serve para trazer o <strong className="text-[var(--color-fg)]">histórico que já existe</strong>.
            Depois disso você não precisa exportar de novo: a automação diária mantém o Pulso atualizado sozinha.
          </p>
          <Link href="/atalho" className="btn btn-primary mt-3 w-full text-[13px]">
            Configurar a automação diária
          </Link>
        </Card>

        <Card>
          <SectionTitle>Como pegar o arquivo</SectionTitle>
          <ol className="space-y-2.5">
            <Passo n={1}>
              No iPhone, abra <strong className="text-[var(--color-fg)]">Saúde</strong> → toque na sua foto no canto
              superior direito.
            </Passo>
            <Passo n={2}>
              Role até o fim e toque em{" "}
              <strong className="text-[var(--color-fg)]">Exportar Todos os Dados de Saúde</strong>.
            </Passo>
            <Passo n={3}>
              Confirme. O iOS monta um ZIP (pode levar alguns minutos em históricos longos) e abre o compartilhamento.
            </Passo>
            <Passo n={4}>
              Salve em Arquivos, descompacte e localize{" "}
              <code className="text-[var(--color-fg)]">export.xml</code>.
            </Passo>
            <Passo n={5}>
              Volte aqui e selecione esse arquivo.{" "}
              <strong className="text-[var(--color-fg)]">Não use o export_cda.xml</strong> — é outro formato.
            </Passo>
          </ol>
        </Card>

        <Card>
          <SectionTitle>Selecionar o arquivo</SectionTitle>
          <AppleXmlImport timezone={db.settings.timezone} />

          <p className="mt-3 text-[10px] leading-relaxed text-[var(--color-dim)]">
            O arquivo é lido e somado no seu navegador. Só o resumo por dia (alguns KB) é enviado ao servidor — os dados
            brutos de saúde não saem do seu dispositivo.
          </p>
        </Card>

        <Card>
          <SectionTitle>O que este export traz</SectionTitle>
          <div className="space-y-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
            <p>
              <strong className="text-[var(--color-fg)]">Completo:</strong> passos, distância, energia ativa e basal,
              frequência cardíaca, peso e treinos.
            </p>
            <p>
              <strong className="text-[var(--color-warn)]">Limitado:</strong> o Mi Fitness escreve no Apple Health
              apenas o sono como <em>tempo na cama</em> — sem fases (profundo/REM). A nota de sono usa a duração.
            </p>
            <p>
              <strong className="text-[var(--color-alert)]">Ausente:</strong> HRV, FC de repouso, SpO₂ e temperatura da
              pele não estão neste export. A recuperação é calculada com a FC de repouso <em>estimada</em> (média das
              leituras mais baixas do dia) e o sono.
            </p>
          </div>
        </Card>

        <Card>
          <SectionTitle>Energia: por que não uso tudo</SectionTitle>
          <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
            O Mi Fitness declara “energia ativa” no Apple Health com valores cerca de 10× maiores que os da Apple
            (chega a 1 kcal por passo, quando o normal é 0,03–0,07). O Pulso prioriza as medições feitas por hardware
            Apple e só usa as outras quando não há alternativa — senão um dia de 1.300 passos viraria esforço máximo.
          </p>
        </Card>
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
