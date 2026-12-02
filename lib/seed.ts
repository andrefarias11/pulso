/**
 * Dados de demonstração.
 *
 * Servem para você abrir o app e ver o painel cheio antes de sincronizar
 * qualquer coisa. São gerados de forma determinística a partir da data:
 * o mesmo dia sempre produz os mesmos números, então o painel não "pula"
 * a cada recarregamento.
 *
 * Apague com o botão "Recomeçar do zero" em Conexões.
 */

import { addDays, todayInTz } from "./date";
import { sleepScore, strainFromZones, sumZones } from "./metrics";
import type { Activity, ActivityType, DayRecord, HrZones, SleepStages } from "./types";
import { DEFAULT_PLAN, DEFAULT_SETTINGS } from "./defaults";
import type { Database } from "./types";

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Gerador pseudoaleatório determinístico (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function between(rand: () => number, min: number, max: number): number {
  return min + rand() * (max - min);
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length) % items.length];
}

const ACTIVITY_TEMPLATES: {
  type: ActivityType;
  label: string;
  minDuration: number;
  maxDuration: number;
  hrRange: [number, number];
  withDistance: boolean;
}[] = [
  { type: "forca", label: "Treino de força", minDuration: 45, maxDuration: 70, hrRange: [118, 138], withDistance: false },
  { type: "corrida", label: "Corrida", minDuration: 25, maxDuration: 55, hrRange: [148, 168], withDistance: true },
  { type: "caminhada", label: "Caminhada", minDuration: 30, maxDuration: 60, hrRange: [98, 118], withDistance: true },
  { type: "hiit", label: "HIIT", minDuration: 18, maxDuration: 32, hrRange: [155, 175], withDistance: false },
  { type: "ciclismo", label: "Pedal", minDuration: 40, maxDuration: 90, hrRange: [130, 152], withDistance: true },
  { type: "natacao", label: "Natação", minDuration: 30, maxDuration: 50, hrRange: [132, 150], withDistance: true },
  { type: "yoga", label: "Yoga", minDuration: 30, maxDuration: 55, hrRange: [88, 105], withDistance: false },
];

function zonesFor(avgHr: number, duration: number, maxHr: number, rand: () => number): HrZones {
  // Distribui a duração entre as zonas de acordo com a intensidade média.
  const pct = avgHr / maxHr;
  const weights =
    pct > 0.85
      ? [0.05, 0.1, 0.2, 0.35, 0.3]
      : pct > 0.75
        ? [0.1, 0.2, 0.35, 0.25, 0.1]
        : pct > 0.65
          ? [0.2, 0.35, 0.3, 0.12, 0.03]
          : [0.4, 0.35, 0.18, 0.06, 0.01];

  const jitter = () => 0.9 + rand() * 0.2;
  const minutes = weights.map((w) => Math.round(duration * w * jitter()));
  return {
    z1: minutes[0],
    z2: minutes[1],
    z3: minutes[2],
    z4: minutes[3],
    z5: minutes[4],
  };
}

function makeDay(date: string, rand: () => number, maxHr: number): DayRecord {
  // Sono
  const totalMinutes = Math.round(between(rand, 330, 500));
  const efficiency = Math.round(between(rand, 84, 97));
  const deep = Math.round(totalMinutes * between(rand, 0.14, 0.24));
  const rem = Math.round(totalMinutes * between(rand, 0.17, 0.26));
  const awake = Math.round(totalMinutes * between(rand, 0.01, 0.05));
  const light = Math.max(0, totalMinutes - deep - rem);
  const stages: SleepStages = { deep, rem, light, awake };

  const bedtimeHour = between(rand, 22.4, 24.6); // 22:24 até 00:36
  const wake = bedtimeHour + totalMinutes / 60;
  const bedtimeIso = new Date(`${date}T00:00:00`).toISOString();
  const bedtime = new Date(new Date(bedtimeIso).getTime() + bedtimeHour * 3_600_000).toISOString();
  const wakeTime = new Date(new Date(bedtimeIso).getTime() + wake * 3_600_000).toISOString();

  const hrv = Math.round(between(rand, 48, 92));
  const restingHr = Math.round(between(rand, 50, 61));
  const respiratoryRate = Number(between(rand, 13.2, 16.1).toFixed(1));

  const steps = Math.round(between(rand, 1800, 13500));
  const calories = Math.round(between(rand, 240, 780));

  // Esforço: combina um treino (às vezes) com o gasto de passos.
  const hasWorkout = rand() > 0.38;
  const template = pick(rand, ACTIVITY_TEMPLATES);
  const duration = Math.round(between(rand, template.minDuration, template.maxDuration));
  const avgHr = Math.round(between(rand, template.hrRange[0], template.hrRange[1]));

  const zones = hasWorkout
    ? zonesFor(avgHr, duration, maxHr, rand)
    : { z1: Math.round(steps / 400), z2: Math.round(steps / 1600), z3: 0, z4: 0, z5: 0 };

  const strain = strainFromZones(zones);
  const activeCalories = Math.round(calories * between(rand, 0.4, 0.7));

  return {
    date,
    sleep: {
      totalMinutes,
      efficiency,
      score: sleepScore(totalMinutes, efficiency, stages),
      stages,
      bedtime,
      wakeTime,
      restingHr,
      respiratoryRate,
      hrv,
    },
    recovery: {
      score: 0, // recalculado no painel com a linha de base real
      hrv,
      restingHr,
      respiratoryRate,
      spo2: Math.round(between(rand, 95, 99)),
      skinTempDelta: Number(between(rand, -0.4, 0.6).toFixed(1)),
    },
    strain: {
      score: strain,
      activeCalories,
      hrZoneMinutes: zones,
    },
    steps,
    calories,
    stress: Math.round(between(rand, 18, 72)),
    source: "demo",
    updatedAt: new Date(`${date}T12:00:00`).toISOString(),
  };
}

function makeActivity(date: string, rand: () => number, maxHr: number): Activity {
  const template = pick(rand, ACTIVITY_TEMPLATES);
  const duration = Math.round(between(rand, template.minDuration, template.maxDuration));
  const avgHr = Math.round(between(rand, template.hrRange[0], template.hrRange[1]));
  const maxHrSession = Math.min(maxHr, avgHr + Math.round(between(rand, 8, 26)));
  const morning = rand() > 0.45;
  const hour = morning ? 6 : 18;
  const minute = Math.floor(between(rand, 0, 59));
  const start = new Date(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00-03:00`);

  const zones = zonesFor(avgHr, duration, maxHr, rand);
  const kmPerHour =
    template.type === "corrida" ? between(rand, 8.5, 12.5)
    : template.type === "ciclismo" ? between(rand, 18, 28)
    : template.type === "caminhada" ? between(rand, 4.5, 6)
    : template.type === "natacao" ? between(rand, 1.6, 2.4)
    : 0;

  return {
    id: `demo-${date}-${hour}`,
    date,
    type: template.type,
    label: template.label,
    start: start.toISOString(),
    durationMinutes: duration,
    avgHr,
    maxHr: maxHrSession,
    calories: Math.round(duration * between(rand, 6, 11)),
    distanceKm: template.withDistance ? Number(((kmPerHour * duration) / 60).toFixed(2)) : null,
    strain: strainFromZones(zones),
    hrZoneMinutes: zones,
    notes: null,
  };
}

/** Gera `days` dias de histórico terminando hoje. */
export function generateDemoData(options?: {
  days?: number;
  timezone?: string;
  maxHr?: number;
}): Database {
  const days = options?.days ?? 45;
  const timezone = options?.timezone ?? DEFAULT_SETTINGS.timezone;
  const maxHr = options?.maxHr ?? 189;
  const today = todayInTz(timezone);

  const db: Database = {
    version: 1,
    days: {},
    activities: [],
    journal: {},
    plan: { ...DEFAULT_PLAN },
    settings: { ...DEFAULT_SETTINGS, timezone },
    tokens: [],
    sync: { healthMetrics: null, healthWorkouts: null, ingest: null, healthCount: 0, ingestCount: 0 },
    seeded: true,
  };

  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    const rand = rng(hashString(`pulso-${date}`));
    const day = makeDay(date, rand, maxHr);
    db.days[date] = day;

    if (day.strain && sumZones(day.strain.hrZoneMinutes) > 12 && rand() > 0.25) {
      db.activities.push(makeActivity(date, rng(hashString(`act-${date}`)), maxHr));
    }
  }

  // Algumas anotações de diário nas últimas semanas.
  const notes = [
    "Dormi melhor depois de cortar cafeína após as 16h.",
    "Treino de força pesado, ombro pedindo atenção.",
    "Corrida leve no fim da tarde, pernas soltas.",
    "Dia estressante no trabalho, respiração curta.",
    "Testei 10 minutos de alongamento antes de dormir.",
  ];
  const mood = [3, 4, 5, 2, 4];
  for (let i = 0; i < 10; i += 1) {
    if (i % 3 !== 0) continue;
    const date = addDays(today, -i);
    db.journal[date] = {
      date,
      note: notes[i % notes.length],
      mood: mood[i % mood.length] as 1 | 2 | 3 | 4 | 5,
      tags: i % 2 === 0 ? ["sono"] : ["treino"],
    };
  }

  return db;
}
