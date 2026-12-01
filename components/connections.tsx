"use client";

import { useActionState, useState, useTransition } from "react";
import {
  createTokenAction,
  importCsvAction,
  revokeTokenAction,
} from "@/app/actions";
import { EMPTY_STATE, type ActionState } from "@/lib/action-state";
import type { IngestToken } from "@/lib/types";

function Alert({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return (
    <div
      role="status"
      className="rounded-xl border px-3 py-2.5 text-[12px] leading-relaxed"
      style={{
        borderColor: state.ok ? "rgba(52,211,153,0.4)" : "rgba(248,113,113,0.4)",
        background: state.ok ? "rgba(52,211,153,0.1)" : "rgba(248,113,113,0.1)",
        color: state.ok ? "#6EE7B7" : "#FCA5A5",
      }}
    >
      <p>{state.message}</p>
      {state.token ? (
        <code className="mt-2 block select-all break-all rounded-lg bg-black/50 px-2.5 py-2 font-mono text-[11px] text-[var(--color-fg)]">
          {state.token}
        </code>
      ) : null}
      {state.details?.length ? (
        <ul className="mt-1.5 space-y-0.5 text-[10.5px] opacity-75">
          {state.details.map((d) => (
            <li key={d}>· {d}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tokens                                                            */
/* ------------------------------------------------------------------ */

export function TokenSection({ tokens }: { tokens: IngestToken[] }) {
  const [state, action, pending] = useActionState(createTokenAction, EMPTY_STATE);
  const [revoking, startRevoke] = useTransition();

  return (
    <div className="space-y-3">
      {tokens.length > 0 ? (
        <ul className="space-y-2">
          {tokens.map((token) => (
            <li
              key={token.id}
              className="flex items-center justify-between gap-3 rounded-xl bg-[var(--color-surface-2)] px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-medium">{token.label}</p>
                <p className="tabular text-[10px] text-[var(--color-dim)]">
                  {token.prefix} · criado {new Date(token.createdAt).toLocaleDateString("pt-BR")} ·{" "}
                  {token.lastUsedAt
                    ? `usado ${new Date(token.lastUsedAt).toLocaleDateString("pt-BR")}`
                    : "nunca usado"}
                </p>
              </div>
              <button
                type="button"
                disabled={revoking}
                onClick={() => {
                  if (!window.confirm("Revogar este token? Envios com ele param de funcionar.")) return;
                  const form = new FormData();
                  form.set("id", token.id);
                  startRevoke(() => void revokeTokenAction(form));
                }}
                className="shrink-0 rounded-lg border border-[var(--color-line)] px-2 py-1 text-[9.5px] uppercase tracking-[0.08em] text-[var(--color-muted)] transition-colors hover:border-[rgba(248,113,113,0.45)] hover:text-[var(--color-alert)]"
              >
                revogar
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-[var(--color-muted)]">
          Nenhum token ainda. Gere um para o Atalho do iPhone conseguir enviar dados.
        </p>
      )}

      <form action={action} className="flex gap-2">
        <input
          name="label"
          placeholder="Nome do token (ex.: Atalho do iPhone)"
          className="field flex-1 text-[13px]"
          aria-label="Nome do token"
        />
        <button type="submit" disabled={pending} className="btn btn-primary shrink-0 text-[12.5px]">
          {pending ? "Gerando…" : "Gerar"}
        </button>
      </form>

      <Alert state={state} />

      {state.token ? (
        <p className="rounded-xl bg-[rgba(251,191,36,0.08)] px-3 py-2 text-[11px] leading-relaxed text-[var(--color-warn)]">
          Guarde este token agora: ele não é exibido de novo. Cole no Atalho, no campo{" "}
          <code className="text-[var(--color-fg)]">Authorization: Bearer …</code>.
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* CSV                                                               */
/* ------------------------------------------------------------------ */

export function CsvSection() {
  const [state, action, pending] = useActionState(importCsvAction, EMPTY_STATE);

  return (
    <form action={action} className="space-y-3">
      <input
        name="file"
        type="file"
        accept=".csv,text/csv,text/plain"
        aria-label="Arquivo CSV"
        className="field cursor-pointer text-[11.5px] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--color-surface-3)] file:px-3 file:py-1.5 file:text-[10.5px] file:font-semibold file:text-[var(--color-fg)]"
      />
      <button type="submit" disabled={pending} className="btn w-full text-[12.5px]">
        {pending ? "Importando…" : "Importar CSV"}
      </button>
      <Alert state={state} />
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Demo / reset                                                      */
/* ------------------------------------------------------------------ */

export function DataControls({ seeded }: { seeded: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  async function run(fn: () => Promise<void>, confirmation?: string) {
    if (confirmation && !window.confirm(confirmation)) return;
    setMessage("");
    startTransition(async () => {
      await fn();
      setMessage("Pronto.");
    });
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(async () => (await import("@/app/actions")).seedDemoAction())}
          className="btn text-[12px]"
        >
          {seeded ? "Reenviar exemplo" : "Dados de exemplo"}
        </button>
        <a href="/api/export" className="btn text-[12px]">
          Baixar backup
        </a>
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(
            async () => (await import("@/app/actions")).resetAction(),
            "Isso apaga TODOS os registros do Pulso. Continuar?",
          )
        }
        className="btn btn-ghost w-full text-[12px] text-[var(--color-alert)]"
      >
        Apagar tudo
      </button>
      {message ? <p className="text-center text-[11px] text-[var(--color-muted)]">{message}</p> : null}
    </div>
  );
}
