"use server";

import { revalidatePath } from "next/cache";
import { mergeAppleImport } from "@/lib/apple-health-xml";
import { csvToDays } from "@/lib/csv";
import { todayInTz } from "@/lib/date";
import { labelForType } from "@/lib/ingest";
import { normalizeSleep, strainFromSession, strainFromZones, sumZones } from "@/lib/metrics";
import { generateDemoData } from "@/lib/seed";
import { mutateDb, readDb, resetDb } from "@/lib/store";
import { generateToken } from "@/lib/token";
import type { ActionState } from "@/lib/action-state";
import type { Activity, ActivityType, DayRecord, JournalEntry } from "@/lib/types";


function refresh() {
  revalidatePath("/", "layout");
}

function num(form: FormData, key: string): number | null {
  const raw = form.get(key);
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function text(form: FormData, key: string): string | null {
  const raw = form.get(key);
  return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
}

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

export async function createTokenAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const label = text(form, "label") ?? "Atalho do iOS";

  const { token, record } = generateToken(label);
  await mutateDb((db) => {
    db.tokens = [...db.tokens, record];
    return db;
  });
  refresh();

  return {
    ok: true,
    message: "Token criado. Copie agora — ele não aparece de novo.",
    token,
  };
}

export async function revokeTokenAction(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!id) return;
  await mutateDb((db) => {
    db.tokens = db.tokens.filter((t) => t.id !== id);
    return db;
  });
  refresh();
}

/* ------------------------------------------------------------------ */
/* Registro manual do dia                                              */
/* ------------------------------------------------------------------ */

export async function saveDayAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const db = await readDb();
  const tz = db.settings.timezone;
  const date = text(form, "date") ?? todayInTz(tz);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, message: "Data inválida." };
  }

  const sleepHours = num(form, "sleepHours") ?? 0;
  const sleepMinutes = num(form, "sleepMinutes") ?? 0;
  const totalSleep = Math.round(sleepHours * 60 + sleepMinutes);
  const deep = num(form, "deep");
  const rem = num(form, "rem");
  const efficiency = num(form, "efficiency");
  const hrv = num(form, "hrv");
  const restingHr = num(form, "restingHr");
  const spo2 = num(form, "spo2");
  const steps = num(form, "steps");
  const calories = num(form, "calories");
  const stress = num(form, "stress");
  const z1 = num(form, "z1") ?? 0;
  const z2 = num(form, "z2") ?? 0;
  const z3 = num(form, "z3") ?? 0;
  const z4 = num(form, "z4") ?? 0;
  const z5 = num(form, "z5") ?? 0;

  if (totalSleep <= 0 && hrv === null && restingHr === null && steps === null && sumZones({ z1, z2, z3, z4, z5 }) === 0) {
    return { ok: false, message: "Preencha pelo menos sono, HRV, FC de repouso, passos ou zonas de FC." };
  }

  await mutateDb((current) => {
    const existing: DayRecord =
      current.days[date] ??
      ({
        date,
        sleep: null,
        recovery: null,
        strain: null,
        steps: 0,
        calories: 0,
        stress: null,
        source: "manual",
        updatedAt: new Date().toISOString(),
      } satisfies DayRecord);

    const next: DayRecord = { ...existing, date, source: "manual", updatedAt: new Date().toISOString() };

    if (totalSleep > 0) {
      const stages = {
        deep: Math.round(deep ?? 0),
        rem: Math.round(rem ?? 0),
        light: Math.max(0, totalSleep - Math.round(deep ?? 0) - Math.round(rem ?? 0)),
        awake: 0,
      };
      next.sleep = normalizeSleep({
        totalMinutes: totalSleep,
        efficiency: efficiency ?? 92,
        stages,
        restingHr,
        hrv,
      });
    }

    if (hrv !== null || restingHr !== null || spo2 !== null) {
      next.recovery = {
        score: next.recovery?.score ?? 0,
        hrv: hrv ?? next.recovery?.hrv ?? 0,
        restingHr: restingHr ?? next.recovery?.restingHr ?? 0,
        respiratoryRate: next.recovery?.respiratoryRate ?? null,
        spo2: spo2 ?? next.recovery?.spo2 ?? null,
        skinTempDelta: next.recovery?.skinTempDelta ?? null,
      };
    }

    const zones = { z1, z2, z3, z4, z5 };
    if (sumZones(zones) > 0) {
      next.strain = {
        score: strainFromZones(zones),
        activeCalories: next.strain?.activeCalories ?? 0,
        hrZoneMinutes: zones,
      };
    }

    if (steps !== null) next.steps = Math.round(steps);
    if (calories !== null) next.calories = Math.round(calories);
    if (stress !== null) next.stress = Math.round(stress);

    current.days[date] = next;
    return current;
  });

  refresh();
  return { ok: true, message: `Registro de ${date} salvo.` };
}

/* ------------------------------------------------------------------ */
/* Treinos                                                             */
/* ------------------------------------------------------------------ */

const VALID_TYPES: ActivityType[] = [
  "corrida",
  "caminhada",
  "ciclismo",
  "forca",
  "natacao",
  "hiit",
  "yoga",
  "outro",
];

export async function addActivityAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const db = await readDb();
  const tz = db.settings.timezone;
  const date = text(form, "date") ?? todayInTz(tz);
  const typeRaw = (text(form, "type") ?? "outro") as ActivityType;
  const type = VALID_TYPES.includes(typeRaw) ? typeRaw : "outro";
  const duration = num(form, "durationMinutes");
  const avgHr = num(form, "avgHr");
  const maxHr = num(form, "maxHr");
  const calories = num(form, "calories");
  const distanceKm = num(form, "distanceKm");
  const time = text(form, "time") ?? "07:00";
  const notes = text(form, "notes");

  if (!duration || duration <= 0) {
    return { ok: false, message: "Informe a duração do treino em minutos." };
  }
  if (!avgHr || avgHr < 40) {
    return { ok: false, message: "Informe a frequência cardíaca média." };
  }

  const startIso = new Date(`${date}T${time}:00`).toISOString();
  const activity: Activity = {
    id: `${date}-${Date.now().toString(36)}`,
    date,
    type,
    label: labelForType(type),
    start: startIso,
    durationMinutes: Math.round(duration),
    avgHr: Math.round(avgHr),
    maxHr: Math.round(maxHr ?? avgHr * 1.1),
    calories: Math.round(calories ?? duration * 8),
    distanceKm,
    strain: strainFromSession(avgHr, duration, 58, 190),
    hrZoneMinutes: null,
    notes,
  };

  await mutateDb((current) => {
    current.activities = [...current.activities, activity];
    return current;
  });

  refresh();
  return { ok: true, message: "Treino adicionado." };
}

export async function deleteActivityAction(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!id) return;
  await mutateDb((db) => {
    db.activities = db.activities.filter((a) => a.id !== id);
    return db;
  });
  refresh();
}

/* ------------------------------------------------------------------ */
/* Diário                                                              */
/* ------------------------------------------------------------------ */

export async function saveJournalAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const db = await readDb();
  const date = text(form, "date") ?? todayInTz(db.settings.timezone);
  const note = text(form, "note") ?? "";
  const moodRaw = num(form, "mood");
  const tags = (text(form, "tags") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 6);

  if (note === "" && moodRaw === null) {
    return { ok: false, message: "Escreva uma nota ou escolha um humor." };
  }

  const entry: JournalEntry = {
    date,
    note,
    mood: (moodRaw && moodRaw >= 1 && moodRaw <= 5 ? moodRaw : null) as JournalEntry["mood"],
    tags,
  };

  await mutateDb((current) => {
    current.journal[date] = entry;
    return current;
  });

  refresh();
  return { ok: true, message: "Diário salvo." };
}

export async function deleteJournalAction(form: FormData): Promise<void> {
  const date = text(form, "date");
  if (!date) return;
  await mutateDb((db) => {
    delete db.journal[date];
    return db;
  });
  refresh();
}

/* ------------------------------------------------------------------ */
/* Plano e ajustes                                                     */
/* ------------------------------------------------------------------ */

export async function savePlanAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const steps = num(form, "steps");
  const sleepHours = num(form, "sleepHours");
  const hrZoneMinutes = num(form, "hrZoneMinutes");
  const strengthSessions = num(form, "strengthSessions");

  await mutateDb((db) => {
    db.plan = {
      steps: steps && steps > 0 ? Math.round(steps) : db.plan.steps,
      sleepHours: sleepHours && sleepHours > 0 ? sleepHours : db.plan.sleepHours,
      hrZoneMinutes: hrZoneMinutes && hrZoneMinutes > 0 ? Math.round(hrZoneMinutes) : db.plan.hrZoneMinutes,
      strengthSessions:
        strengthSessions && strengthSessions > 0 ? Math.round(strengthSessions) : db.plan.strengthSessions,
    };
    return db;
  });

  refresh();
  return { ok: true, message: "Plano atualizado." };
}

export async function saveSettingsAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const displayName = text(form, "displayName");
  const birthYear = num(form, "birthYear");
  const maxHr = num(form, "maxHr");
  const weightKg = num(form, "weightKg");
  const heightCm = num(form, "heightCm");
  const timezone = text(form, "timezone");

  await mutateDb((db) => {
    db.settings = {
      ...db.settings,
      displayName: displayName ?? db.settings.displayName,
      birthYear: birthYear ?? db.settings.birthYear,
      maxHr: maxHr ?? db.settings.maxHr,
      weightKg: weightKg ?? db.settings.weightKg,
      heightCm: heightCm ?? db.settings.heightCm,
      timezone: timezone ?? db.settings.timezone,
    };
    return db;
  });

  refresh();
  return { ok: true, message: "Ajustes salvos." };
}

/* ------------------------------------------------------------------ */
/* Dados de exemplo / importação                                       */
/* ------------------------------------------------------------------ */

export async function seedDemoAction(): Promise<void> {
  const current = await readDb();
  const demo = generateDemoData({ days: 45, timezone: current.settings.timezone });
  await mutateDb((db) => {
    db.days = { ...demo.days, ...db.days };
    const existingIds = new Set(db.activities.map((a) => a.id));
    db.activities = [...db.activities, ...demo.activities.filter((a) => !existingIds.has(a.id))];
    db.journal = { ...demo.journal, ...db.journal };
    db.seeded = true;
    return db;
  });
  refresh();
}

export async function resetAction(): Promise<void> {
  await resetDb();
  refresh();
}

export async function importCsvAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Escolha um arquivo CSV." };
  }
  if (file.size > 8 * 1024 * 1024) {
    return { ok: false, message: "Arquivo muito grande (limite de 8 MB)." };
  }

  const db = await readDb();
  const textContent = await file.text();
  const result = csvToDays(textContent, { timezone: db.settings.timezone });

  if (result.days.length === 0) {
    return {
      ok: false,
      message: "Nenhum dia foi importado.",
      details: [...result.columnsFound.slice(0, 8), ...result.warnings],
    };
  }

  await mutateDb((current) => {
    for (const day of result.days) {
      const existing = current.days[day.date];
      current.days[day.date] = existing
        ? {
            ...day,
            sleep: day.sleep ?? existing.sleep,
            recovery: day.recovery ?? existing.recovery,
            strain: day.strain ?? existing.strain,
            steps: day.steps || existing.steps,
            calories: day.calories || existing.calories,
          }
        : day;
    }
    return current;
  });

  refresh();
  return {
    ok: true,
    message: `${result.days.length} dia(s) importado(s) de ${result.rowsRead} linha(s).`,
    details: result.columnsFound.slice(0, 8),
  };
}

/* ------------------------------------------------------------------ */
/* Importação do export nativo do Apple Health (export.xml)            */
/* ------------------------------------------------------------------ */

export type AppleImportState = {
  ok: boolean;
  message: string;
  details?: string[];
  summary?: {
    daysImported: number;
    daysUpdated: number;
    activitiesAdded: number;
    firstDate: string | null;
    lastDate: string | null;
  };
};

/**
 * Recebe o resumo já agregado pelo navegador.
 *
 * O arquivo `export.xml` tem dezenas de MB e é processado no cliente; aqui só
 * chega o resultado por dia (alguns KB). Os dados brutos de saúde nunca saem
 * do dispositivo.
 */
export async function importAppleXmlAction(result: unknown): Promise<AppleImportState> {
  if (!result || typeof result !== "object") {
    return { ok: false, message: "Nenhum dado recebido." };
  }

  const parsed = result as { days?: unknown; workouts?: unknown; stats?: unknown };
  if (!Array.isArray(parsed.days) || parsed.days.length === 0) {
    return {
      ok: false,
      message: "Nenhum dia foi encontrado no arquivo. Confira se escolheu o export.xml.",
    };
  }

  let summary: ReturnType<typeof mergeAppleImport> | null = null;

  try {
    await mutateDb((db) => {
      summary = mergeAppleImport(db, result as Parameters<typeof mergeAppleImport>[1]);
      return db;
    });

    const s = summary as ReturnType<typeof mergeAppleImport> | null;
    if (!s) return { ok: false, message: "Nada foi importado." };
    refresh();

    return {
      ok: true,
      message: `${s.daysImported} dia(s) novo(s), ${s.daysUpdated} atualizado(s), ${s.activitiesAdded} treino(s).`,
      details: s.warnings,
      summary: {
        daysImported: s.daysImported,
        daysUpdated: s.daysUpdated,
        activitiesAdded: s.activitiesAdded,
        firstDate: s.firstDate,
        lastDate: s.lastDate,
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Falha ao importar.",
    };
  }
}
