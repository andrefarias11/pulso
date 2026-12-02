/**
 * Ingestão de dados.
 *
 * Aceita payloads "aninhados" (do jeito que o Pulso pensa) e também
 * payloads "achatados" (do jeito que o Atalho do iOS e planilhas exportam).
 * Isso evita que você precise escrever JSON aninhado no celular.
 */

import { todayInTz } from "./date";
import { maxHrFromSettings } from "./defaults";
import { normalizeSleep, strainFromActiveEnergy, strainFromSession, strainFromZones } from "./metrics";
import type {
  Activity,
  ActivityType,
  Database,
  DayRecord,
  HrZones,
} from "./types";

type Json = Record<string, unknown>;

export class IngestError extends Error {}

const ACTIVITY_TYPES: ActivityType[] = [
  "corrida",
  "caminhada",
  "ciclismo",
  "forca",
  "natacao",
  "hiit",
  "yoga",
  "outro",
];

const TYPE_ALIASES: Record<string, ActivityType> = {
  run: "corrida",
  running: "corrida",
  corrida: "corrida",
  walk: "caminhada",
  walking: "caminhada",
  caminhada: "caminhada",
  bike: "ciclismo",
  cycling: "ciclismo",
  ciclismo: "ciclismo",
  pedal: "ciclismo",
  strength: "forca",
  "strength training": "forca",
  weight: "forca",
  forca: "forca",
  força: "forca",
  "musculação": "forca",
  musculacao: "forca",
  swim: "natacao",
  swimming: "natacao",
  natacao: "natacao",
  natação: "natacao",
  hiit: "hiit",
  interval: "hiit",
  yoga: "yoga",
  other: "outro",
  outro: "outro",
};

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    // Aceita "1.234,5" (pt-BR) e "1,234.5" (en).
    const cleaned = value.trim().replace(/\s/g, "");
    if (cleaned === "") return null;
    let normalized = cleaned;
    if (cleaned.includes(",") && cleaned.includes(".")) {
      normalized =
        cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
          ? cleaned.replace(/\./g, "").replace(",", ".")
          : cleaned.replace(/,/g, "");
    } else if (cleaned.includes(",")) {
      normalized = cleaned.replace(",", ".");
    } else if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      // "8.200" no padrão brasileiro é oito mil e duzentos, não 8,2.
      normalized = cleaned.replace(/\./g, "");
    }
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function pickNum(source: Json | undefined, keys: string[]): number | null {
  if (!source) return null;
  for (const key of keys) {
    const value = num(source[key]);
    if (value !== null) return value;
  }
  return null;
}

function pickStr(source: Json | undefined, keys: string[]): string | null {
  if (!source) return null;
  for (const key of keys) {
    const value = str(source[key]);
    if (value !== null) return value;
  }
  return null;
}

function asObject(value: unknown): Json | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : undefined;
}

function normalizeDate(value: unknown, fallback: string): string {
  const raw = str(value);
  if (!raw) return fallback;

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  // DD/MM/YYYY
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  // ISO com hora
  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (iso) return iso[1];

  return fallback;
}

function normalizeZones(source: Json | undefined, flat: Json): HrZones | null {
  const nested = asObject(source?.hrZoneMinutes) ?? asObject(flat.hrZoneMinutes);
  const get = (key: keyof HrZones) =>
    num(nested?.[key]) ?? num(source?.[key]) ?? num(flat[key]) ?? 0;

  const zones: HrZones = {
    z1: get("z1"),
    z2: get("z2"),
    z3: get("z3"),
    z4: get("z4"),
    z5: get("z5"),
  };

  const any = zones.z1 + zones.z2 + zones.z3 + zones.z4 + zones.z5;
  return any > 0 ? zones : null;
}

function normalizeActivity(raw: Json, date: string, maxHr: number): Activity | null {
  const typeRaw = (pickStr(raw, ["type", "tipo", "activity", "sport"]) ?? "outro").toLowerCase();
  const type = TYPE_ALIASES[typeRaw] ?? (ACTIVITY_TYPES.includes(typeRaw as ActivityType) ? (typeRaw as ActivityType) : "outro");

  const duration = pickNum(raw, ["durationMinutes", "duracao", "duration", "minutos"]);
  const avgHr = pickNum(raw, ["avgHr", "avg_hr", "fcMedia", "fc_media", "heartRate"]) ?? 0;
  const maxHrSession = pickNum(raw, ["maxHr", "max_hr", "fcMaxima", "fc_maxima"]) ?? Math.round(avgHr * 1.1);
  if (!duration || duration <= 0) return null;

  const zones = normalizeZones(raw, raw);
  const startRaw = pickStr(raw, ["start", "inicio", "início", "startTime"]);
  const start = startRaw && !Number.isNaN(Date.parse(startRaw))
    ? new Date(startRaw).toISOString()
    : new Date(`${date}T07:00:00`).toISOString();

  return {
    id: `${date}-${type}-${Math.random().toString(36).slice(2, 8)}`,
    date,
    type,
    label: pickStr(raw, ["label", "nome", "name"]) ?? labelForType(type),
    start,
    durationMinutes: Math.round(duration),
    avgHr: Math.round(avgHr),
    maxHr: Math.round(maxHrSession),
    calories: Math.round(pickNum(raw, ["calories", "calorias", "kcal"]) ?? duration * 8),
    distanceKm: pickNum(raw, ["distanceKm", "distance_km", "distancia", "distância", "km"]),
    strain: zones ? strainFromZones(zones) : strainFromSession(avgHr, duration, 58, maxHr),
    hrZoneMinutes: zones,
    notes: pickStr(raw, ["notes", "nota", "observacao"]),
  };
}

export function labelForType(type: ActivityType): string {
  switch (type) {
    case "corrida":
      return "Corrida";
    case "caminhada":
      return "Caminhada";
    case "ciclismo":
      return "Pedal";
    case "forca":
      return "Treino de força";
    case "natacao":
      return "Natação";
    case "hiit":
      return "HIIT";
    case "yoga":
      return "Yoga";
    default:
      return "Treino";
  }
}

export type IngestResult = {
  date: string;
  updated: string[];
  activitiesAdded: number;
  skipped: string[];
};

/**
 * Aplica um payload de ingestão no banco.
 * Atualização é parcial: campos ausentes preservam o que já existia.
 */
export function applyIngest(
  db: Database,
  payload: unknown,
  options?: { source?: string },
): IngestResult {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new IngestError("O corpo da requisição precisa ser um objeto JSON.");
  }

  const body = payload as Json;
  const timezone = db.settings.timezone;
  const date = normalizeDate(body.date ?? body.data ?? body.day, todayInTz(timezone));

  const sleepRaw = asObject(body.sleep) ?? asObject(body.sono);
  const recoveryRaw = asObject(body.recovery) ?? asObject(body.recuperacao) ?? asObject(body.recuperação);
  const strainRaw = asObject(body.strain) ?? asObject(body.esforco) ?? asObject(body.esforço);

  const existing: DayRecord =
    db.days[date] ??
    ({
      date,
      sleep: null,
      recovery: null,
      strain: null,
      steps: 0,
      calories: 0,
      stress: null,
      source: options?.source ?? "api",
      updatedAt: new Date().toISOString(),
    } satisfies DayRecord);

  const updated: string[] = [];
  const next: DayRecord = { ...existing, date };

  /* ------------------------------- Sono -------------------------------- */
  const sleepMinutes =
    pickNum(sleepRaw, ["totalMinutes", "total_minutes", "minutos", "minutes", "duration"]) ??
    pickNum(body, ["sleep_minutes", "sleepMinutes", "sono_minutos", "sleep"]);
  const deep = pickNum(sleepRaw, ["deep", "profundo"]) ?? pickNum(body, ["deep_sleep_minutes"]);
  const rem = pickNum(sleepRaw, ["rem"]) ?? pickNum(body, ["rem_sleep_minutes"]);
  const light = pickNum(sleepRaw, ["light", "leve"]) ?? pickNum(body, ["light_sleep_minutes"]);
  const awake = pickNum(sleepRaw, ["awake", "acordado"]);

  if (sleepMinutes !== null || deep !== null || rem !== null || light !== null) {
    const total = sleepMinutes !== null ? Math.round(sleepMinutes) : Math.round((deep ?? 0) + (rem ?? 0) + (light ?? 0));
    // Se o total vier pronto e o "leve" não, ele é o que sobra.
    const lightMinutes =
      light ?? (total > 0 ? Math.max(0, total - Math.round(deep ?? 0) - Math.round(rem ?? 0)) : 0);
    const stages = {
      deep: Math.round(deep ?? 0),
      rem: Math.round(rem ?? 0),
      light: Math.round(lightMinutes),
      awake: Math.round(awake ?? 0),
    };
    const efficiency =
      pickNum(sleepRaw, ["efficiency", "eficiencia", "eficiência"]) ??
      pickNum(body, ["sleep_efficiency"]) ??
      (total > 0 ? 92 : 0);

    next.sleep = normalizeSleep({
      totalMinutes: total,
      efficiency,
      stages,
      score: pickNum(sleepRaw, ["score", "nota"]) ?? undefined,
      bedtime: pickStr(sleepRaw, ["bedtime", "dormiu", "sleepStart"]),
      wakeTime: pickStr(sleepRaw, ["wakeTime", "acordou", "sleepEnd"]),
      restingHr: pickNum(sleepRaw, ["restingHr", "resting_hr"]),
      respiratoryRate: pickNum(sleepRaw, ["respiratoryRate", "respiratory_rate"]),
      hrv: pickNum(sleepRaw, ["hrv"]),
    });
    updated.push("sono");
  }

  /* ---------------------------- Recuperação ---------------------------- */
  /*
   * Zero não é medição válida para estes sinais. No Atalhos do iOS, uma
   * variável que não coletou nada costuma chegar como "0" — e antes isso
   * criava um registro de recuperação com FC de repouso 0 bpm.
   */
  const positive = (value: number | null): number | null => (value !== null && value > 0 ? value : null);

  const hrv = positive(pickNum(recoveryRaw, ["hrv", "vfc", "hrv_ms"]) ?? pickNum(body, ["hrv", "vfc"]));
  const restingHr = positive(
    pickNum(recoveryRaw, ["restingHr", "resting_hr", "rhr", "fcRepouso"]) ??
      pickNum(body, ["resting_hr", "restingHr", "rhr", "fc_repouso"]),
  );
  const spo2 = pickNum(recoveryRaw, ["spo2", "SpO2", "oxigenio"]) ?? pickNum(body, ["spo2"]);
  const respiratoryRate =
    pickNum(recoveryRaw, ["respiratoryRate", "respiratory_rate", "respiracao"]) ??
    pickNum(body, ["respiratory_rate", "respiratoryRate"]);
  const skinTempDelta =
    pickNum(recoveryRaw, ["skinTempDelta", "skin_temp", "temperatura"]) ??
    pickNum(body, ["skin_temp_delta", "skinTempDelta"]);
  const recoveryDirect = pickNum(recoveryRaw, ["score", "nota"]) ?? pickNum(body, ["recovery_score"]);

  if (
    hrv !== null ||
    restingHr !== null ||
    spo2 !== null ||
    respiratoryRate !== null ||
    recoveryDirect !== null
  ) {
    const previous = next.recovery;
    next.recovery = {
      score: recoveryDirect ?? previous?.score ?? 0,
      hrv: hrv ?? previous?.hrv ?? 0,
      restingHr: restingHr ?? previous?.restingHr ?? 0,
      respiratoryRate: respiratoryRate ?? previous?.respiratoryRate ?? null,
      spo2: spo2 ?? previous?.spo2 ?? null,
      skinTempDelta: skinTempDelta ?? previous?.skinTempDelta ?? null,
    };
    updated.push("recuperação");
  }

  /* ------------------------------ Esforço ------------------------------ */
  const zones = normalizeZones(strainRaw, body);
  const strainDirect = pickNum(strainRaw, ["score", "nota"]) ?? pickNum(body, ["strain_score"]);
  const activeCalories = positive(
    pickNum(strainRaw, ["activeCalories", "active_calories", "caloriasAtivas"]) ??
      pickNum(body, ["active_calories"]),
  );

  /*
   * Energia ativa sozinha também é dado de esforço: o Atalho do iOS manda
   * `active_calories` sem zonas de FC. Antes, sem zonas nem nota, esse valor
   * era descartado em silêncio e o esforço do dia ficava zerado.
   */
  if (zones || strainDirect !== null || activeCalories !== null) {
    const zonesForScore = zones ?? next.strain?.hrZoneMinutes ?? { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
    const score =
      strainDirect ??
      (zones
        ? strainFromZones(zones)
        : activeCalories !== null
          ? strainFromActiveEnergy(activeCalories)
          : next.strain?.score ?? 0);

    next.strain = {
      score,
      activeCalories: activeCalories ?? next.strain?.activeCalories ?? 0,
      hrZoneMinutes: zonesForScore,
    };
    updated.push("esforço");
  }

  /* ------------------------------- Básico ------------------------------ */
  const steps = pickNum(body, ["steps", "passos"]) ?? pickNum(asObject(body.basics), ["steps"]);
  const calories = pickNum(body, ["calories", "calorias", "kcal"]);
  const stress = pickNum(body, ["stress", "estresse"]);

  if (steps !== null) {
    next.steps = Math.round(steps);
    updated.push("passos");
  }
  if (calories !== null) {
    next.calories = Math.round(calories);
    updated.push("calorias");
  }
  if (stress !== null) {
    next.stress = Math.round(stress);
    updated.push("estresse");
  }

  /* ------------------------------ Treinos ------------------------------ */
  const maxHr = maxHrFromSettings(db.settings);
  const activitiesRaw = Array.isArray(body.activities)
    ? body.activities
    : Array.isArray(body.treinos)
      ? body.treinos
      : [];

  const newActivities: Activity[] = [];
  for (const item of activitiesRaw) {
    const obj = asObject(item);
    if (!obj) continue;
    const activity = normalizeActivity(obj, date, maxHr);
    if (activity) newActivities.push(activity);
  }

  if (updated.length === 0 && newActivities.length === 0) {
    throw new IngestError(
      "Nenhum campo reconhecido. Envie pelo menos um de: steps, sleep_minutes, hrv, resting_hr, z1..z5 ou activities.",
    );
  }

  next.updatedAt = new Date().toISOString();
  next.source = options?.source ?? str(body.source) ?? existing.source;

  db.days[date] = next;
  if (newActivities.length > 0) {
    db.activities = [...db.activities, ...newActivities];
  }

  return {
    date,
    updated,
    activitiesAdded: newActivities.length,
    skipped: [],
  };
}
