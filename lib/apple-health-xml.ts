/**
 * Importador do export nativo do Apple Health (`export.xml`).
 *
 * Diferente do Health Auto Export (que envia JSON pronto pela rede), este é o
 * arquivo que o próprio iPhone gera em Ajustes → Saúde → Exportar Todos os
 * Dados de Saúde. Ele tem dezenas de MB e traz TODO o histórico.
 *
 * Estratégia: o arquivo é lido e agregado **no navegador**. Só o resumo por
 * dia (alguns KB) é enviado ao servidor. Isso evita subir 50 MB e mantém os
 * dados brutos de saúde na sua máquina.
 *
 * O XML do HealthKit tem um registro por linha, o que permite processar em
 * blocos sem carregar o arquivo inteiro na memória.
 */

import type { ActivityType } from "./types";

/* ------------------------------------------------------------------ */
/* Datas                                                               */
/* ------------------------------------------------------------------ */

/** "2026-12-01 07:30:00 -0300" → milissegundos. */
export function parseAppleDate(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = value
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*([+-]\d{2}:?\d{2}|Z)?$/);
  if (!match) return null;

  const [, y, mo, d, h, mi, s, offset] = match;
  let zone = offset ?? "Z";
  if (zone !== "Z" && !zone.includes(":")) zone = `${zone.slice(0, 3)}:${zone.slice(3)}`;

  const ms = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s ?? "00"}${zone}`);
  return Number.isNaN(ms) ? null : ms;
}

/** Dia local (`YYYY-MM-DD`) de um instante, no fuso informado. */
export function localDay(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

/* ------------------------------------------------------------------ */
/* Atributos                                                           */
/* ------------------------------------------------------------------ */

function attr(line: string, name: string): string | null {
  const match = line.match(new RegExp(`${name}="([^"]*)"`));
  return match ? match[1] : null;
}

function numAttr(line: string, name: string): number | null {
  const raw = attr(line, name);
  if (raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/* ------------------------------------------------------------------ */
/* Acumulação por dia                                                  */
/* ------------------------------------------------------------------ */

/**
 * Fontes diferentes medem os mesmos passos. Somar todas conta duas vezes
 * (confirmamos: 59 dias têm passos do iPhone e do Mi Fitness no mesmo dia).
 * Por isso somamos DENTRO de cada fonte e ficamos com o MAIOR valor entre
 * as fontes do dia.
 */
type SourceMap = Record<string, number>;

type DayBucket = {
  date: string;
  steps: SourceMap;
  distance: SourceMap;
  activeEnergy: SourceMap;
  basalEnergy: number;
  hr: { value: number; minutes: number }[];
  sleep: {
    inBed: number;
    deep: number;
    rem: number;
    core: number;
    asleep: number;
    awake: number;
    start: number | null;
    end: number | null;
  } | null;
  weightKg: number | null;
  weightAt: number | null;
};

function newBucket(date: string): DayBucket {
  return {
    date,
    steps: {},
    distance: {},
    activeEnergy: {},
    basalEnergy: 0,
    hr: [],
    sleep: null,
    weightKg: null,
    weightAt: null,
  };
}

function ensureSleep(bucket: DayBucket) {
  if (!bucket.sleep) {
    bucket.sleep = {
      inBed: 0,
      deep: 0,
      rem: 0,
      core: 0,
      asleep: 0,
      awake: 0,
      start: null,
      end: null,
    };
  }
  return bucket.sleep;
}

function maxOf(map: SourceMap): number {
  const values = Object.values(map).filter((v) => v > 0);
  return values.length === 0 ? 0 : Math.max(...values);
}

/* ------------------------------------------------------------------ */
/* Mapeamento de tipos do HealthKit                                    */
/* ------------------------------------------------------------------ */

const WORKOUT_TYPES: Record<string, ActivityType> = {
  HKWorkoutActivityTypeRunning: "corrida",
  HKWorkoutActivityTypeWalking: "caminhada",
  HKWorkoutActivityTypeHiking: "caminhada",
  HKWorkoutActivityTypeCycling: "ciclismo",
  HKWorkoutActivityTypeSwimming: "natacao",
  HKWorkoutActivityTypeTraditionalStrengthTraining: "forca",
  HKWorkoutActivityTypeFunctionalStrengthTraining: "forca",
  HKWorkoutActivityTypeHighIntensityIntervalTraining: "hiit",
  HKWorkoutActivityTypeYoga: "yoga",
  HKWorkoutActivityTypePilates: "yoga",
  HKWorkoutActivityTypeFlexibility: "yoga",
  HKWorkoutActivityTypeMindAndBody: "yoga",
  HKWorkoutActivityTypeElliptical: "outro",
  HKWorkoutActivityTypeRowing: "outro",
};

const TYPE_LABELS: Record<ActivityType, string> = {
  corrida: "Corrida",
  caminhada: "Caminhada",
  ciclismo: "Pedal",
  forca: "Treino de força",
  hiit: "HIIT",
  natacao: "Natação",
  yoga: "Yoga",
  outro: "Treino",
};

/** Valores possíveis de `HKCategoryValueSleepAnalysis*`. */
function sleepStageOf(value: string): keyof NonNullable<DayBucket["sleep"]> | null {
  const v = value.toLowerCase();
  if (v.includes("inbed")) return "inBed";
  if (v.includes("awake")) return "awake";
  if (v.includes("deep")) return "deep";
  if (v.includes("rem")) return "rem";
  if (v.includes("core")) return "core";
  if (v.includes("asleep")) return "asleep";
  return null;
}

/* ------------------------------------------------------------------ */
/* Resultado                                                           */
/* ------------------------------------------------------------------ */

export type ImportedWorkout = {
  id: string;
  date: string;
  type: ActivityType;
  label: string;
  start: string;
  durationMinutes: number;
  calories: number;
  distanceKm: number | null;
};

export type ImportedDay = {
  date: string;
  steps: number;
  distanceKm: number;
  activeCalories: number;
  basalCalories: number;
  /** FC média do dia (média das leituras). */
  avgHr: number | null;
  /** FC de repouso estimada (média das leituras mais baixas). */
  restingHr: number | null;
  sleep: {
    totalMinutes: number;
    inBedMinutes: number;
    deep: number;
    rem: number;
    core: number;
    awake: number;
    start: string | null;
    end: string | null;
    /** true quando o export não tem as fases do sono. */
    stagesMissing: boolean;
  } | null;
  weightKg: number | null;
  sources: string[];
};

export type AppleImportResult = {
  days: ImportedDay[];
  workouts: ImportedWorkout[];
  profile: { birthDate: string | null; sex: string | null } | null;
  stats: {
    recordsRead: number;
    workoutsRead: number;
    sources: string[];
    firstDate: string | null;
    lastDate: string | null;
  };
  warnings: string[];
};

/* ------------------------------------------------------------------ */
/* Parser principal                                                    */
/* ------------------------------------------------------------------ */

export type AppleXmlParserOptions = {
  timezone: string;
};

/**
 * Parser incremental: recebe pedaços de texto (linhas completas) e acumula.
 * Use `feed()` várias vezes e `finish()` no final.
 */
export class AppleHealthXmlParser {
  private buckets = new Map<string, DayBucket>();
  private workouts: ImportedWorkout[] = [];
  private currentWorkout: {
    type: string;
    start: number | null;
    durationMinutes: number;
    calories: number;
    distanceKm: number | null;
    source: string;
  } | null = null;

  private profile: { birthDate: string | null; sex: string | null } | null = null;
  private sources = new Set<string>();
  /**
   * Fontes cujos registros vêm de hardware Apple (`manufacturer:Apple Inc.`).
   *
   * Isso importa para a energia ativa: o Mi Fitness declara "ActiveEnergyBurned"
   * mas entrega valores ~10x maiores que os da Apple (0,3 a 1,0 kcal/passo,
   * contra 0,03 a 0,07 do iPhone — fisicamente impossível). Sem filtrar, um dia
   * de 1.300 passos viraria esforço 13 de 21.
   */
  private appleSources = new Set<string>();
  private recordsRead = 0;
  private workoutsRead = 0;
  private timezone: string;

  constructor(options: AppleXmlParserOptions) {
    this.timezone = options.timezone;
  }

  private bucketFor(ms: number): DayBucket {
    const date = localDay(ms, this.timezone);
    let bucket = this.buckets.get(date);
    if (!bucket) {
      bucket = newBucket(date);
      this.buckets.set(date, bucket);
    }
    return bucket;
  }

  /** Processa um bloco de texto. Linhas incompletas no fim são devolvidas. */
  feed(chunk: string): string {
    const lastBreak = chunk.lastIndexOf("\n");
    if (lastBreak === -1) return chunk; // nada completo ainda

    const complete = chunk.slice(0, lastBreak);
    const rest = chunk.slice(lastBreak + 1);

    for (const line of complete.split("\n")) {
      this.processLine(line);
    }

    return rest;
  }

  private processLine(line: string): void {
    if (line.length === 0) return;

    if (line.startsWith(" <Me ") || line.startsWith("<Me ")) {
      this.profile = {
        birthDate: attr(line, "HKCharacteristicTypeIdentifierDateOfBirth"),
        sex: attr(line, "HKCharacteristicTypeIdentifierBiologicalSex"),
      };
      return;
    }

    if (line.startsWith(" <Workout ") || line.startsWith("<Workout ")) {
      const start = parseAppleDate(attr(line, "startDate"));
      const duration = numAttr(line, "duration");
      const unit = attr(line, "durationUnit") ?? "min";
      const durationMinutes =
        duration === null ? 0 : unit === "s" || unit === "sec" ? duration / 60 : duration;

      this.currentWorkout = {
        type: attr(line, "workoutActivityType") ?? "",
        start,
        durationMinutes: Math.round(durationMinutes),
        calories: 0,
        distanceKm: null,
        source: attr(line, "sourceName") ?? "",
      };
      return;
    }

    if (this.currentWorkout && line.includes("<WorkoutStatistics")) {
      const type = attr(line, "type") ?? "";
      const sum = numAttr(line, "sum");
      const unit = attr(line, "unit") ?? "";

      if (type === "HKQuantityTypeIdentifierActiveEnergyBurned" && sum !== null) {
        this.currentWorkout.calories = Math.round(sum);
      }
      if (sum !== null && (type.includes("Distance") || type.includes("distance"))) {
        const km = unit.startsWith("mi") ? sum * 1.60934 : unit === "m" ? sum / 1000 : sum;
        this.currentWorkout.distanceKm = Math.round(km * 100) / 100;
      }
      return;
    }

    if (this.currentWorkout && line.includes("</Workout>")) {
      this.flushWorkout();
      return;
    }

    if (!line.includes("<Record ")) return;

    const type = attr(line, "type");
    const startMs = parseAppleDate(attr(line, "startDate"));
    const endMs = parseAppleDate(attr(line, "endDate"));
    const source = attr(line, "sourceName") ?? "desconhecida";
    if (!type || startMs === null) return;

    this.recordsRead += 1;
    this.sources.add(source);

    if (line.includes("manufacturer:Apple")) this.appleSources.add(source);

    const value = numAttr(line, "value");
    const unit = attr(line, "unit") ?? "";
    const durationMinutes = endMs !== null ? Math.max(0, (endMs - startMs) / 60_000) : 0;

    // O sono pertence ao dia em que você ACORDOU, não ao dia em que deitou.
    // Sem isso, a noite de 30/11 → 01/12 aparecia em 30/11 e o dia 01/12 ficava
    // sem sono nenhum.
    const bucket =
      type === "HKCategoryTypeIdentifierSleepAnalysis" && endMs !== null
        ? this.bucketFor(endMs)
        : this.bucketFor(startMs);

    switch (type) {
      case "HKQuantityTypeIdentifierStepCount":
        if (value !== null) bucket.steps[source] = (bucket.steps[source] ?? 0) + value;
        break;

      case "HKQuantityTypeIdentifierDistanceWalkingRunning":
      case "HKQuantityTypeIdentifierDistanceCycling": {
        if (value === null) break;
        const km = unit.startsWith("mi") ? value * 1.60934 : unit === "m" ? value / 1000 : value;
        bucket.distance[source] = (bucket.distance[source] ?? 0) + km;
        break;
      }

      case "HKQuantityTypeIdentifierActiveEnergyBurned":
        if (value !== null) bucket.activeEnergy[source] = (bucket.activeEnergy[source] ?? 0) + value;
        break;

      case "HKQuantityTypeIdentifierBasalEnergyBurned":
        if (value !== null) bucket.basalEnergy += value;
        break;

      case "HKQuantityTypeIdentifierHeartRate":
        // Leituras do Mi Fitness vêm em blocos de 1 hora: a duração importa.
        if (value !== null && value > 0) {
          bucket.hr.push({ value, minutes: durationMinutes > 0 ? Math.min(durationMinutes, 60) : 1 });
        }
        break;

      case "HKCategoryTypeIdentifierSleepAnalysis": {
        const rawValue = attr(line, "value") ?? "";
        const stage = sleepStageOf(rawValue);
        if (!stage || endMs === null) break;
        const sleep = ensureSleep(bucket);
        sleep[stage] += durationMinutes;
        sleep.start = sleep.start === null ? startMs : Math.min(sleep.start, startMs);
        sleep.end = sleep.end === null ? endMs : Math.max(sleep.end, endMs);
        break;
      }

      case "HKQuantityTypeIdentifierBodyMass": {
        if (value === null) break;
        const kg = unit === "lb" ? value * 0.453592 : value;
        if (bucket.weightAt === null || startMs >= bucket.weightAt) {
          bucket.weightKg = Math.round(kg * 10) / 10;
          bucket.weightAt = startMs;
        }
        break;
      }

      default:
        break;
    }
  }

  private flushWorkout(): void {
    const w = this.currentWorkout;
    this.currentWorkout = null;
    if (!w || w.start === null || w.durationMinutes <= 0) return;

    this.workoutsRead += 1;
    const type = WORKOUT_TYPES[w.type] ?? "outro";
    const date = localDay(w.start, this.timezone);

    this.workouts.push({
      id: `apple-${w.start}-${type}`,
      date,
      type,
      label: TYPE_LABELS[type],
      start: new Date(w.start).toISOString(),
      durationMinutes: w.durationMinutes,
      calories: w.calories,
      distanceKm: w.distanceKm,
    });
  }

  finish(): AppleImportResult {
    if (this.currentWorkout) this.flushWorkout();

    const days: ImportedDay[] = [];
    const warnings: string[] = [];
    let missingStages = 0;

    for (const bucket of [...this.buckets.values()].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      const steps = Math.round(maxOf(bucket.steps));
      const distanceKm = Math.round(maxOf(bucket.distance) * 100) / 100;
      // Energia ativa: se houver fonte Apple no dia, ela manda. Só caímos para
      // as outras quando não há medição da Apple.
      const appleEnergy = Object.entries(bucket.activeEnergy)
        .filter(([source]) => this.appleSources.has(source))
        .map(([, value]) => value);
      const activeCalories = Math.round(
        appleEnergy.length > 0 ? Math.max(...appleEnergy) : maxOf(bucket.activeEnergy),
      );

      // FC: média do dia e "repouso" como a média das 3 leituras mais baixas.
      // Com blocos horários, o mínimo isolado pode ser um artefato; a média
      // das três menores é mais estável.
      let avgHr: number | null = null;
      let restingHr: number | null = null;
      if (bucket.hr.length > 0) {
        const values = bucket.hr.map((h) => h.value).sort((a, b) => a - b);
        const totalWeight = bucket.hr.reduce((a, h) => a + h.minutes, 0);
        avgHr = Math.round(
          bucket.hr.reduce((a, h) => a + h.value * h.minutes, 0) / Math.max(1, totalWeight),
        );
        // Repouso = média das leituras mais baixas. Usar "as 3 menores" fixo
        // falha em dias com poucas leituras: com 52 e 120 bpm, a média daria
        // 86 — longe de repouso. Por isso pegamos ~10% das leituras, no
        // mínimo 1 e no máximo 3.
        const quantas = Math.min(3, Math.max(1, Math.round(values.length * 0.1)));
        const lowest = values.slice(0, quantas);
        restingHr = Math.round(lowest.reduce((a, b) => a + b, 0) / lowest.length);
      }

      let sleep: ImportedDay["sleep"] = null;
      if (bucket.sleep) {
        const s = bucket.sleep;
        const staged = s.deep + s.rem + s.core + s.asleep;
        const stagesMissing = staged <= 0;
        if (stagesMissing) missingStages += 1;

        // Sem fases, o único dado é o tempo na cama — usamos como duração,
        // sinalizando que a composição é desconhecida.
        const totalMinutes = Math.round(stagesMissing ? s.inBed : staged);

        if (totalMinutes > 0 && totalMinutes < 24 * 60) {
          sleep = {
            totalMinutes,
            inBedMinutes: Math.round(s.inBed),
            deep: Math.round(s.deep),
            rem: Math.round(s.rem),
            core: Math.round(s.core),
            awake: Math.round(s.awake),
            start: s.start !== null ? new Date(s.start).toISOString() : null,
            end: s.end !== null ? new Date(s.end).toISOString() : null,
            stagesMissing,
          };
        }
      }

      const hasAnything =
        steps > 0 || activeCalories > 0 || sleep !== null || avgHr !== null || distanceKm > 0;
      if (!hasAnything) continue;

      days.push({
        date: bucket.date,
        steps,
        distanceKm,
        activeCalories,
        basalCalories: Math.round(bucket.basalEnergy),
        avgHr,
        restingHr,
        sleep,
        weightKg: bucket.weightKg,
        sources: [
          ...new Set([
            ...Object.keys(bucket.steps),
            ...Object.keys(bucket.activeEnergy),
            ...Object.keys(bucket.distance),
          ]),
        ],
      });
    }

    if (missingStages > 0) {
      warnings.push(
        `${missingStages} noite(s) sem fases do sono no export — só o tempo na cama. A nota de sono usa a duração.`,
      );
    }

    const dates = days.map((d) => d.date);

    return {
      days,
      workouts: this.workouts,
      profile: this.profile,
      stats: {
        recordsRead: this.recordsRead,
        workoutsRead: this.workoutsRead,
        sources: [...this.sources],
        firstDate: dates[0] ?? null,
        lastDate: dates[dates.length - 1] ?? null,
      },
      warnings,
    };
  }
}

/* ------------------------------------------------------------------ */
/* Conversão para o modelo do Pulso                                    */
/* ------------------------------------------------------------------ */

import { normalizeSleep } from "./metrics";
import { estimateDayStrain } from "./metrics";
import type { Activity, Database, DayRecord } from "./types";

/** Converte um dia importado em `DayRecord`, respeitando o que já existe. */
export function importedDayToRecord(day: ImportedDay, timezone: string): DayRecord {
  const sleep = day.sleep
    ? normalizeSleep({
        totalMinutes: day.sleep.totalMinutes,
        efficiency: efficiencyOf(day.sleep),
        // Sem fases no export, a nota ignora a composição em vez de punir.
        compositionKnown: !day.sleep.stagesMissing,
        stages: {
          deep: day.sleep.deep,
          rem: day.sleep.rem,
          awake: day.sleep.awake,
          // "core" do Apple Health é o miolo do sono; no Pulso é "leve".
          // Sem fases no export, tudo vira leve para a barra não ficar vazia.
          light: day.sleep.stagesMissing
            ? day.sleep.totalMinutes
            : Math.max(0, day.sleep.totalMinutes - day.sleep.deep - day.sleep.rem),
        },
        bedtime: day.sleep.start,
        wakeTime: day.sleep.end,
        restingHr: day.restingHr,
      })
    : null;

  const recovery =
    day.restingHr !== null
      ? {
          // O export nativo não traz HRV: a recuperação usa FC de repouso + sono.
          score: 0,
          hrv: 0,
          restingHr: day.restingHr,
          respiratoryRate: null,
          spo2: null,
          skinTempDelta: null,
        }
      : null;

  const strain = estimateDayStrain({
    activeCalories: day.activeCalories > 0 ? day.activeCalories : null,
    steps: day.steps > 0 ? day.steps : null,
  });

  return {
    date: day.date,
    sleep,
    recovery,
    strain: {
      score: strain.score,
      activeCalories: day.activeCalories,
      hrZoneMinutes: { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 },
    },
    steps: day.steps,
    calories: day.activeCalories + day.basalCalories,
    stress: null,
    source: "apple-export",
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Eficiência = tempo dormindo / tempo na cama.
 *
 * Quando o export só traz "tempo na cama" (sem fases), `totalMinutes` É o
 * tempo na cama — a divisão daria sempre 100%, um número inventado. Nesse
 * caso devolvemos 0, que a interface exibe como "—".
 */
function efficiencyOf(sleep: NonNullable<ImportedDay["sleep"]>): number {
  if (sleep.stagesMissing) return 0;
  const inBed = sleep.inBedMinutes > 0 ? sleep.inBedMinutes : sleep.totalMinutes + sleep.awake;
  if (inBed <= 0) return 0;
  return Math.round(Math.min(100, (sleep.totalMinutes / inBed) * 100));
}

export type AppleMergeSummary = {
  daysImported: number;
  daysUpdated: number;
  activitiesAdded: number;
  firstDate: string | null;
  lastDate: string | null;
  warnings: string[];
};

/**
 * Mescla o resultado no banco.
 *
 * Regra: o que veio do arquivo preenche lacunas, mas não apaga registro manual.
 * Se um dia já existe (digitado à mão ou vindo de outra fonte), mantemos o que
 * já estava e só completamos o que faltava.
 */
export function mergeAppleImport(db: Database, result: AppleImportResult): AppleMergeSummary {
  let daysImported = 0;
  let daysUpdated = 0;

  for (const day of result.days) {
    const incoming = importedDayToRecord(day, db.settings.timezone);
    const existing = db.days[day.date];

    if (!existing) {
      db.days[day.date] = incoming;
      daysImported += 1;
      continue;
    }

    db.days[day.date] = {
      ...existing,
      sleep: existing.sleep ?? incoming.sleep,
      recovery: existing.recovery ?? incoming.recovery,
      strain:
        existing.strain && existing.strain.score > 0
          ? existing.strain
          : (incoming.strain ?? existing.strain),
      steps: existing.steps > 0 ? existing.steps : incoming.steps,
      calories: existing.calories > 0 ? existing.calories : incoming.calories,
      updatedAt: incoming.updatedAt,
    };
    daysUpdated += 1;
  }

  const knownIds = new Set(db.activities.map((a) => a.id));
  const novas: Activity[] = result.workouts
    .filter((w) => !knownIds.has(w.id))
    .map((w) => ({
      id: w.id,
      date: w.date,
      type: w.type,
      label: w.label,
      start: w.start,
      durationMinutes: w.durationMinutes,
      avgHr: 0,
      maxHr: 0,
      calories: w.calories,
      distanceKm: w.distanceKm,
      // Sem FC por minuto no export, o esforço vem da duração e do gasto.
      strain: Math.round(Math.min(21, Math.max(0, w.durationMinutes / 8)) * 10) / 10,
      hrZoneMinutes: null,
      notes: null,
    }));

  if (novas.length > 0) db.activities = [...db.activities, ...novas];

  // Peso e ano de nascimento ajudam a calibrar zonas e FC máxima.
  const peso = result.days.filter((d) => d.weightKg !== null).pop()?.weightKg ?? null;
  if (peso && !db.settings.weightKg) db.settings.weightKg = peso;
  if (result.profile?.birthDate && !db.settings.birthYear) {
    const ano = Number(result.profile.birthDate.slice(0, 4));
    if (Number.isFinite(ano) && ano > 1900) db.settings.birthYear = ano;
  }

  return {
    daysImported,
    daysUpdated,
    activitiesAdded: novas.length,
    firstDate: result.stats.firstDate,
    lastDate: result.stats.lastDate,
    warnings: result.warnings,
  };
}
