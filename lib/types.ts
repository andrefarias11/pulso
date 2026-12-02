/**
 * Modelo de dados do Pulso.
 *
 * Tudo é indexado por data local no formato `YYYY-MM-DD`.
 * Os campos opcionais existem porque nem toda fonte (planilha, atalho do
 * iOS, CSV do Mi Fitness) entrega todos os sensores.
 */

export type HrZones = {
  z1: number; // min
  z2: number;
  z3: number;
  z4: number;
  z5: number;
};

export type SleepStages = {
  deep: number; // minutos
  rem: number;
  light: number;
  awake: number;
};

export type SleepRecord = {
  totalMinutes: number;
  efficiency: number; // 0-100
  score: number; // 0-100
  stages: SleepStages;
  bedtime?: string | null; // ISO
  wakeTime?: string | null; // ISO
  restingHr?: number | null;
  respiratoryRate?: number | null;
  hrv?: number | null;
};

export type RecoveryRecord = {
  score: number; // 0-100
  hrv: number; // ms (rMSSD)
  restingHr: number; // bpm
  respiratoryRate?: number | null;
  spo2?: number | null;
  skinTempDelta?: number | null; // °C em relação à linha de base
};

export type StrainRecord = {
  score: number; // 0-21
  activeCalories: number;
  hrZoneMinutes: HrZones;
};

export type DayRecord = {
  date: string; // YYYY-MM-DD
  sleep: SleepRecord | null;
  recovery: RecoveryRecord | null;
  strain: StrainRecord | null;
  steps: number;
  calories: number;
  stress?: number | null; // 0-100
  source: string; // 'manual' | 'csv' | 'apple-health' | 'demo' ...
  updatedAt: string; // ISO
  /**
   * Temperatura do pulso em valor absoluto (°C), como o Apple Health entrega.
   * O desvio da linha de base vai em `recovery.skinTempDelta`.
   */
  skinTempC?: number | null;
};

export type Activity = {
  id: string;
  date: string; // YYYY-MM-DD
  type: ActivityType;
  label: string;
  start: string; // ISO
  durationMinutes: number;
  avgHr: number;
  maxHr: number;
  calories: number;
  distanceKm?: number | null;
  strain: number; // 0-21
  hrZoneMinutes?: HrZones | null;
  notes?: string | null;
};

export type ActivityType =
  | "corrida"
  | "caminhada"
  | "ciclismo"
  | "forca"
  | "natacao"
  | "hiit"
  | "yoga"
  | "outro";

export type JournalEntry = {
  date: string;
  note: string;
  mood: 1 | 2 | 3 | 4 | 5 | null;
  tags: string[];
};

export type Plan = {
  steps: number;
  sleepHours: number;
  hrZoneMinutes: number;
  strengthSessions: number; // por semana
};

export type IngestToken = {
  id: string;
  label: string;
  hash: string; // sha-256 do token; o valor puro nunca é guardado
  prefix: string; // primeiros caracteres, só para identificar na interface
  createdAt: string;
  lastUsedAt: string | null;
};

export type Settings = {
  displayName: string;
  device: string;
  weightKg: number | null;
  heightCm: number | null;
  birthYear: number | null;
  maxHr: number | null;
  timezone: string;
};

/**
 * Registro do último envio recebido.
 *
 * Existe para responder "a sincronização está funcionando?" sem precisar
 * abrir o painel do iPhone. Se o app parar de enviar, isso fica visível.
 */
export type SyncRecord = {
  at: string; // ISO
  automation: string | null; // cabeçalho automation-name, quando houver
  days: number;
  activities: number;
  metricsSeen: string[];
  metricsIgnored: string[];
  dates: string[];
  warnings: string[];
};

export type SyncStatus = {
  /**
   * O Health Auto Export exporta UM tipo de dado por automação, então
   * métricas e treinos chegam em requisições separadas. Guardamos cada um
   * para você conseguir ver se as duas automações estão vivas.
   */
  healthMetrics: SyncRecord | null;
  healthWorkouts: SyncRecord | null;
  ingest: SyncRecord | null;
  /** Total de envios aceitos desde o início. */
  healthCount: number;
  ingestCount: number;
};

export type Database = {
  version: 1;
  days: Record<string, DayRecord>;
  activities: Activity[];
  journal: Record<string, JournalEntry>;
  plan: Plan;
  settings: Settings;
  tokens: IngestToken[];
  sync: SyncStatus;
  seeded: boolean;
};
