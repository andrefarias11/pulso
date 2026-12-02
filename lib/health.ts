/**
 * Parser do Apple Health.
 *
 * A porta de entrada é o app **Health Auto Export**, que lê o HealthKit e
 * envia o JSON por HTTP a cada N minutos. Ele manda dois tipos de payload
 * (e é possível ter uma automação para cada):
 *
 *   { "data": { "metrics": [ { "name": "step_count", "units": "count", "data": [...] } ] } }
 *   { "data": { "workouts": [ { "name": "Running", "start": "...", "duration": 1800 } ] } }
 *
 * Este módulo traduz isso para o modelo do Pulso. Tudo é tolerante a campos
 * ausentes: a automação pode mandar só parte das métricas, e cada rodada
 * complementa o que já existe em vez de sobrescrever.
 *
 * Referência do formato: help.healthyapps.dev/en/health-auto-export/export-format
 */

import { todayInTz } from "./date";
import { maxHrFromSettings } from "./defaults";
import {
  MAX_STRAIN,
  estimateDayStrain,
  normalizeSleep,
  round1,
  strainFromZones,
  sumZones,
  zonesFromHeartRateSeries,
} from "./metrics";
import type {
  Activity,
  ActivityType,
  Database,
  DayRecord,
  HrZones,
  SleepStages,
} from "./types";

/* ------------------------------------------------------------------ */
/* Datas do Apple Health                                               */
/* ------------------------------------------------------------------ */

/**
 * Converte "2024-02-06 07:00:00 -0800" (formato do Health Auto Export)
 * em milissegundos. Date.parse não é confiável com esse formato em todos
 * os motores, então montamos o ISO à mão.
 */
export function parseHealthDate(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (raw === "") return null;

  const match = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*([+-]\d{2}:?\d{2}|Z)?$/,
  );

  if (!match) {
    const fallback = Date.parse(raw);
    return Number.isNaN(fallback) ? null : fallback;
  }

  const [, y, mo, d, h, mi, s, offset] = match;
  let zone = offset ?? "Z";
  if (zone !== "Z" && !zone.includes(":")) {
    zone = `${zone.slice(0, 3)}:${zone.slice(3)}`;
  }

  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s ?? "00"}${zone}`;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Recupera acentos de um cabeçalho HTTP.
 *
 * Headers são latin-1 por especificação, mas o Health Auto Export manda o
 * nome da automação em UTF-8. Lido como latin-1, "Pulso — métricas" vira
 * "Pulso â€" mÃ©tricas". Reinterpretamos os bytes quando o resultado é válido.
 */
export function decodeHeaderText(value: string | null): string | null {
  if (!value) return null;
  // Só tenta quando há bytes típicos de UTF-8 mal interpretado.
  if (!/[\u0080-\u00ff]/.test(value)) return value;

  const decoded = Buffer.from(value, "latin1").toString("utf8");
  // Se a conversão gerou caractere de substituição, o original era latin-1 de verdade.
  return decoded.includes("\uFFFD") ? value : decoded;
}

/** Dia local (`YYYY-MM-DD`) de um instante, no fuso do usuário. */
export function localDateKey(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

/* ------------------------------------------------------------------ */
/* Normalizações                                                       */
/* ------------------------------------------------------------------ */

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** `qty` pode vir como número ou como objeto `{ qty, units }`. */
function qtyOf(value: unknown): { qty: number | null; units: string | null } {
  const record = asRecord(value);
  if (record) {
    return { qty: num(record.qty), units: typeof record.units === "string" ? record.units : null };
  }
  return { qty: num(value), units: null };
}

/** Converte para minutos a partir da unidade declarada. */
function toMinutes(qty: number, units: string | null): number {
  const unit = (units ?? "").toLowerCase();
  if (unit === "hr" || unit === "h" || unit === "hour" || unit === "hours") return qty * 60;
  if (unit === "s" || unit === "sec" || unit === "seconds") return qty / 60;
  if (unit === "ms") return qty / 60_000;
  return qty; // já em minutos
}

/** SpO₂ pode vir 0,97 ou 97. Devolve sempre em %. */
function toPercent(qty: number): number {
  return qty <= 1.5 ? Math.round(qty * 1000) / 10 : Math.round(qty * 10) / 10;
}

/** Temperatura em °C, convertendo de °F se preciso. */
function toCelsius(qty: number, units: string | null): number {
  const unit = (units ?? "").toLowerCase();
  if (unit.includes("f")) return (qty - 32) / 1.8;
  return qty;
}

/* ------------------------------------------------------------------ */
/* Métricas                                                            */
/* ------------------------------------------------------------------ */

/** Nomes de métrica do Health Auto Export que sabemos interpretar. */
export const SUPPORTED_METRICS = [
  "step_count",
  "sleep_analysis",
  "heart_rate_variability",
  "resting_heart_rate",
  "heart_rate",
  "apple_sleeping_wrist_temperature",
  "respiratory_rate",
  "oxygen_saturation",
  "active_energy",
  "basal_energy_burned",
  "apple_exercise_time",
  "apple_stand_hour",
  "walking_running_distance",
  "vo2_max",
  "weight_body_mass",
] as const;

type DayAccumulator = {
  date: string;
  steps: number;
  activeCalories: number;
  basalCalories: number;
  exerciseMinutes: number;
  standHours: number;
  distanceKm: number;
  hrvSum: number;
  hrvCount: number;
  restingHrSum: number;
  restingHrCount: number;
  hrMin: number | null;
  hrSum: number;
  hrCount: number;
  spo2Sum: number;
  spo2Count: number;
  respSum: number;
  respCount: number;
  skinTempSum: number;
  skinTempCount: number;
  sleep: {
    totalMinutes: number;
    deep: number;
    rem: number;
    core: number;
    asleep: number;
    awake: number;
    inBed: number;
    start: number | null;
    end: number | null;
  } | null;
};

function newAccumulator(date: string): DayAccumulator {
  return {
    date,
    steps: 0,
    activeCalories: 0,
    basalCalories: 0,
    exerciseMinutes: 0,
    standHours: 0,
    distanceKm: 0,
    hrvSum: 0,
    hrvCount: 0,
    restingHrSum: 0,
    restingHrCount: 0,
    hrMin: null,
    hrSum: 0,
    hrCount: 0,
    spo2Sum: 0,
    spo2Count: 0,
    respSum: 0,
    respCount: 0,
    skinTempSum: 0,
    skinTempCount: 0,
    sleep: null,
  };
}

function ensureSleep(acc: DayAccumulator) {
  if (!acc.sleep) {
    acc.sleep = {
      totalMinutes: 0,
      deep: 0,
      rem: 0,
      core: 0,
      asleep: 0,
      awake: 0,
      inBed: 0,
      start: null,
      end: null,
    };
  }
  return acc.sleep;
}

function mergeSleepPoint(
  acc: DayAccumulator,
  point: Record<string, unknown>,
  timeZone: string,
): void {
  const sleep = ensureSleep(acc);

  const startMs =
    parseHealthDate(point.sleepStart) ??
    parseHealthDate(point.inBedStart) ??
    parseHealthDate(point.start) ??
    parseHealthDate(point.startDate) ??
    parseHealthDate(point.date);
  const endMs =
    parseHealthDate(point.sleepEnd) ??
    parseHealthDate(point.inBedEnd) ??
    parseHealthDate(point.end) ??
    parseHealthDate(point.endDate);

  if (startMs !== null) sleep.start = sleep.start === null ? startMs : Math.min(sleep.start, startMs);
  if (endMs !== null) sleep.end = sleep.end === null ? endMs : Math.max(sleep.end, endMs);

  // Formato resumido: um registro por dia, com as fases já somadas em horas.
  const totalSleep = num(point.totalSleep);
  if (totalSleep !== null) {
    const hoursToMinutes = (value: number | null) => (value === null ? 0 : Math.round(value * 60));
    sleep.totalMinutes = Math.max(sleep.totalMinutes, hoursToMinutes(totalSleep));
    sleep.deep = Math.max(sleep.deep, hoursToMinutes(num(point.deep)));
    sleep.rem = Math.max(sleep.rem, hoursToMinutes(num(point.rem)));
    sleep.core = Math.max(sleep.core, hoursToMinutes(num(point.core)));
    sleep.asleep = Math.max(sleep.asleep, hoursToMinutes(num(point.asleep)));
    sleep.awake = Math.max(sleep.awake, hoursToMinutes(num(point.awake)));
    sleep.inBed = Math.max(sleep.inBed, hoursToMinutes(num(point.inBed)));
    return;
  }

  // Formato por segmento: cada item é uma fase com duração em horas.
  const value = typeof point.value === "string" ? point.value.toLowerCase() : "";
  const qty = num(point.qty);
  const minutes = qty === null ? 0 : Math.round(qty * 60);

  if (value === "in bed") {
    sleep.inBed += minutes;
    return;
  }
  if (value === "awake") {
    sleep.awake += minutes;
    return;
  }
  if (value === "deep") {
    sleep.deep += minutes;
    sleep.totalMinutes += minutes;
    return;
  }
  if (value === "rem") {
    sleep.rem += minutes;
    sleep.totalMinutes += minutes;
    return;
  }
  if (value === "core") {
    sleep.core += minutes;
    sleep.totalMinutes += minutes;
    return;
  }
  if (value === "asleep" || value === "unspecified") {
    sleep.asleep += minutes;
    sleep.totalMinutes += minutes;
  }
}

/* ------------------------------------------------------------------ */
/* Treinos                                                             */
/* ------------------------------------------------------------------ */

const WORKOUT_TYPES: Record<string, ActivityType> = {
  running: "corrida",
  "indoor running": "corrida",
  "treadmill running": "corrida",
  walking: "caminhada",
  hiking: "caminhada",
  cycling: "ciclismo",
  "indoor cycling": "ciclismo",
  "traditional strength training": "forca",
  "functional strength training": "forca",
  "strength training": "forca",
  "high intensity interval training": "hiit",
  "hiit": "hiit",
  swimming: "natacao",
  "pool swimming": "natacao",
  "open water swimming": "natacao",
  yoga: "yoga",
  pilates: "yoga",
  "flexibility": "yoga",
  "cooldown": "yoga",
  "mind and body": "yoga",
};

const TYPE_LABELS: Record<string, string> = {
  corrida: "Corrida",
  caminhada: "Caminhada",
  ciclismo: "Pedal",
  forca: "Treino de força",
  hiit: "HIIT",
  natacao: "Natação",
  yoga: "Yoga",
  outro: "Treino",
};

function mapWorkoutType(name: string): ActivityType {
  const key = name.trim().toLowerCase();
  if (WORKOUT_TYPES[key]) return WORKOUT_TYPES[key];
  for (const [candidate, type] of Object.entries(WORKOUT_TYPES)) {
    if (key.includes(candidate)) return type;
  }
  return "outro";
}

function distanceKmOf(point: Record<string, unknown>): number | null {
  const { qty, units } = qtyOf(point.distance);
  if (qty === null) return null;
  const unit = (units ?? "km").toLowerCase();
  if (unit === "mi" || unit === "mile" || unit === "miles") return Math.round(qty * 1.60934 * 100) / 100;
  if (unit === "m" || unit === "meter" || unit === "meters") return Math.round((qty / 1000) * 100) / 100;
  return Math.round(qty * 100) / 100;
}

/** FC min/avg/max do treino, aceitando os dois formatos (objeto e campos soltos). */
function workoutHeartRate(point: Record<string, unknown>): {
  avg: number | null;
  max: number | null;
  min: number | null;
} {
  const summary = asRecord(point.heartRate);
  // Os valores vêm como { qty, units }, não como número solto.
  const avg =
    qtyOf(summary?.avg).qty ?? qtyOf(point.avgHeartRate).qty ?? qtyOf(point.averageHeartRate).qty;
  const max = qtyOf(summary?.max).qty ?? qtyOf(point.maxHeartRate).qty;
  const min = qtyOf(summary?.min).qty ?? qtyOf(point.minHeartRate).qty;
  return { avg, max, min };
}

function parseWorkout(
  point: Record<string, unknown>,
  timeZone: string,
  maxHr: number,
): Activity | null {
  const name = typeof point.name === "string" ? point.name : "Workout";
  const startMs = parseHealthDate(point.start);
  const endMs = parseHealthDate(point.end);
  const durationSeconds = num(point.duration);

  const start = startMs ?? endMs;
  if (start === null) return null;

  const durationMinutes =
    durationSeconds !== null && durationSeconds > 0
      ? Math.round(durationSeconds / 60)
      : endMs !== null && startMs !== null
        ? Math.round((endMs - startMs) / 60_000)
        : 0;

  if (durationMinutes <= 0) return null;

  const type = mapWorkoutType(name);
  const hr = workoutHeartRate(point);

  // Zonas reais, quando a automação inclui as métricas do treino.
  const hrSeries = asArray(point.heartRateData)
    .map((item) => {
      const record = asRecord(item);
      if (!record) return null;
      const at = parseHealthDate(record.date);
      const value = num(record.Avg) ?? num(record.qty) ?? num(record.Max);
      if (at === null || value === null) return null;
      return { date: at, hr: value };
    })
    .filter((v): v is { date: number; hr: number } => v !== null);

  const zones = hrSeries.length > 1 ? zonesFromHeartRateSeries(hrSeries, maxHr) : null;

  const avgHr = Math.round(hr.avg ?? (hrSeries.length > 0 ? average(hrSeries.map((r) => r.hr)) : 0));
  const maxHrSession = Math.round(hr.max ?? (hrSeries.length > 0 ? Math.max(...hrSeries.map((r) => r.hr)) : 0));
  const calories = Math.round(qtyOf(point.activeEnergyBurned).qty ?? qtyOf(point.activeEnergy).qty ?? 0);

  const id =
    typeof point.id === "string" && point.id.length > 0
      ? `health-${point.id}`
      : `health-${start}-${type}`;

  return {
    id,
    date: localDateKey(start, timeZone),
    type,
    label: TYPE_LABELS[type] ?? name,
    start: new Date(start).toISOString(),
    durationMinutes,
    avgHr,
    maxHr: maxHrSession || avgHr,
    calories,
    distanceKm: distanceKmOf(point),
    strain: zones
      ? strainFromZones(zones)
      : Math.round(Math.min(21, durationMinutes / 8) * 10) / 10,
    hrZoneMinutes: zones,
    notes: null,
  };
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/* ------------------------------------------------------------------ */
/* Resultado                                                           */
/* ------------------------------------------------------------------ */

export type HealthParseResult = {
  days: DayRecord[];
  activities: Activity[];
  metricsSeen: string[];
  metricsIgnored: string[];
  workoutsSeen: number;
  warnings: string[];
};

/**
 * Traduz um payload do Health Auto Export em dias e treinos do Pulso.
 * Não grava nada: quem chama decide como mesclar (ver `applyHealthExport`).
 */
export function parseHealthExport(
  payload: unknown,
  options: { timezone: string; maxHr: number },
): HealthParseResult {
  const { timezone, maxHr } = options;
  const warnings: string[] = [];

  const root = asRecord(payload) ?? {};
  const data = asRecord(root.data) ?? root;

  const metrics = asArray(data.metrics).concat(asArray(root.metrics));
  const workouts = asArray(data.workouts).concat(asArray(root.workouts));

  const days = new Map<string, DayAccumulator>();
  const metricsSeen: string[] = [];
  const metricsIgnored: string[] = [];

  // No formato "Summarize Data off" o sono vem em segmentos de fase. Eles
  // precisam ser reunidos em UMA noite antes de virar dia — senão o trecho
  // antes da meia-noite cai no dia anterior e a noite se parte em dois.
  const sleepSegments: { start: number | null; end: number | null; point: Record<string, unknown> }[] = [];

  const bucket = (date: string) => {
    const existing = days.get(date);
    if (existing) return existing;
    const created = newAccumulator(date);
    days.set(date, created);
    return created;
  };

  for (const raw of metrics) {
    const metric = asRecord(raw);
    if (!metric) continue;
    const name = typeof metric.name === "string" ? metric.name : "";
    if (!name) continue;

    const supported = (SUPPORTED_METRICS as readonly string[]).includes(name);
    if (!supported) {
      if (!metricsIgnored.includes(name)) metricsIgnored.push(name);
      continue;
    }
    if (!metricsSeen.includes(name)) metricsSeen.push(name);

    const units = typeof metric.units === "string" ? metric.units : null;

    for (const item of asArray(metric.data)) {
      const point = asRecord(item);
      if (!point) continue;

      // Sono tem regra própria: o dia é o da manhã em que você acordou.
      if (name === "sleep_analysis") {
        const isSummarized = num(point.totalSleep) !== null;

        if (isSummarized) {
          const endMs =
            parseHealthDate(point.sleepEnd) ??
            parseHealthDate(point.end) ??
            parseHealthDate(point.endDate);
          const anchor = endMs ?? parseHealthDate(point.date) ?? parseHealthDate(point.start);
          if (anchor === null) continue;
          mergeSleepPoint(bucket(localDateKey(anchor, timezone)), point, timezone);
          continue;
        }

        sleepSegments.push({
          start:
            parseHealthDate(point.start) ??
            parseHealthDate(point.startDate) ??
            parseHealthDate(point.date),
          end: parseHealthDate(point.end) ?? parseHealthDate(point.endDate),
          point,
        });
        continue;
      }

      const at = parseHealthDate(point.date) ?? parseHealthDate(point.start);
      if (at === null) continue;
      const date = localDateKey(at, timezone);
      const acc = bucket(date);

      switch (name) {
        case "step_count": {
          const qty = num(point.qty);
          if (qty !== null) acc.steps += Math.round(qty);
          break;
        }
        case "active_energy": {
          const qty = num(point.qty);
          if (qty !== null) acc.activeCalories += Math.round(qty);
          break;
        }
        case "basal_energy_burned": {
          const qty = num(point.qty);
          if (qty !== null) acc.basalCalories += Math.round(qty);
          break;
        }
        case "apple_exercise_time": {
          const qty = num(point.qty);
          if (qty !== null) acc.exerciseMinutes += Math.round(toMinutes(qty, units ?? "min"));
          break;
        }
        case "apple_stand_hour": {
          const qty = num(point.qty);
          if (qty !== null) acc.standHours += Math.round(qty);
          break;
        }
        case "walking_running_distance": {
          const qty = num(point.qty);
          if (qty === null) break;
          const unit = (units ?? "km").toLowerCase();
          const km = unit.startsWith("mi") ? qty * 1.60934 : unit === "m" ? qty / 1000 : qty;
          acc.distanceKm += km;
          break;
        }
        case "heart_rate_variability": {
          // SDNN em ms. Média do dia.
          const qty = num(point.qty);
          if (qty !== null && qty > 0) {
            acc.hrvSum += qty;
            acc.hrvCount += 1;
          }
          break;
        }
        case "resting_heart_rate": {
          const qty = num(point.qty);
          if (qty !== null && qty > 0) {
            acc.restingHrSum += qty;
            acc.restingHrCount += 1;
          }
          break;
        }
        case "heart_rate": {
          // Pode vir {Min, Avg, Max} (resumido) ou {qty} (leitura solta).
          const avg = num(point.Avg) ?? num(point.qty);
          const min = num(point.Min);
          if (avg !== null && avg > 0) {
            acc.hrSum += avg;
            acc.hrCount += 1;
          }
          if (min !== null && min > 0) {
            acc.hrMin = acc.hrMin === null ? min : Math.min(acc.hrMin, min);
          }
          break;
        }
        case "oxygen_saturation": {
          const qty = num(point.qty);
          if (qty !== null && qty > 0) {
            acc.spo2Sum += toPercent(qty);
            acc.spo2Count += 1;
          }
          break;
        }
        case "respiratory_rate": {
          const qty = num(point.qty);
          if (qty !== null && qty > 0) {
            acc.respSum += qty;
            acc.respCount += 1;
          }
          break;
        }
        case "apple_sleeping_wrist_temperature": {
          const qty = num(point.qty);
          if (qty !== null) {
            acc.skinTempSum += toCelsius(qty, units);
            acc.skinTempCount += 1;
          }
          break;
        }
        default:
          break;
      }
    }
  }

  /* --------------------- Noites a partir dos segmentos ---------------- */

  if (sleepSegments.length > 0) {
    // Ordena e quebra em noites: um intervalo maior que 4h separa duas noites.
    const ordered = [...sleepSegments].sort(
      (a, b) => (a.start ?? a.end ?? 0) - (b.start ?? b.end ?? 0),
    );

    const sessions: typeof ordered[] = [];
    let current: typeof ordered = [];

    for (const segment of ordered) {
      const at = segment.start ?? segment.end ?? 0;
      const previousEnd = current.length > 0 ? (current[current.length - 1].end ?? 0) : null;

      if (previousEnd !== null && at - previousEnd > 4 * 3_600_000) {
        sessions.push(current);
        current = [];
      }
      current.push(segment);
    }
    if (current.length > 0) sessions.push(current);

    for (const session of sessions) {
      const endMs = session.reduce<number | null>(
        (max, seg) => (seg.end === null ? max : max === null ? seg.end : Math.max(max, seg.end)),
        null,
      );
      const startMs = session.reduce<number | null>(
        (min, seg) => (seg.start === null ? min : min === null ? seg.start : Math.min(min, seg.start)),
        null,
      );
      const anchor = endMs ?? startMs;
      if (anchor === null) continue;

      // A noite pertence ao dia em que você acordou.
      const acc = bucket(localDateKey(anchor, timezone));
      for (const segment of session) {
        mergeSleepPoint(acc, segment.point, timezone);
      }
      const sleep = acc.sleep;
      if (sleep) {
        if (startMs !== null) sleep.start = sleep.start === null ? startMs : Math.min(sleep.start, startMs);
        if (endMs !== null) sleep.end = sleep.end === null ? endMs : Math.max(sleep.end, endMs);
      }
    }
  }

  const activities: Activity[] = [];
  for (const raw of workouts) {
    const point = asRecord(raw);
    if (!point) continue;
    const activity = parseWorkout(point, timezone, maxHr);
    if (activity) activities.push(activity);
  }

  /* ------------------------ Monta os dias ------------------------- */

  const result: DayRecord[] = [];

  for (const acc of days.values()) {
    const sleep = acc.sleep;
    const sleepRecord = sleep && sleep.totalMinutes > 0
      ? (() => {
          const stages: SleepStages = {
            deep: sleep.deep,
            rem: sleep.rem,
            // "core" e "asleep" são o miolo do sono; no Pulso viram "leve".
            light: sleep.core + sleep.asleep,
            awake: sleep.awake,
          };
          const inBed = sleep.inBed > 0 ? sleep.inBed : sleep.totalMinutes + sleep.awake;
          const efficiency =
            inBed > 0 ? Math.round(Math.min(100, (sleep.totalMinutes / inBed) * 100)) : 92;
          return normalizeSleep({
            totalMinutes: sleep.totalMinutes,
            efficiency,
            stages,
            bedtime: sleep.start !== null ? new Date(sleep.start).toISOString() : null,
            wakeTime: sleep.end !== null ? new Date(sleep.end).toISOString() : null,
            restingHr: acc.restingHrCount > 0 ? Math.round(acc.restingHrSum / acc.restingHrCount) : null,
            respiratoryRate:
              acc.respCount > 0 ? Math.round((acc.respSum / acc.respCount) * 10) / 10 : null,
            hrv: acc.hrvCount > 0 ? Math.round(acc.hrvSum / acc.hrvCount) : null,
          });
        })()
      : null;

    const hrv = acc.hrvCount > 0 ? Math.round(acc.hrvSum / acc.hrvCount) : null;
    const restingHr =
      acc.restingHrCount > 0
        ? Math.round(acc.restingHrSum / acc.restingHrCount)
        : // Sem a métrica dedicada, a menor FC do dia é um bom substituto.
          acc.hrMin !== null
          ? Math.round(acc.hrMin)
          : null;

    const recovery =
      hrv !== null || restingHr !== null
        ? {
            score: 0,
            hrv: hrv ?? 0,
            restingHr: restingHr ?? 0,
            respiratoryRate:
              acc.respCount > 0 ? Math.round((acc.respSum / acc.respCount) * 10) / 10 : null,
            spo2: acc.spo2Count > 0 ? Math.round(acc.spo2Sum / acc.spo2Count) : null,
            skinTempDelta: null as number | null,
          }
        : null;

    // A temperatura da pele do Apple Health é absoluta; o Pulso trabalha com
    // desvio da linha de base. Guardamos o valor e deixamos o desvio para
    // quando houver histórico (ver lib/health-baseline abaixo).
    const skinTempAbsolute = acc.skinTempCount > 0 ? acc.skinTempSum / acc.skinTempCount : null;

    // Zonas do dia só existem se algum treino trouxe a série de FC; o ajuste
    // acontece depois, quando os treinos já foram parseados.
    const strain = estimateDayStrain({
      zones: null,
      activeCalories: acc.activeCalories > 0 ? acc.activeCalories : null,
      steps: acc.steps > 0 ? acc.steps : null,
    });

    result.push({
      date: acc.date,
      sleep: sleepRecord,
      recovery,
      strain: {
        score: strain.score,
        activeCalories: acc.activeCalories,
        hrZoneMinutes: { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 },
      },
      steps: acc.steps,
      calories: acc.activeCalories + acc.basalCalories,
      stress: null,
      source: "apple-health",
      updatedAt: new Date().toISOString(),
      skinTempC: skinTempAbsolute,
    });
  }

  if (metrics.length === 0 && workouts.length === 0) {
    warnings.push(
      "Payload sem 'metrics' nem 'workouts'. Confira se a automação está em JSON e com o tipo de dado certo.",
    );
  }

  return {
    days: result,
    activities,
    metricsSeen,
    metricsIgnored,
    workoutsSeen: workouts.length,
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Mesclagem no banco                                                  */
/* ------------------------------------------------------------------ */

/** Mescla sem apagar o que já existe: campos ausentes não sobrescrevem. */
export function mergeHealthDays(db: Database, incoming: DayRecord[]): Database {
  for (const day of incoming) {
    const existing = db.days[day.date];
    if (!existing) {
      db.days[day.date] = day;
      continue;
    }

    const merged: DayRecord = {
      ...existing,
      sleep: day.sleep ?? existing.sleep,
      recovery: day.recovery
        ? {
            score: existing.recovery?.score ?? 0,
            hrv: day.recovery.hrv || existing.recovery?.hrv || 0,
            restingHr: day.recovery.restingHr || existing.recovery?.restingHr || 0,
            respiratoryRate: day.recovery.respiratoryRate ?? existing.recovery?.respiratoryRate ?? null,
            spo2: day.recovery.spo2 ?? existing.recovery?.spo2 ?? null,
            skinTempDelta: day.recovery.skinTempDelta ?? existing.recovery?.skinTempDelta ?? null,
          }
        : existing.recovery,
      strain:
        day.strain && day.strain.score > 0
          ? {
              score: Math.max(day.strain.score, existing.strain?.score ?? 0),
              activeCalories: day.strain.activeCalories || existing.strain?.activeCalories || 0,
              hrZoneMinutes:
                sumZones(day.strain.hrZoneMinutes) > 0
                  ? day.strain.hrZoneMinutes
                  : (existing.strain?.hrZoneMinutes ?? { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 }),
            }
          : existing.strain,
      steps: day.steps > 0 ? day.steps : existing.steps,
      calories: day.calories > 0 ? day.calories : existing.calories,
      source: day.source,
      updatedAt: day.updatedAt,
    };

    db.days[day.date] = merged;
  }

  return db;
}

/** Insere treinos novos, ignorando os que já existem (id estável do Health). */
export function mergeHealthActivities(db: Database, incoming: Activity[]): number {
  const known = new Set(db.activities.map((a) => a.id));
  const fresh = incoming.filter((a) => !known.has(a.id));
  if (fresh.length > 0) db.activities = [...db.activities, ...fresh];
  return fresh.length;
}

/** Aplica um payload completo (dias + treinos) no banco. */
export function applyHealthExport(
  db: Database,
  payload: unknown,
  options?: { timezone?: string },
): HealthParseResult & { activitiesAdded: number } {
  const timezone = options?.timezone ?? db.settings.timezone;
  const parsed = parseHealthExport(payload, {
    timezone,
    maxHr: maxHrFromSettings(db.settings),
  });

  mergeHealthDays(db, parsed.days);
  const activitiesAdded = mergeHealthActivities(db, parsed.activities);

  // Métricas e treinos chegam em automações separadas, então as zonas do dia
  // precisam ser recalculadas a partir de TODOS os treinos do banco — não só
  // dos que vieram neste payload.
  const touched = new Set<string>([
    ...parsed.days.map((d) => d.date),
    ...parsed.activities.map((a) => a.date),
  ]);
  for (const date of touched) recomputeDayStrain(db, date);

  applySkinTempBaseline(db, parsed.days.map((d) => d.date));

  return { ...parsed, activitiesAdded };
}

/**
 * Recalcula o esforço de um dia somando as zonas de todos os treinos daquele
 * dia. Se nenhum treino trouxe zonas, cai para energia ativa e depois passos.
 */
export function recomputeDayStrain(db: Database, date: string): void {
  const day = db.days[date];
  if (!day) return;

  const zones = db.activities
    .filter((a) => a.date === date && a.hrZoneMinutes)
    .reduce<HrZones>(
      (acc, activity) => {
        const z = activity.hrZoneMinutes!;
        return {
          z1: acc.z1 + z.z1,
          z2: acc.z2 + z.z2,
          z3: acc.z3 + z.z3,
          z4: acc.z4 + z.z4,
          z5: acc.z5 + z.z5,
        };
      },
      { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 },
    );

  const hasZones = sumZones(zones) > 0;
  const activeCalories = day.strain?.activeCalories ?? 0;

  // Sem zonas reais, o esforço do dia já foi estimado na ingestão; não
  // sobrescrevemos com um valor menor vindo de outro caminho.
  if (!hasZones) {
    if (day.strain && day.strain.score > 0) return;
    const fallback = estimateDayStrain({
      activeCalories: activeCalories > 0 ? activeCalories : null,
      steps: day.steps > 0 ? day.steps : null,
    });
    if (fallback.score > 0) {
      day.strain = {
        score: fallback.score,
        activeCalories,
        hrZoneMinutes: day.strain?.hrZoneMinutes ?? { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 },
      };
    }
    return;
  }

  // Zonas e energia medem o mesmo dia por caminhos diferentes: as zonas
  // enxergam a intensidade dentro do treino, a energia enxerga o dia inteiro
  // (inclusive o que não foi treino). Ficamos com o maior dos dois para não
  // jogar informação fora quando uma das duas fontes vem incompleta.
  const fromEnergy = estimateDayStrain({
    activeCalories: activeCalories > 0 ? activeCalories : null,
    steps: day.steps > 0 ? day.steps : null,
  }).score;

  day.strain = {
    score: round1(Math.min(MAX_STRAIN, Math.max(strainFromZones(zones), fromEnergy))),
    activeCalories,
    hrZoneMinutes: zones,
  };
}

/**
 * O Apple Health entrega a temperatura do pulso em valor absoluto; o Pulso
 * trabalha com o desvio em relação à sua própria linha de base (como o WHOOP).
 * Calculamos o desvio aqui, com a média dos 14 dias anteriores.
 */
export function applySkinTempBaseline(db: Database, dates: string[]): void {
  const sorted = [...new Set(dates)].sort();

  for (const date of sorted) {
    const day = db.days[date];
    const absolute = day?.skinTempC;
    if (!day || !day.recovery || absolute === null || absolute === undefined) continue;

    const previous = Object.values(db.days)
      .filter((d) => d.date < date && typeof d.skinTempC === "number")
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 14)
      .map((d) => d.skinTempC as number);

    if (previous.length < 3) continue; // base pequena demais para ser útil

    const baseline = previous.reduce((a, b) => a + b, 0) / previous.length;
    day.recovery.skinTempDelta = Math.round((absolute - baseline) * 10) / 10;
  }
}

/** Data de hoje no fuso configurado — usada quando o payload não traz data. */
export function healthToday(db: Database): string {
  return todayInTz(db.settings.timezone);
}
