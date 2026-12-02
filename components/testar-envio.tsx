"use client";

import { useState } from "react";

type Resultado =
  | { tipo: "ok"; mensagem: string; detalhes: string[] }
  | { tipo: "erro"; mensagem: string }
  | null;

/**
 * Testa o envio exatamente como o Atalho do iOS vai fazer.
 *
 * Motivo: montar o atalho leva alguns minutos, e o erro mais comum é token
 * errado ou URL errada. Testar aqui antes evita descobrir isso depois de
 * montar dez ações e não entender por que nada aparece no painel.
 */
export function TestarEnvio() {
  const [token, setToken] = useState("");
  const [estado, setEstado] = useState<"parado" | "enviando">("parado");
  const [resultado, setResultado] = useState<Resultado>(null);

  async function testar() {
    const limpo = token.trim();
    if (!limpo) {
      setResultado({ tipo: "erro", mensagem: "Cole o token gerado em Conexões." });
      return;
    }

    setEstado("enviando");
    setResultado(null);

    try {
      const resposta = await fetch("/api/ingest", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${limpo}`,
          "Content-Type": "application/json",
        },
        // Mesmo formato do atalho, com valores de teste reconhecíveis.
        body: JSON.stringify({
          steps: 1234,
          hrv: 60,
          resting_hr: 55,
          active_calories: 120,
        }),
      });

      const dados = (await resposta.json()) as {
        ok?: boolean;
        error?: string;
        date?: string;
        updated?: string[];
      };

      if (!resposta.ok || !dados.ok) {
        setResultado({
          tipo: "erro",
          mensagem: dados.error ?? `O servidor respondeu ${resposta.status}.`,
        });
        return;
      }

      setResultado({
        tipo: "ok",
        mensagem: `Envio aceito para ${dados.date}.`,
        detalhes: dados.updated ?? [],
      });
    } catch (error) {
      setResultado({
        tipo: "erro",
        mensagem:
          error instanceof Error
            ? `Não consegui falar com o servidor: ${error.message}`
            : "Falha de rede.",
      });
    } finally {
      setEstado("parado");
    }
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-muted)]">
          Cole seu token para testar
        </span>
        <input
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="pls_..."
          spellCheck={false}
          autoComplete="off"
          className="field font-mono text-[12px]"
        />
      </label>

      <button
        type="button"
        onClick={() => void testar()}
        disabled={estado === "enviando"}
        className="btn btn-primary w-full text-[13px]"
      >
        {estado === "enviando" ? "Enviando…" : "Enviar dados de teste"}
      </button>

      {resultado?.tipo === "ok" ? (
        <div
          role="status"
          className="rounded-xl border px-3 py-2.5 text-[11.5px] leading-relaxed"
          style={{
            borderColor: "rgba(52,211,153,0.4)",
            background: "rgba(52,211,153,0.1)",
            color: "#6EE7B7",
          }}
        >
          <p className="font-semibold">{resultado.mensagem}</p>
          {resultado.detalhes.length > 0 ? (
            <p className="mt-1 text-[10.5px] opacity-80">
              Campos gravados: {resultado.detalhes.join(", ")}
            </p>
          ) : null}
          <p className="mt-1.5 text-[10px] opacity-70">
            Token e URL estão corretos. Pode montar o atalho com tranquilidade.
          </p>
        </div>
      ) : null}

      {resultado?.tipo === "erro" ? (
        <div
          role="alert"
          className="rounded-xl border px-3 py-2.5 text-[11.5px] leading-relaxed"
          style={{
            borderColor: "rgba(248,113,113,0.4)",
            background: "rgba(248,113,113,0.1)",
            color: "#FCA5A5",
          }}
        >
          {resultado.mensagem}
        </div>
      ) : null}

      <p className="text-[10px] leading-relaxed text-[var(--color-dim)]">
        Isso grava um dia de teste (1.234 passos) no painel. Apague depois em Conexões → Dados.
      </p>
    </div>
  );
}
