/**
 * Cálculo das métricas do Pulso.
 *
 * IMPORTANTE: o Redmi Watch 5 entrega valores brutos (minutos por zona de FC,
 * frequência de repouso, HRV, etapas de sono). Ele NÃO entrega "recuperação"
 * nem "esforço" no estilo WHOOP. As notas abaixo são heurísticas nossas,
 * documentadas e determinísticas, para transformar esses brutos em números
 * de 0 a 100 (e 0 a 21 no esforço) que fazem sentido no dia a dia.
 *
 * Se um dia você plugar uma fonte que já manda a nota pronta, basta
 * preencher `recovery.score` / `strain.score` direto na ingestão.
 */

import type { HrZones, SleepRecord, SleepStages, RecoveryRecord } from "./types";

export const MAX_STRAIN = 21;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/* ------------------------------------------------------------------ */
/* Zonas de frequência cardíaca                                        */
/* ------------------------------------------------------------------ */

export type Zone = {
  key: keyof HrZones;
  index: 1 | 2 | 3 | 4 | 5;
  label: string;
  from: number; // % da FC máxima
  to: number;
  color: string;
};

/** Zonas no padrão de 5 faixas (% da FC máxima). */
export const ZONES: Zone[] = [
  { key: "z1", index: 1, label: "Z1 · Leve", from: 0.5, to: 0.6, color: "#38BDF8" },
  { key: "z2", index: 2, label: "Z2 · Moderada", from: 0.6, to: 0.7, color: "#4ADE80" },
  { key: "z3", index: 3, label: "Z3 · Forte", from: 0.7, to: 0.8, color: "#FACC15" },
  { key: "z4", index: 4, label: "Z4 · Muito forte", from: 0.8, to: 0.9, color: "#FB923C" },
  { key: "z5", index: 5, label: "Z5 · Máxima", from: 0.9, to: 1.2, color: "#F87171" },
];

export function emptyZones(): HrZones {
  return { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
}

export function sumZones(zones: HrZones): number {
  return zones.z1 + zones.z2 + zones.z3 + zones.z4 + zones.z5;
}

export function addZones(a: HrZones, b: HrZones): HrZones {
  return {
    z1: a.z1 + b.z1,
    z2: a.z2 + b.z2,
    z3: a.z3 + b.z3,
    z4: a.z4 + b.z4,
    z5: a.z5 + b.z5,
  };
}

/** Zona de uma FC instantânea, dado o máximo do usuário. */
export function zoneForHr(hr: number, maxHr: number): keyof HrZones {
  const pct = hr / maxHr;
  if (pct >= 0.9) return "z5";
  if (pct >= 0.8) return "z4";
  if (pct >= 0.7) return "z3";
  if (pct >= 0.6) return "z2";
  return "z1";
}

/* ------------------------------------------------------------------ */
/* Esforço (0 a 21)                                                    */
/* ------------------------------------------------------------------ */

/**
 * Esforço cardiovascular a partir do tempo em zona.
 *
 * Cada minuto vale mais quanto mais alta a zona (1x, 1,5x, 2,5x, 4x, 6x).
 * O total ponderado vira uma curva saturante: 150 "pontos ponderados"
 * ≈ 63% do máximo, 400 ≈ 93%. Assim um treino leve não zera e um
 * Ironman não estoura a escala.
 */
export function strainFromZones(zones: HrZones): number {
  const weighted =
    zones.z1 * 1 + zones.z2 * 1.5 + zones.z3 * 2.5 + zones.z4 * 4 + zones.z5 * 6;
  if (weighted <= 0) return 0;
  return round1(clamp(MAX_STRAIN * (1 - Math.exp(-weighted / 150)), 0, MAX_STRAIN));
}

/**
 * Esforço estimado quando só temos FC média e duração (treino sem zonas).
 * Usa a intensidade relativa à FC de reserva (Karvonen simplificado).
 */
export function strainFromSession(
  avgHr: number,
  durationMinutes: number,
  restingHr = 60,
  maxHr = 190,
): number {
  const reserve = Math.max(1, maxHr - restingHr);
  const intensity = clamp((avgHr - restingHr) / reserve, 0, 1.15);
  // 21 * intensidade^1.6 * (duração/90min) com saturação
  const load = MAX_STRAIN * Math.pow(intensity, 1.6) * (durationMinutes / 90);
  return round1(clamp(load, 0, MAX_STRAIN));
}

/** Faixa qualitativa do esforço, como no WHOOP ("Leve", "Moderado"...). */
export function strainBand(score: number): { label: string; color: string } {
  if (score < 4) return { label: "Leve", color: "#38BDF8" };
  if (score < 8) return { label: "Moderado", color: "#4ADE80" };
  if (score < 13) return { label: "Forte", color: "#FACC15" };
  if (score < 17) return { label: "Muito forte", color: "#FB923C" };
  return { label: "Máximo", color: "#F87171" };
}

/* ------------------------------------------------------------------ */
/* Sono                                                               */
/* ------------------------------------------------------------------ */

/**
 * Nota de sono (0-100) a partir de duração, eficiência e composição.
 *
 *  - Duração: 8h = nota cheia; cresce até 8h e cai depois.
 *  - Eficiência: tempo dormindo / tempo na cama.
 *  - Sono profundo + REM: alvo de 20% + 22% do total.
 */
export function sleepScore(
  totalMinutes: number,
  efficiency: number,
  stages: SleepStages,
  /**
   * Quando a fonte não registra as fases (caso do Mi Fitness no Apple Health),
   * não dá para julgar a composição. Nesse caso a nota usa só duração e
   * eficiência — punir "0% de profundo" seria penalizar a falta de dado.
   */
  compositionKnown = true,
): number {
  const durationScore =
    totalMinutes >= 480
      ? 100 - Math.min(15, (totalMinutes - 480) / 12)
      : clamp((totalMinutes / 480) * 100, 0, 100);

  const efficiencyScore = clamp((efficiency - 60) / 35 * 100, 0, 100);

  const total = Math.max(1, totalMinutes);
  const deepPct = stages.deep / total;
  const remPct = stages.rem / total;
  const compositionScore = clamp(
    (1 - Math.abs(deepPct - 0.2) / 0.2) * 50 + (1 - Math.abs(remPct - 0.22) / 0.22) * 50,
    0,
    100,
  );

  if (!compositionKnown) {
    return Math.round(clamp(durationScore * 0.7 + efficiencyScore * 0.3, 0, 100));
  }

  return Math.round(
    clamp(durationScore * 0.5 + efficiencyScore * 0.2 + compositionScore * 0.3, 0, 100),
  );
}

/** Sono "suficiente" para a meta de horas. */
export function sleepSufficiency(totalMinutes: number, goalHours: number): number {
  return Math.round(clamp((totalMinutes / (goalHours * 60)) * 100, 0, 100));
}

/* ------------------------------------------------------------------ */
/* Recuperação                                                        */
/* ------------------------------------------------------------------ */

export type Baseline = {
  hrv: number;
  restingHr: number;
  respiratoryRate: number;
  days: number;
};

/**
 * Linha de base pessoal: média dos últimos N dias (padrão 14).
 * É o que dá sentido ao "seu HRV está 7% abaixo do normal".
 */
export function computeBaseline(history: RecoveryRecord[], fallback?: RecoveryRecord): Baseline {
  /*
   * Basta ter UM dos dois indicadores. Antes exigíamos HRV e FC de repouso
   * juntas, e fontes que só trazem FC de repouso (o export nativo do Apple
   * Health, por exemplo) caíam no padrão de 58 bpm — o que fazia a recuperação
   * de todo mundo parecer alta, porque comparava o usuário com um estranho.
   */
  const usable = history.filter(
    (r) =>
      (Number.isFinite(r.hrv) && r.hrv > 0) ||
      (Number.isFinite(r.restingHr) && r.restingHr > 0),
  );

  if (usable.length === 0) {
    return {
      hrv: fallback?.hrv ?? 60,
      restingHr: fallback?.restingHr ?? 58,
      respiratoryRate: fallback?.respiratoryRate ?? 14.5,
      days: 0,
    };
  }

  // Média só dos valores realmente medidos. Devolve 0 quando não há nenhum,
  // e quem exibe decide mostrar "—" em vez de inventar um número.
  const avg = (pick: (r: RecoveryRecord) => number | null | undefined) => {
    const values = usable
      .map((r) => pick(r))
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
    if (values.length === 0) return 0;
    return values.reduce((a, b) => a + b, 0) / values.length;
  };

  return {
    hrv: avg((r) => r.hrv),
    restingHr: avg((r) => r.restingHr) || (fallback?.restingHr ?? 58),
    respiratoryRate: avg((r) => r.respiratoryRate) || (fallback?.respiratoryRate ?? 14.5),
    days: usable.length,
  };
}

/**
 * Recuperação (0-100).
 *
 * Pesos: HRV 45% · FC de repouso 30% · sono 20% · temperatura da pele 5%.
 * Cada fator vira um índice 0-100 comparado à sua própria linha de base —
 * nunca a uma média populacional, porque isso não serve para ninguém.
 */
export function recoveryScore(input: {
  hrv?: number | null;
  restingHr?: number | null;
  baseline: Baseline;
  sleepScore?: number | null;
  skinTempDelta?: number | null;
}): number {
  const { baseline, sleepScore: sleep, skinTempDelta } = input;
  const hrv = typeof input.hrv === "number" && input.hrv > 0 ? input.hrv : null;
  const restingHr =
    typeof input.restingHr === "number" && input.restingHr > 0 ? input.restingHr : null;

  /*
   * Pesos nominais: HRV 45% · FC de repouso 30% · sono 20% · temperatura 5%.
   *
   * Cada fator só entra se existir, e o total é normalizado pelos pesos
   * presentes. Isso resolve o caso do export nativo do Apple Health, que não
   * traz HRV: sem normalizar, `hrv = 0` seria lido como "HRV zerada" e
   * derrubaria a recuperação para o piso em todos os dias.
   */
  const factors: { score: number; weight: number }[] = [];

  if (hrv !== null) {
    // HRV: 1.0 na linha de base. ±25% cobre a faixa inteira da nota.
    const ratio = baseline.hrv > 0 ? hrv / baseline.hrv : 1;
    factors.push({ score: clamp(50 + ((ratio - 1) / 0.25) * 50, 0, 100), weight: 0.45 });
  }

  if (restingHr !== null) {
    // FC de repouso: mais baixa é melhor. ±6 bpm cobre a faixa inteira.
    const delta = restingHr - baseline.restingHr;
    factors.push({ score: clamp(50 - (delta / 6) * 50, 0, 100), weight: 0.3 });
  }

  // O sono entra sempre: medido (peso cheio) ou como contexto neutro.
  factors.push({
    score: typeof sleep === "number" ? clamp(sleep, 0, 100) : 65,
    weight: typeof sleep === "number" ? 0.2 : 0.1,
  });

  if (typeof skinTempDelta === "number") {
    // Até ±0,2 °C é neutro; 1 °C acima derruba 40 pontos.
    factors.push({
      score: clamp(100 - Math.max(0, Math.abs(skinTempDelta) - 0.2) * 40, 0, 100),
      weight: 0.05,
    });
  }

  const totalWeight = factors.reduce((sum, f) => sum + f.weight, 0);
  const score = factors.reduce((sum, f) => sum + f.score * f.weight, 0) / totalWeight;

  // Nunca devolvemos 0: a escala precisa ser lida como "recuperação", e um
  // dia ruim ainda é recuperação parcial (15 é o piso do app).
  return Math.round(clamp(score, 15, 99));
}

export function recoveryBand(score: number): {
  label: string;
  color: string;
  advice: string;
} {
  if (score >= 80)
    return {
      label: "Pronto",
      color: "#4ADE80",
      advice: "Corpo recuperado. Bom dia para o treino mais forte da semana.",
    };
  if (score >= 67)
    return {
      label: "Adequado",
      color: "#A3E635",
      advice: "Recuperação normal. Dá para treinar forte, mas escute o corpo.",
    };
  if (score >= 50)
    return {
      label: "Moderado",
      color: "#FACC15",
      advice: "Recuperação abaixo do seu normal. Prefira intensidade moderada.",
    };
  if (score >= 34)
    return {
      label: "Baixo",
      color: "#FB923C",
      advice: "Sinais de fadiga. Troque o treino forte por algo leve ou mobilize.",
    };
  return {
    label: "Muito baixo",
    color: "#F87171",
    advice: "Descanso é treino hoje. Sono, hidratação e nada de intensidade.",
  };
}

/* ------------------------------------------------------------------ */
/* Agregações                                                          */
/* ------------------------------------------------------------------ */

export function pct(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round(clamp((value / total) * 100, 0, 100));
}

export function normalizeSleep(
  input: Partial<SleepRecord> & { compositionKnown?: boolean },
): SleepRecord {
  const stages: SleepStages = {
    deep: input.stages?.deep ?? 0,
    rem: input.stages?.rem ?? 0,
    light: input.stages?.light ?? 0,
    awake: input.stages?.awake ?? 0,
  };
  const totalMinutes = input.totalMinutes ?? stages.deep + stages.rem + stages.light;
  const efficiency = input.efficiency ?? 90;
  return {
    totalMinutes,
    efficiency,
    score: input.score ?? sleepScore(totalMinutes, efficiency, stages, input.compositionKnown ?? true),
    stages,
    bedtime: input.bedtime ?? null,
    wakeTime: input.wakeTime ?? null,
    restingHr: input.restingHr ?? null,
    respiratoryRate: input.respiratoryRate ?? null,
    hrv: input.hrv ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* Esforço estimado quando só temos energia/exercício                  */
/* ------------------------------------------------------------------ */

/**
 * Esforço a partir de calorias ativas (fonte Apple Health).
 *
 * Usado quando a fonte não entrega minutos por zona de FC. A curva é a mesma
 * ideia do esforço por zonas: saturante, para que um dia comum não zere e um
 * dia excepcional não estoure os 21.
 *
 * Referências: ~300 kcal ativas ≈ dia leve, ~700 ≈ treino moderado,
 * ~1500 ≈ dia de prova. 1200 kcal leva a ~63% da escala.
 */
export function strainFromActiveEnergy(activeCalories: number): number {
  if (activeCalories <= 0) return 0;
  return round1(clamp(MAX_STRAIN * (1 - Math.exp(-activeCalories / 1200)), 0, MAX_STRAIN));
}

/**
 * Minutos por zona a partir de uma série de FC (batimento a batimento ou
 * agrupada por minuto/hora).
 *
 * Cada leitura "vale" o intervalo até a próxima, limitado a `maxGapMinutes`
 * para não transformar um buraco de 3 horas em 3 horas de Z5.
 */
export function zonesFromHeartRateSeries(
  readings: { date: number; hr: number }[],
  maxHr: number,
  maxGapMinutes = 5,
): HrZones {
  const zones = emptyZones();
  if (readings.length < 2) return zones;

  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const cap = maxGapMinutes * 60_000;

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const gap = Math.min(sorted[i + 1].date - sorted[i].date, cap);
    if (gap <= 0) continue;
    const zone = zoneForHr((sorted[i].hr + sorted[i + 1].hr) / 2, maxHr);
    zones[zone] += gap / 60_000;
  }

  return {
    z1: Math.round(zones.z1),
    z2: Math.round(zones.z2),
    z3: Math.round(zones.z3),
    z4: Math.round(zones.z4),
    z5: Math.round(zones.z5),
  };
}

/**
 * Esforço do dia combinando o que houver: zonas > energia ativa > passos.
 * Devolve também de onde veio, para a interface poder ser honesta.
 */
export function estimateDayStrain(input: {
  zones?: HrZones | null;
  activeCalories?: number | null;
  steps?: number | null;
}): { score: number; basis: "zonas" | "energia" | "passos" | "nenhuma" } {
  const zones = input.zones;
  if (zones && sumZones(zones) > 0) {
    return { score: strainFromZones(zones), basis: "zonas" };
  }
  if (input.activeCalories && input.activeCalories > 0) {
    return { score: strainFromActiveEnergy(input.activeCalories), basis: "energia" };
  }
  if (input.steps && input.steps > 0) {
    // Caminhada dispersa no dia: majoritariamente Z1/Z2.
    const zonesFromSteps: HrZones = {
      z1: Math.round(input.steps / 400),
      z2: Math.round(input.steps / 1600),
      z3: 0,
      z4: 0,
      z5: 0,
    };
    return { score: strainFromZones(zonesFromSteps), basis: "passos" };
  }
  return { score: 0, basis: "nenhuma" };
}
