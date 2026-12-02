"use client";

import { useRef, useState } from "react";
import { AppleHealthXmlParser, type AppleImportResult } from "@/lib/apple-health-xml";
import { importAppleXmlAction, type AppleImportState } from "@/app/actions";

type Fase = "inicial" | "lendo" | "enviando" | "pronto" | "erro";

/**
 * Importa o `export.xml` do Apple Health.
 *
 * O arquivo costuma ter dezenas de MB. Lemos em blocos no próprio navegador e
 * só enviamos ao servidor o resumo agregado por dia — assim os dados brutos de
 * saúde nunca saem da máquina, e a Vercel não recebe um upload gigante.
 */
export function AppleXmlImport({ timezone }: { timezone: string }) {
  const [fase, setFase] = useState<Fase>("inicial");
  const [progresso, setProgresso] = useState(0);
  const [arquivo, setArquivo] = useState<{ nome: string; tamanho: number } | null>(null);
  const [resultado, setResultado] = useState<AppleImportResult | null>(null);
  const [estado, setEstado] = useState<AppleImportState | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function processar(file: File) {
    setErro(null);
    setEstado(null);
    setResultado(null);
    setProgresso(0);
    setArquivo({ nome: file.name, tamanho: file.size });
    setFase("lendo");

    try {
      const parser = new AppleHealthXmlParser({ timezone });
      const reader = file.stream().getReader();
      const decoder = new TextDecoder();
      let carry = "";
      let lidos = 0;
      let ultimoPintar = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        lidos += value.byteLength;
        carry = parser.feed(carry + decoder.decode(value, { stream: true }));

        // Repinta no máximo ~10x por segundo para não travar a interface.
        const agora = performance.now();
        if (agora - ultimoPintar > 100) {
          setProgresso(Math.round((lidos / file.size) * 100));
          ultimoPintar = agora;
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      carry = parser.feed(carry + decoder.decode());
      if (carry.trim()) parser.feed(carry + "\n");

      const r = parser.finish();
      setProgresso(100);
      setResultado(r);

      if (r.days.length === 0) {
        setErro("Nenhum dia encontrado. Confira se escolheu o arquivo export.xml (não o export_cda.xml).");
        setFase("erro");
        return;
      }

      setFase("enviando");
      const resposta = await importAppleXmlAction(r);
      setEstado(resposta);
      setFase(resposta.ok ? "pronto" : "erro");
      if (!resposta.ok) setErro(resposta.message);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Falha ao ler o arquivo.");
      setFase("erro");
    }
  }

  const ocupado = fase === "lendo" || fase === "enviando";

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".xml,text/xml,application/xml"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void processar(file);
        }}
      />

      {fase === "inicial" ? (
        <button type="button" onClick={() => inputRef.current?.click()} className="btn btn-primary w-full text-[13px]">
          Escolher export.xml
        </button>
      ) : null}

      {arquivo ? (
        <div className="rounded-xl bg-[var(--color-surface-2)] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-[11.5px] font-medium">{arquivo.nome}</p>
            <p className="shrink-0 text-[10px] text-[var(--color-dim)]">
              {(arquivo.tamanho / 1024 / 1024).toFixed(1)} MB
            </p>
          </div>

          {ocupado ? (
            <>
              <div className="mt-2">
                <div className="meter">
                  <span style={{ width: `${progresso}%`, background: "#34D399" }} />
                </div>
              </div>
              <p className="mt-1.5 text-[10px] text-[var(--color-muted)]">
                {fase === "lendo" ? `Lendo e somando… ${progresso}%` : "Enviando o resumo…"}
              </p>
            </>
          ) : null}
        </div>
      ) : null}

      {resultado ? (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--color-dim)]">
            O que encontrei no arquivo
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px]">
            <Linha rotulo="Dias" valor={resultado.days.length.toLocaleString("pt-BR")} />
            <Linha rotulo="Treinos" valor={String(resultado.workouts.length)} />
            <Linha rotulo="Registros" valor={resultado.stats.recordsRead.toLocaleString("pt-BR")} />
            <Linha
              rotulo="Período"
              valor={
                resultado.stats.firstDate && resultado.stats.lastDate
                  ? `${resultado.stats.firstDate.slice(0, 7)} → ${resultado.stats.lastDate.slice(0, 7)}`
                  : "—"
              }
            />
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-[var(--color-dim)]">
            Fontes: {resultado.stats.sources.join(" · ")}
          </p>
        </div>
      ) : null}

      {estado?.ok ? (
        <div
          role="status"
          className="rounded-xl border px-3 py-2.5 text-[11.5px] leading-relaxed"
          style={{
            borderColor: "rgba(52,211,153,0.4)",
            background: "rgba(52,211,153,0.1)",
            color: "#6EE7B7",
          }}
        >
          <p className="font-semibold">{estado.message}</p>
          {estado.summary ? (
            <p className="mt-1 text-[10.5px] opacity-80">
              Período importado: {estado.summary.firstDate} → {estado.summary.lastDate}
            </p>
          ) : null}
          {estado.details?.map((d) => (
            <p key={d} className="mt-1 text-[10px] opacity-70">
              · {d}
            </p>
          ))}
        </div>
      ) : null}

      {erro ? (
        <div
          role="alert"
          className="rounded-xl border px-3 py-2.5 text-[11.5px] leading-relaxed"
          style={{
            borderColor: "rgba(248,113,113,0.4)",
            background: "rgba(248,113,113,0.1)",
            color: "#FCA5A5",
          }}
        >
          {erro}
        </div>
      ) : null}

      {fase === "pronto" || fase === "erro" ? (
        <button
          type="button"
          onClick={() => {
            setFase("inicial");
            setArquivo(null);
            setResultado(null);
            setEstado(null);
            setErro(null);
            setProgresso(0);
            if (inputRef.current) inputRef.current.value = "";
          }}
          className="btn btn-ghost w-full text-[12px]"
        >
          Importar outro arquivo
        </button>
      ) : null}
    </div>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[var(--color-dim)]">{rotulo}</span>
      <span className="tabular font-medium text-[var(--color-fg)]">{valor}</span>
    </div>
  );
}
