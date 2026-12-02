/**
 * Camada de leitura: transforma o banco cru em "visão de tela".
 *
 * Aqui ficam as regras que dão contexto aos números:
 * linha de base pessoal, nota de recuperação, tendências, insight do dia
 * e progresso do plano.
 */

import { addDays, lastNDates, todayInTz } from "./date";
import { maxHrFromSettings } from "./defaults";
import {
  computeBaseline,
  recoveryBand,
  recoveryScore,
  sumZones,
  type Baseline,
} from "./metrics";
import type {
  Activity,
  Database,
  DayRecord,
  HrZones,
  JournalEntry,
  Plan,
  RecoveryRecord,
  Settings,
} from "./types";

export type DayView = {
  date: string;
  record: DayRecord | null;
  recovery: RecoveryRecord | null;
  recoveryScore: number | null;
  recoveryLabel: string;
  recoveryColor: string;
  sleepScore: number | null;
  strainScore: number;
  hasData: boolean;
};

export type Insight = {
  tone: "good" | "warn" | "alert" | "neutral";
  title: string;
  body: string;
  metric?: string;
};

export type PlanProgress = {
  steps: { value: number; goal: number; pct: number };
  sleep: { value: number; goal: number; pct: number };
  hrZones: { value: number; goal: number; pct: number };
  strength: { value: number; goal: number; pct: number };
  overall: number;
};

export type Dashboard = {
  today: string;
  settings: Settings;
  plan: Plan;
  maxHr: number;
  day: DayView;
  baseline: Baseline;
  week: DayView[];
  month: DayView[];
  recentActivities: Activity[];
  todayActivities: Activity[];
  journal: JournalEntry | null;
  journalDates: string[];
  journalStreak: number;
  insight: Insight;
  planProgress: PlanProgress;
  totals: {
    stepsWeek: number;
    stepsMonth: number;
    strainWeek: number;
    sleepWeekAvg: number;
    hrZoneMinutesWeek: number;
    activitiesMonth: number;
    distanceMonth: number;
    caloriesMonth: number;
  };
  hasData: boolean;
};

/** Linha de base dos 14 dias anteriores a `date` (exclui o próprio dia). */
export function baselineBefore(db: Database, date: string, lookback = 14): Baseline {
  const dates = lastNDates(lookback, addDays(date, -1));
  const history = dates
    .map((d) => db.days[d]?.recovery)
    .filter((r): r is RecoveryRecord => Boolean(r));
  return computeBaseline(history);
}

export function computeDayRecovery(db: Database, date: string): number | null {
  const record = db.days[date];
  if (!record?.recovery) return null;

  const baseline = baselineBefore(db, date);
  const score = recoveryScore({
    hrv: record.recovery.hrv,
    restingHr: record.recovery.restingHr,
    baseline,
    sleepScore: record.sleep?.score ?? null,
    skinTempDelta: record.recovery.skinTempDelta ?? null,
  });

  // Se a fonte já mandou uma nota pronta, ela manda.
  return record.recovery.score > 0 ? record.recovery.score : score;
}

export function toDayView(db: Database, date: string): DayView {
  const record = db.days[date] ?? null;
  const recoveryScoreValue = record ? computeDayRecovery(db, date) : null;
  const band = recoveryScoreValue !== null ? recoveryBand(recoveryScoreValue) : null;

  return {
    date,
    record,
    recovery: record?.recovery ?? null,
    recoveryScore: recoveryScoreValue,
    recoveryLabel: band?.label ?? "Sem dados",
    recoveryColor: band?.color ?? "#8A8F98",
    sleepScore: record?.sleep?.score ?? null,
    strainScore: record?.strain?.score ?? 0,
    hasData: Boolean(record),
  };
}

export function weekViews(db: Database, endDate: string, n = 7): DayView[] {
  return lastNDates(n, endDate).map((d) => toDayView(db, d));
}

export function monthViews(db: Database, endDate: string, n = 30): DayView[] {
  return lastNDates(n, endDate).map((d) => toDayView(db, d));
}

function sumDays(views: DayView[]): HrZones {
  return views.reduce<HrZones>(
    (acc, v) => {
      const z = v.record?.strain?.hrZoneMinutes;
      if (!z) return acc;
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
}

export function planProgress(db: Database, today: string): PlanProgress {
  const week = weekViews(db, today, 7);
  const withData = week.filter((d) => d.hasData);

  const stepsAvg = withData.length
    ? Math.round(withData.reduce((a, d) => a + (d.record?.steps ?? 0), 0) / withData.length)
    : 0;
  const sleepAvg = withData.length
    ? Math.round(withData.reduce((a, d) => a + (d.record?.sleep?.totalMinutes ?? 0), 0) / withData.length)
    : 0;
  const zones = sumDays(week);
  const zoneMinutes = sumZones(zones);
  const strength = db.activities.filter(
    (a) => a.date >= addDays(today, -6) && a.date <= today && a.type === "forca",
  ).length;

  const plan = db.plan;
  const steps = { value: stepsAvg, goal: plan.steps, pct: pctOf(stepsAvg, plan.steps) };
  const sleep = {
    value: sleepAvg,
    goal: Math.round(plan.sleepHours * 60),
    pct: pctOf(sleepAvg, Math.round(plan.sleepHours * 60)),
  };
  const hrZones = { value: zoneMinutes, goal: plan.hrZoneMinutes, pct: pctOf(zoneMinutes, plan.hrZoneMinutes) };
  const strengthP = {
    value: strength,
    goal: plan.strengthSessions,
    pct: pctOf(strength, plan.strengthSessions),
  };

  const overall = Math.round((steps.pct + sleep.pct + hrZones.pct + strengthP.pct) / 4);
  return { steps, sleep, hrZones, strength: strengthP, overall };
}

function pctOf(value: number, goal: number): number {
  if (goal <= 0) return 0;
  return Math.min(100, Math.round((value / goal) * 100));
}

/** Dias consecutivos com registro, contando a partir de hoje (ou ontem). */
export function streakOf(db: Database, today: string): number {
  let cursor = today;
  if (!db.days[cursor]) cursor = addDays(today, -1);
  let streak = 0;
  while (db.days[cursor]) {
    streak += 1;
    cursor = addDays(cursor, -1);
    if (streak > 400) break;
  }
  return streak;
}

export function journalStreakOf(db: Database, today: string): number {
  let cursor = today;
  if (!db.journal[cursor]) cursor = addDays(today, -1);
  let streak = 0;
  while (db.journal[cursor]) {
    streak += 1;
    cursor = addDays(cursor, -1);
    if (streak > 400) break;
  }
  return streak;
}

/**
 * O "insight do dia" — o texto que aparece no topo do painel.
 * Prioriza o que mais muda a decisão: HRV, sono, esforço e sequência.
 */
export function buildInsight(db: Database, today: string, view: DayView, baseline: Baseline): Insight {
  const record = view.record;

  if (!record) {
    return {
      tone: "neutral",
      title: "Ainda sem dados de hoje",
      body: "Sincronize o Redmi Watch 5 pelo Mi Fitness ou envie os números manualmente para ver sua recuperação.",
    };
  }

  // Só falamos de HRV quando existe medição real e base suficiente. Sem isso,
  // `hrv = 0` produziria "HRV 100% abaixo do normal" — um alarme falso.
  const hrv = record.recovery?.hrv;
  if (typeof hrv === "number" && hrv > 0 && baseline.hrv > 0 && baseline.days > 0) {
    const delta = ((hrv - baseline.hrv) / baseline.hrv) * 100;
    if (delta <= -5) {
      return {
        tone: "alert",
        title: `HRV ${Math.abs(Math.round(delta))}% abaixo do normal`,
        body: `Sua VFC está em ${hrv} ms, contra ${Math.round(baseline.hrv)} ms da sua média de ${baseline.days} dias. Isso costuma anteceder dias de recuperação mais lenta — hoje vale baixar a intensidade.`,
        metric: "hrv",
      };
    }
    if (delta >= 8) {
      return {
        tone: "good",
        title: `HRV ${Math.round(delta)}% acima do normal`,
        body: `Seu corpo está absorvendo bem o treino: ${hrv} ms contra ${Math.round(baseline.hrv)} ms de base. Bom dia para a sessão mais forte da semana.`,
        metric: "hrv",
      };
    }
  }

  const sleep = record.sleep;
  if (sleep && sleep.totalMinutes < db.plan.sleepHours * 60 - 60) {
    return {
      tone: "warn",
      title: "Noite curta",
      body: `Você dormiu ${Math.round(sleep.totalMinutes / 60)}h ${sleep.totalMinutes % 60}min, abaixo da sua meta de ${db.plan.sleepHours}h. A recuperação sente — tente adiantar o horário de dormir hoje.`,
      metric: "sleep",
    };
  }

  const strain = view.strainScore;
  if (strain >= 14) {
    return {
      tone: "warn",
      title: "Esforço alto nas últimas 24h",
      body: `Seu esforço chegou a ${strain} de 21. Mantenha o dia leve e priorize sono para transformar o estímulo em ganho.`,
      metric: "strain",
    };
  }

  const recoveryValue = view.recoveryScore ?? 0;
  return {
    tone: "good",
    title: `Recuperação em ${recoveryValue}%`,
    body: `Sono de ${Math.round((record.sleep?.totalMinutes ?? 0) / 60)}h com ${record.sleep?.efficiency ?? 0}% de eficiência. Você está dentro do seu padrão — siga o plano de hoje.`,
    metric: "recovery",
  };
}

export function getDashboard(db: Database, timezone?: string): Dashboard {
  const tz = timezone ?? db.settings.timezone ?? "America/Fortaleza";
  const today = todayInTz(tz);
  const view = toDayView(db, today);
  const baseline = baselineBefore(db, today);
  const week = weekViews(db, today, 7);
  const month = monthViews(db, today, 30);
  const maxHr = maxHrFromSettings(db.settings);

  const recentActivities = [...db.activities]
    .sort((a, b) => (a.start < b.start ? 1 : -1))
    .slice(0, 20);

  const todayActivities = db.activities.filter((a) => a.date === today);

  const weekWithData = week.filter((d) => d.hasData);
  const totals = {
    stepsWeek: week.reduce((a, d) => a + (d.record?.steps ?? 0), 0),
    stepsMonth: month.reduce((a, d) => a + (d.record?.steps ?? 0), 0),
    strainWeek: Math.round(week.reduce((a, d) => a + d.strainScore, 0) * 10) / 10,
    sleepWeekAvg: weekWithData.length
      ? Math.round(
          weekWithData.reduce((a, d) => a + (d.record?.sleep?.totalMinutes ?? 0), 0) / weekWithData.length,
        )
      : 0,
    hrZoneMinutesWeek: sumZones(sumDays(week)),
    activitiesMonth: month
      ? db.activities.filter((a) => a.date >= addDays(today, -29) && a.date <= today).length
      : 0,
    distanceMonth: Number(
      db.activities
        .filter((a) => a.date >= addDays(today, -29) && a.date <= today)
        .reduce((a, act) => a + (act.distanceKm ?? 0), 0)
        .toFixed(1),
    ),
    caloriesMonth: db.activities
      .filter((a) => a.date >= addDays(today, -29) && a.date <= today)
      .reduce((a, act) => a + act.calories, 0),
  };

  const journalDates = lastNDates(14, today).filter((d) => Boolean(db.journal[d]));

  return {
    today,
    settings: db.settings,
    plan: db.plan,
    maxHr,
    day: view,
    baseline,
    week,
    month,
    recentActivities,
    todayActivities,
    journal: db.journal[today] ?? null,
    journalDates,
    journalStreak: journalStreakOf(db, today),
    insight: buildInsight(db, today, view, baseline),
    planProgress: planProgress(db, today),
    totals,
    hasData: Object.keys(db.days).length > 0,
  };
}
