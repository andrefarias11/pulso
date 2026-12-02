import type { Database, Plan, Settings } from "./types";

export const DEFAULT_PLAN: Plan = {
  steps: 4500,
  sleepHours: 8,
  hrZoneMinutes: 110,
  strengthSessions: 3,
};

export const DEFAULT_SETTINGS: Settings = {
  displayName: "Atleta",
  device: "Redmi Watch 5",
  weightKg: null,
  heightCm: null,
  birthYear: null,
  maxHr: null,
  timezone: "America/Fortaleza",
};

export function emptyDatabase(): Database {
  return {
    version: 1,
    days: {},
    activities: [],
    journal: {},
    plan: { ...DEFAULT_PLAN },
    settings: { ...DEFAULT_SETTINGS },
    tokens: [],
    sync: {
      healthMetrics: null,
      healthWorkouts: null,
      ingest: null,
      healthCount: 0,
      ingestCount: 0,
    },
    seeded: false,
  };
}

/** Idade estimada a partir do ano de nascimento; 30 se não informado. */
export function ageFromSettings(settings: Settings, currentYear = new Date().getFullYear()): number {
  if (!settings.birthYear) return 30;
  return Math.max(10, Math.min(100, currentYear - settings.birthYear));
}

/** FC máxima: informada > estimativa por idade (Tanaka). */
export function maxHrFromSettings(settings: Settings): number {
  if (settings.maxHr && settings.maxHr > 100) return settings.maxHr;
  const age = ageFromSettings(settings);
  return Math.round(208 - 0.7 * age);
}
