"use client";

import { useState, useTransition } from "react";
import {
  addActivityAction,
  deleteActivityAction,
  saveDayAction,
  saveJournalAction,
  savePlanAction,
  saveSettingsAction,
  seedDemoAction,
} from "@/app/actions";
import { EMPTY_STATE, type ActionState } from "@/lib/action-state";

const EMPTY = EMPTY_STATE;

/* ------------------------------------------------------------------ */
/* Peças                                                              */
/* ------------------------------------------------------------------ */

function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--color-muted)]">
      {children}
      {hint ? (
        <span className="ml-1 font-normal normal-case tracking-normal text-[var(--color-dim)]">{hint}</span>
      ) : null}
    </span>
  );
}

export function Field({
  name,
  label,
  hint,
  placeholder,
  type = "text",
  inputMode,
  defaultValue,
  step,
  required,
}: {
  name: string;
  label: string;
  hint?: string;
  placeholder?: string;
  type?: string;
  inputMode?: "numeric" | "decimal" | "text";
  defaultValue?: string | number | null;
  step?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <Label hint={hint}>{label}</Label>
      <input
        name={name}
        type={type}
        inputMode={inputMode}
        step={step}
        required={required}
        placeholder={placeholder}
        defaultValue={defaultValue ?? undefined}
        className="field tabular"
      />
    </label>
  );
}

export function Feedback({ state }: { state: ActionState }) {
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
      {state.message}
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

function Submit({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={pending} className="btn btn-primary w-full text-[13px]">
      {pending ? "Salvando…" : children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Registro do dia                                                    */
/* ------------------------------------------------------------------ */

export function DayForm({ date }: { date: string }) {
  const [state, setState] = useState<ActionState>(EMPTY);
  const [pending, startTransition] = useTransition();

  return (
    <form
      action={(formData) => startTransition(async () => setState(await saveDayAction(EMPTY, formData)))}
      className="space-y-3.5"
    >
      <input type="hidden" name="date" value={date} />

      <section className="card space-y-3 p-4">
        <p className="text-[13px] font-semibold">Sono</p>
        <div className="grid grid-cols-2 gap-3">
          <Field name="sleepHours" label="Horas" placeholder="7" inputMode="numeric" />
          <Field name="sleepMinutes" label="Minutos" placeholder="25" inputMode="numeric" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field name="deep" label="Profundo" hint="min" placeholder="88" inputMode="numeric" />
          <Field name="rem" label="REM" hint="min" placeholder="96" inputMode="numeric" />
        </div>
        <Field name="efficiency" label="Eficiência" hint="%" placeholder="93" inputMode="numeric" />
      </section>

      <section className="card space-y-3 p-4">
        <p className="text-[13px] font-semibold">Recuperação</p>
        <div className="grid grid-cols-2 gap-3">
          <Field name="hrv" label="HRV" hint="ms" placeholder="62" inputMode="numeric" />
          <Field name="restingHr" label="FC repouso" hint="bpm" placeholder="54" inputMode="numeric" />
        </div>
        <Field name="spo2" label="SpO₂" hint="%" placeholder="97" inputMode="numeric" />
      </section>

      <section className="card space-y-3 p-4">
        <p className="text-[13px] font-semibold">Dia</p>
        <div className="grid grid-cols-2 gap-3">
          <Field name="steps" label="Passos" placeholder="8200" inputMode="numeric" />
          <Field name="calories" label="Calorias" hint="kcal" placeholder="620" inputMode="numeric" />
        </div>
        <Field name="stress" label="Estresse" hint="0-100" placeholder="35" inputMode="numeric" />
      </section>

      <details className="card p-4">
        <summary className="cursor-pointer list-none text-[13px] font-semibold">
          Zonas de FC
          <span className="ml-1 font-normal text-[var(--color-dim)]">opcional, em minutos</span>
        </summary>
        <div className="mt-3 grid grid-cols-5 gap-2">
          <Field name="z1" label="Z1" inputMode="numeric" />
          <Field name="z2" label="Z2" inputMode="numeric" />
          <Field name="z3" label="Z3" inputMode="numeric" />
          <Field name="z4" label="Z4" inputMode="numeric" />
          <Field name="z5" label="Z5" inputMode="numeric" />
        </div>
      </details>

      <Feedback state={state} />
      <Submit pending={pending}>Salvar o dia</Submit>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Treino                                                             */
/* ------------------------------------------------------------------ */

const TYPES = [
  { value: "forca", label: "Força" },
  { value: "corrida", label: "Corrida" },
  { value: "caminhada", label: "Caminhada" },
  { value: "ciclismo", label: "Pedal" },
  { value: "hiit", label: "HIIT" },
  { value: "natacao", label: "Natação" },
  { value: "yoga", label: "Yoga" },
  { value: "outro", label: "Outro" },
];

export function ActivityForm({ date }: { date: string }) {
  const [state, setState] = useState<ActionState>(EMPTY);
  const [pending, startTransition] = useTransition();

  return (
    <form
      action={(formData) => startTransition(async () => setState(await addActivityAction(EMPTY, formData)))}
      className="space-y-3.5"
    >
      <input type="hidden" name="date" value={date} />

      <section className="card space-y-3 p-4">
        <label className="block">
          <Label>Modalidade</Label>
          <select name="type" defaultValue="forca" className="field">
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <Field name="durationMinutes" label="Duração" hint="min" placeholder="45" inputMode="numeric" required />
          <Field name="time" label="Início" type="time" defaultValue="07:00" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field name="avgHr" label="FC média" hint="bpm" placeholder="132" inputMode="numeric" required />
          <Field name="maxHr" label="FC máxima" hint="bpm" placeholder="168" inputMode="numeric" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field name="calories" label="Calorias" hint="kcal" placeholder="380" inputMode="numeric" />
          <Field name="distanceKm" label="Distância" hint="km" placeholder="6.2" inputMode="decimal" />
        </div>

        <Field name="notes" label="Observação" placeholder="Como foi o treino?" />
      </section>

      <Feedback state={state} />
      <Submit pending={pending}>Adicionar treino</Submit>
    </form>
  );
}

export function DeleteActivityButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      aria-label="Remover treino"
      onClick={() => {
        if (!window.confirm("Remover este treino?")) return;
        const form = new FormData();
        form.set("id", id);
        startTransition(() => void deleteActivityAction(form));
      }}
      className="text-[9.5px] uppercase tracking-[0.08em] text-[var(--color-dim)] transition-colors hover:text-[var(--color-alert)]"
    >
      {pending ? "…" : "remover"}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Diário                                                             */
/* ------------------------------------------------------------------ */

const MOODS = [
  { value: 1, emoji: "😖", label: "Péssimo" },
  { value: 2, emoji: "🙁", label: "Ruim" },
  { value: 3, emoji: "😐", label: "Neutro" },
  { value: 4, emoji: "🙂", label: "Bem" },
  { value: 5, emoji: "😄", label: "Ótimo" },
];

export function JournalForm({
  date,
  note = "",
  mood = null,
  tags = [],
}: {
  date: string;
  note?: string;
  mood?: number | null;
  tags?: string[];
}) {
  const [state, setState] = useState<ActionState>(EMPTY);
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<number | null>(mood);

  return (
    <form
      action={(formData) => startTransition(async () => setState(await saveJournalAction(EMPTY, formData)))}
      className="space-y-3.5"
    >
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="mood" value={selected ?? ""} />

      <section className="card space-y-2.5 p-4">
        <Label>Como você está hoje?</Label>
        <div className="flex justify-between gap-1.5">
          {MOODS.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setSelected(selected === m.value ? null : m.value)}
              aria-pressed={selected === m.value}
              aria-label={m.label}
              className="press flex flex-1 flex-col items-center gap-1 rounded-xl border py-2"
              style={{
                borderColor: selected === m.value ? "rgba(56,189,248,0.55)" : "var(--color-line)",
                background: selected === m.value ? "rgba(56,189,248,0.13)" : "var(--color-surface-2)",
              }}
            >
              <span className="text-[18px] leading-none">{m.emoji}</span>
              <span className="text-[8.5px] uppercase tracking-[0.06em] text-[var(--color-muted)]">{m.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card space-y-3 p-4">
        <label className="block">
          <Label>Anotação</Label>
          <textarea
            name="note"
            rows={5}
            defaultValue={note}
            placeholder="Sono, treino, alimentação, estresse…"
            className="field resize-none leading-relaxed"
          />
        </label>
        <Field
          name="tags"
          label="Etiquetas"
          hint="separadas por vírgula"
          defaultValue={tags.join(", ")}
          placeholder="sono, cafeína, treino"
        />
      </section>

      <Feedback state={state} />
      <Submit pending={pending}>Salvar diário</Submit>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Plano e ajustes                                                    */
/* ------------------------------------------------------------------ */

export function PlanForm({
  plan,
}: {
  plan: { steps: number; sleepHours: number; hrZoneMinutes: number; strengthSessions: number };
}) {
  const [state, setState] = useState<ActionState>(EMPTY);
  const [pending, startTransition] = useTransition();

  return (
    <form
      action={(formData) => startTransition(async () => setState(await savePlanAction(EMPTY, formData)))}
      className="space-y-3.5"
    >
      <section className="card space-y-3 p-4">
        <div className="grid grid-cols-2 gap-3">
          <Field name="steps" label="Passos / dia" defaultValue={plan.steps} inputMode="numeric" />
          <Field
            name="sleepHours"
            label="Sono / noite"
            hint="h"
            defaultValue={plan.sleepHours}
            inputMode="decimal"
            step="0.5"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            name="hrZoneMinutes"
            label="Zonas / semana"
            hint="min"
            defaultValue={plan.hrZoneMinutes}
            inputMode="numeric"
          />
          <Field
            name="strengthSessions"
            label="Força / semana"
            defaultValue={plan.strengthSessions}
            inputMode="numeric"
          />
        </div>
      </section>

      <Feedback state={state} />
      <Submit pending={pending}>Salvar plano</Submit>
    </form>
  );
}

export function SettingsForm({
  settings,
}: {
  settings: {
    displayName: string;
    birthYear: number | null;
    maxHr: number | null;
    weightKg: number | null;
    heightCm: number | null;
    timezone: string;
  };
}) {
  const [state, setState] = useState<ActionState>(EMPTY);
  const [pending, startTransition] = useTransition();

  return (
    <form
      action={(formData) => startTransition(async () => setState(await saveSettingsAction(EMPTY, formData)))}
      className="space-y-3.5"
    >
      <section className="card space-y-3 p-4">
        <Field name="displayName" label="Nome" defaultValue={settings.displayName} />
        <div className="grid grid-cols-2 gap-3">
          <Field
            name="birthYear"
            label="Nascimento"
            hint="ano"
            defaultValue={settings.birthYear}
            inputMode="numeric"
            placeholder="1994"
          />
          <Field
            name="maxHr"
            label="FC máxima"
            hint="opcional"
            defaultValue={settings.maxHr}
            inputMode="numeric"
            placeholder="automática"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field name="weightKg" label="Peso" hint="kg" defaultValue={settings.weightKg} inputMode="decimal" />
          <Field name="heightCm" label="Altura" hint="cm" defaultValue={settings.heightCm} inputMode="numeric" />
        </div>
        <label className="block">
          <Label hint="IANA">Fuso horário</Label>
          <input name="timezone" defaultValue={settings.timezone} className="field" />
        </label>
      </section>

      <Feedback state={state} />
      <Submit pending={pending}>Salvar ajustes</Submit>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Ações soltas                                                       */
/* ------------------------------------------------------------------ */

export function SeedButton({ label = "Ver com dados de exemplo" }: { label?: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => void seedDemoAction())}
      className="btn w-full text-[13px]"
    >
      {pending ? "Gerando 45 dias…" : label}
    </button>
  );
}
