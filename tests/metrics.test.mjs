/**
 * Testes das fórmulas do Pulso.
 *
 * Rodam sobre o build CommonJS de `lib/` (ver tsconfig.test.json), sem
 * precisar de nenhum framework: `npm test` usa o runner nativo do Node.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_STRAIN,
  ZONES,
  computeBaseline,
  recoveryBand,
  recoveryScore,
  sleepScore,
  strainBand,
  strainFromSession,
  strainFromZones,
  sumZones,
  zoneForHr,
} from "../.test-build/metrics.js";
import { csvToDays } from "../.test-build/csv.js";
import { applyIngest } from "../.test-build/ingest.js";
import { addDays, diffDays, recommendedBedtime, weekdayShort } from "../.test-build/date.js";
import { emptyDatabase } from "../.test-build/defaults.js";
import { generateDemoData } from "../.test-build/seed.js";

/* ------------------------------ Esforço ------------------------------ */

test("esforço: sem zonas é zero", () => {
  assert.equal(strainFromZones({ z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 }), 0);
});

test("esforço: cresce com intensidade e respeita o teto de 21", () => {
  const leve = strainFromZones({ z1: 60, z2: 0, z3: 0, z4: 0, z5: 0 });
  const forte = strainFromZones({ z1: 0, z2: 0, z3: 0, z4: 40, z5: 10 });
  assert.ok(forte > leve, "40min em Z4 + 10min em Z5 deve superar 60min em Z1");
  assert.ok(forte <= MAX_STRAIN);

  const ironman = strainFromZones({ z1: 0, z2: 60, z3: 120, z4: 180, z5: 120 });
  assert.equal(ironman, MAX_STRAIN, "dia absurdo satura em 21, não estoura");
});

test("esforço: monotônico em relação ao tempo em zona", () => {
  let anterior = -1;
  for (const minutos of [0, 10, 30, 60, 120]) {
    const valor = strainFromZones({ z1: 0, z2: 0, z3: minutos, z4: 0, z5: 0 });
    assert.ok(valor >= anterior, `Z3 ${minutos}min deveria ser >= ao anterior`);
    anterior = valor;
  }
});

test("esforço de sessão: FC média mais alta pesa mais", () => {
  const leve = strainFromSession(110, 45);
  const intenso = strainFromSession(165, 45);
  assert.ok(intenso > leve);
  assert.ok(intenso <= MAX_STRAIN);
});

test("faixas de esforço cobrem a escala", () => {
  assert.equal(strainBand(0).label, "Leve");
  assert.equal(strainBand(21).label, "Máximo");
  assert.equal(strainBand(10).label, "Forte");
});

/* -------------------------------- Zonas ------------------------------ */

test("zonas: FC acima de 90% da máxima cai em Z5", () => {
  assert.equal(zoneForHr(180, 190), "z5");
  assert.equal(zoneForHr(150, 190), "z3");
  assert.equal(zoneForHr(100, 190), "z1");
});

test("zonas: as cinco faixas são contíguas e cobrem até 100%", () => {
  for (let i = 1; i < ZONES.length; i += 1) {
    assert.equal(ZONES[i - 1].to, ZONES[i].from, "faixas não podem ter buraco");
  }
  assert.equal(ZONES[ZONES.length - 1].to, 1.2);
});

/* -------------------------------- Sono ------------------------------- */

test("sono: 8h com boa composição fica perto da nota máxima", () => {
  const nota = sleepScore(480, 95, { deep: 96, rem: 105, light: 279, awake: 0 });
  assert.ok(nota >= 85, `esperava >= 85, veio ${nota}`);
});

test("sono: 4h pontua bem abaixo de 8h", () => {
  const curto = sleepScore(240, 90, { deep: 40, rem: 50, light: 150, awake: 0 });
  const ideal = sleepScore(480, 90, { deep: 90, rem: 100, light: 290, awake: 0 });
  assert.ok(curto < ideal);
});

test("sono: eficiência baixa derruba a nota", () => {
  const stages = { deep: 90, rem: 100, light: 290, awake: 0 };
  assert.ok(sleepScore(480, 70, stages) < sleepScore(480, 96, stages));
});

/* ----------------------------- Recuperação --------------------------- */

test("recuperação: na linha de base fica próxima de 60", () => {
  const baseline = { hrv: 60, restingHr: 55, respiratoryRate: 14, days: 14 };
  const nota = recoveryScore({ hrv: 60, restingHr: 55, baseline, sleepScore: 75 });
  assert.ok(nota >= 45 && nota <= 70, `esperava 45-70, veio ${nota}`);
});

test("recuperação: HRV acima da base e FC baixa pontuam alto", () => {
  const baseline = { hrv: 60, restingHr: 55, respiratoryRate: 14, days: 14 };
  const bom = recoveryScore({ hrv: 75, restingHr: 50, baseline, sleepScore: 92 });
  const ruim = recoveryScore({ hrv: 45, restingHr: 62, baseline, sleepScore: 50 });
  assert.ok(bom > ruim);
  assert.ok(bom >= 80, `esperava >= 80, veio ${bom}`);
});

test("recuperação: nunca desaba para zero", () => {
  const baseline = { hrv: 70, restingHr: 50, respiratoryRate: 14, days: 14 };
  const pessimo = recoveryScore({ hrv: 30, restingHr: 75, baseline, sleepScore: 20 });
  assert.ok(pessimo >= 15, `piso de 15, veio ${pessimo}`);
  assert.ok(pessimo <= 99);
});

test("recuperação: faixas são consistentes com a nota", () => {
  assert.equal(recoveryBand(90).label, "Pronto");
  assert.equal(recoveryBand(70).label, "Adequado");
  assert.equal(recoveryBand(55).label, "Moderado");
  assert.equal(recoveryBand(40).label, "Baixo");
  assert.equal(recoveryBand(20).label, "Muito baixo");
});

test("linha de base: ignora dias sem HRV e calcula a média", () => {
  const baseline = computeBaseline([
    { score: 0, hrv: 60, restingHr: 50 },
    { score: 0, hrv: 70, restingHr: 52 },
    { score: 0, hrv: 0, restingHr: 0 },
    { score: 0, hrv: 80, restingHr: 54 },
  ]);
  assert.equal(baseline.days, 3);
  assert.equal(Math.round(baseline.hrv), 70);
  assert.equal(Math.round(baseline.restingHr), 52);
});

/* -------------------------------- Datas ------------------------------ */

test("datas: soma de dias atravessa mês e ano", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29", "ano bissexto");
  assert.equal(diffDays("2026-11-01", "2026-12-01"), 30);
});

test("datas: dia da semana em português", () => {
  assert.equal(weekdayShort("2026-12-01"), "TER");
  assert.equal(weekdayShort("2026-12-06"), "DOM");
});

test("horário de deitar recomendado volta no fuso pedido", () => {
  // Acordar 07:00, dormir 8h + 15min de margem => 22:45 do dia anterior.
  const hora = recommendedBedtime(null, 8, "America/Fortaleza", "07:00");
  assert.match(hora, /^2[23]:\d{2}$/);
});

/* ------------------------------- Ingestão ---------------------------- */

function freshDb() {
  return emptyDatabase();
}

test("ingestão: payload achatado preenche o dia", () => {
  const db = freshDb();
  const result = applyIngest(db, {
    date: "2026-11-20",
    steps: 8200,
    sleep_minutes: 445,
    deep_sleep_minutes: 88,
    rem_sleep_minutes: 96,
    hrv: 62,
    resting_hr: 54,
    z1: 12,
    z2: 25,
    z3: 18,
  });

  const day = db.days["2026-11-20"];
  assert.equal(result.date, "2026-11-20");
  assert.equal(day.steps, 8200);
  assert.equal(day.sleep.totalMinutes, 445);
  assert.equal(day.sleep.stages.light, 261, "leve = total - profundo - rem");
  assert.equal(day.recovery.hrv, 62);
  assert.ok(day.strain.score > 0);
  assert.deepEqual(result.updated.sort(), ["esforço", "passos", "recuperação", "sono"].sort());
});

test("ingestão: campos ausentes preservam o que já existia", () => {
  const db = freshDb();
  applyIngest(db, { date: "2026-11-21", steps: 5000, hrv: 60, resting_hr: 52 });
  applyIngest(db, { date: "2026-11-21", steps: 9000 });

  const day = db.days["2026-11-21"];
  assert.equal(day.steps, 9000);
  assert.equal(day.recovery.hrv, 60, "HRV anterior deve sobreviver");
  assert.equal(day.recovery.restingHr, 52);
});

test("ingestão: aceita data em pt-BR e nomes em português", () => {
  const db = freshDb();
  applyIngest(db, { data: "20/11/2026", passos: 4321, sono: { totalMinutes: 400 } });
  assert.ok(db.days["2026-11-20"]);
  assert.equal(db.days["2026-11-20"].steps, 4321);
});

test("ingestão: aceita números no formato brasileiro", () => {
  const db = freshDb();
  applyIngest(db, { date: "2026-11-22", steps: "8.200" });
  assert.equal(db.days["2026-11-22"].steps, 8200);
});

test("ingestão: cria treino a partir de activities", () => {
  const db = freshDb();
  const result = applyIngest(db, {
    date: "2026-11-23",
    activities: [{ type: "corrida", durationMinutes: 42, avgHr: 156, maxHr: 178, distanceKm: 7.4 }],
  });
  assert.equal(result.activitiesAdded, 1);
  assert.equal(db.activities[0].type, "corrida");
  assert.equal(db.activities[0].distanceKm, 7.4);
  assert.ok(db.activities[0].strain > 0);
});

test("ingestão: payload vazio é rejeitado com mensagem clara", () => {
  const db = freshDb();
  assert.throws(() => applyIngest(db, { foo: 1 }), /Nenhum campo reconhecido/);
  assert.throws(() => applyIngest(db, [1, 2, 3]), /objeto JSON/);
});

/* --------------------------------- CSV ------------------------------- */

test("csv: reconhece cabeçalhos em português", () => {
  const csv = `Data;Passos;Sono (min);HRV;FC de repouso
20/11/2026;8200;445;62;54
21/11/2026;5100;380;58;56`;
  const result = csvToDays(csv, { timezone: "America/Fortaleza" });
  assert.equal(result.days.length, 2);
  const dia = result.days.find((d) => d.date === "2026-11-20");
  assert.equal(dia.steps, 8200);
  assert.equal(dia.sleep.totalMinutes, 445);
  assert.equal(dia.recovery.hrv, 62);
});

test("csv: reconhece cabeçalhos em inglês e datas ISO", () => {
  const csv = `date,steps,sleep_minutes,hrv,resting_hr
2026-11-20,7000,420,55,58`;
  const result = csvToDays(csv);
  assert.equal(result.days.length, 1);
  assert.equal(result.days[0].date, "2026-11-20");
  assert.equal(result.days[0].steps, 7000);
});

test("csv: soma linhas do mesmo dia", () => {
  const csv = `date,steps
2026-11-20,1000
2026-11-20,2500`;
  const result = csvToDays(csv);
  assert.equal(result.days[0].steps, 3500);
});

test("csv: arquivo irreconhecível devolve aviso em vez de explodir", () => {
  const result = csvToDays("a,b,c\n1,2,3");
  assert.equal(result.days.length, 0);
  assert.ok(result.warnings.length > 0);
});

/* ------------------------------- Demo -------------------------------- */

test("demo: gera histórico determinístico e coerente", () => {
  const a = generateDemoData({ days: 10, timezone: "America/Fortaleza" });
  const b = generateDemoData({ days: 10, timezone: "America/Fortaleza" });
  assert.deepEqual(Object.keys(a.days).sort(), Object.keys(b.days).sort());
  assert.equal(Object.keys(a.days).length, 10);

  for (const day of Object.values(a.days)) {
    assert.ok(day.sleep.totalMinutes > 0);
    assert.ok(day.steps >= 0);
    const minutos = sumZones(day.strain.hrZoneMinutes);
    assert.ok(minutos >= 0);
  }
});

/* --------------------------- Apple Health ---------------------------- */

import {
  applyHealthExport,
  applySkinTempBaseline,
  decodeHeaderText,
  localDateKey,
  parseHealthDate,
  parseHealthExport,
} from "../.test-build/health.js";
import { estimateDayStrain, strainFromActiveEnergy, zonesFromHeartRateSeries } from "../.test-build/metrics.js";

const TZ = "America/Fortaleza";
const MAX_HR = 189;

test("apple: entende o formato de data do Health Auto Export", () => {
  const ms = parseHealthDate("2024-02-06 07:00:00 -0800");
  assert.ok(ms !== null);
  // 07:00 em -08:00 é 15:00 UTC.
  assert.equal(new Date(ms).toISOString(), "2024-02-06T15:00:00.000Z");
});

test("apple: aceita data sem fuso e com Z", () => {
  assert.ok(parseHealthDate("2024-02-06 07:00:00") !== null);
  assert.ok(parseHealthDate("2024-02-06T07:00:00Z") !== null);
  assert.equal(parseHealthDate("qualquer coisa"), null);
  assert.equal(parseHealthDate(null), null);
});

test("apple: converte instante para o dia local do usuário", () => {
  const ms = parseHealthDate("2024-02-06 23:30:00 -0300");
  assert.equal(localDateKey(ms, TZ), "2024-02-06");
  // 02:00 UTC do dia 07 ainda é dia 06 em Fortaleza (UTC-3).
  const tarde = parseHealthDate("2024-02-07 02:00:00 +0000");
  assert.equal(localDateKey(tarde, TZ), "2024-02-06");
});

test("apple: métricas resumidas viram um dia completo", () => {
  const payload = {
    data: {
      metrics: [
        { name: "step_count", units: "count", data: [{ qty: 8200, date: "2026-12-01 18:00:00 -0300" }] },
        { name: "active_energy", units: "kcal", data: [{ qty: 420, date: "2026-12-01 18:00:00 -0300" }] },
        { name: "basal_energy_burned", units: "kcal", data: [{ qty: 1500, date: "2026-12-01 18:00:00 -0300" }] },
        { name: "heart_rate_variability", units: "ms", data: [{ qty: 62, date: "2026-12-01 07:00:00 -0300" }] },
        { name: "resting_heart_rate", units: "count/min", data: [{ qty: 54, date: "2026-12-01 07:00:00 -0300" }] },
        { name: "oxygen_saturation", units: "%", data: [{ qty: 0.97, date: "2026-12-01 07:00:00 -0300" }] },
        { name: "respiratory_rate", units: "count/min", data: [{ qty: 14.5, date: "2026-12-01 07:00:00 -0300" }] },
        {
          name: "sleep_analysis",
          units: "hr",
          data: [
            {
              date: "2026-12-01 00:00:00 -0300",
              totalSleep: 7.5,
              deep: 1.5,
              core: 3.5,
              rem: 2.0,
              asleep: 0.5,
              awake: 0.3,
              inBed: 8.0,
              sleepStart: "2026-11-30 23:00:00 -0300",
              sleepEnd: "2026-12-01 06:30:00 -0300",
            },
          ],
        },
      ],
    },
  };

  const result = parseHealthExport(payload, { timezone: TZ, maxHr: MAX_HR });
  assert.equal(result.days.length, 1);

  const day = result.days[0];
  assert.equal(day.date, "2026-12-01");
  assert.equal(day.steps, 8200);
  assert.equal(day.recovery.hrv, 62);
  assert.equal(day.recovery.restingHr, 54);
  assert.equal(day.recovery.spo2, 97, "SpO2 0,97 vira 97%");
  assert.equal(day.sleep.totalMinutes, 450, "7,5h = 450min");
  assert.equal(day.sleep.stages.deep, 90);
  assert.equal(day.sleep.stages.rem, 120);
  assert.equal(day.sleep.stages.light, 240, "core + asleep viram 'leve'");
  assert.ok(day.strain.score > 0, "esforço estimado pela energia ativa");
  assert.equal(day.calories, 1920, "ativa + basal");
  assert.ok(day.sleep.bedtime && day.sleep.wakeTime, "guarda início e fim do sono");
});

test("apple: sono por segmentos é somado por fase", () => {
  const seg = (start, end, value, qty) => ({
    date: start,
    start,
    end,
    value,
    qty,
  });

  const payload = {
    data: {
      metrics: [
        {
          name: "sleep_analysis",
          units: "hr",
          data: [
            seg("2026-11-30 23:00:00 -0300", "2026-11-30 23:30:00 -0300", "Core", 0.5),
            seg("2026-11-30 23:30:00 -0300", "2026-12-01 00:15:00 -0300", "Deep", 0.75),
            seg("2026-12-01 00:15:00 -0300", "2026-12-01 01:15:00 -0300", "REM", 1.0),
            seg("2026-12-01 01:15:00 -0300", "2026-12-01 01:30:00 -0300", "Awake", 0.25),
            seg("2026-12-01 01:30:00 -0300", "2026-12-01 03:00:00 -0300", "Core", 1.5),
          ],
        },
      ],
    },
  };

  const result = parseHealthExport(payload, { timezone: TZ, maxHr: MAX_HR });
  const day = result.days[0];

  // O sono termina em 01/12, então o dia é 01/12.
  assert.equal(day.date, "2026-12-01");
  assert.equal(day.sleep.stages.deep, 45);
  assert.equal(day.sleep.stages.rem, 60);
  assert.equal(day.sleep.stages.light, 120, "0,5h + 1,5h de core");
  assert.equal(day.sleep.stages.awake, 15);
  assert.equal(day.sleep.totalMinutes, 225, "profundo + REM + leve");
});

test("apple: treino vira atividade com FC e distância", () => {
  const payload = {
    data: {
      workouts: [
        {
          id: "550e8400-e29b-41d4-a716-446655440000",
          name: "Running",
          start: "2026-12-01 07:00:00 -0300",
          end: "2026-12-01 07:30:00 -0300",
          duration: 1800,
          distance: { qty: 3.5, units: "mi" },
          activeEnergyBurned: { qty: 350, units: "kcal" },
          heartRate: { min: { qty: 120 }, avg: { qty: 150 }, max: { qty: 175 } },
        },
      ],
    },
  };

  const result = parseHealthExport(payload, { timezone: TZ, maxHr: MAX_HR });
  assert.equal(result.activities.length, 1);

  const act = result.activities[0];
  assert.equal(act.type, "corrida");
  assert.equal(act.date, "2026-12-01");
  assert.equal(act.durationMinutes, 30);
  assert.equal(act.avgHr, 150);
  assert.equal(act.maxHr, 175);
  assert.equal(act.calories, 350);
  assert.equal(act.distanceKm, 5.63, "3,5 milhas viram km");
  assert.equal(act.id, "health-550e8400-e29b-41d4-a716-446655440000");
});

test("apple: zonas saem da série de FC do treino", () => {
  const payload = {
    data: {
      workouts: [
        {
          id: "w1",
          name: "Traditional Strength Training",
          start: "2026-12-01 18:00:00 -0300",
          duration: 2700,
          heartRateData: [
            { date: "2026-12-01 18:00:00 -0300", Avg: 110 },
            { date: "2026-12-01 18:01:00 -0300", Avg: 140 },
            { date: "2026-12-01 18:02:00 -0300", Avg: 160 },
            { date: "2026-12-01 18:03:00 -0300", Avg: 175 },
          ],
        },
      ],
    },
  };

  const result = parseHealthExport(payload, { timezone: TZ, maxHr: MAX_HR });
  const act = result.activities[0];
  assert.equal(act.type, "forca");
  assert.ok(act.hrZoneMinutes, "zonas calculadas a partir da série");
  assert.ok(sumZones(act.hrZoneMinutes) > 0);
});

test("apple: treino repetido não duplica", () => {
  const payload = {
    data: {
      workouts: [
        { id: "repetido", name: "Cycling", start: "2026-12-01 06:00:00 -0300", duration: 3600 },
      ],
    },
  };

  const db = emptyDatabase();
  const first = applyHealthExport(db, payload, { timezone: TZ });
  const second = applyHealthExport(db, payload, { timezone: TZ });

  assert.equal(first.activitiesAdded, 1);
  assert.equal(second.activitiesAdded, 0, "mesmo id não entra duas vezes");
  assert.equal(db.activities.length, 1);
});

test("apple: mesclagem preserva dados que já existiam", () => {
  const db = emptyDatabase();
  db.days["2026-12-01"] = {
    date: "2026-12-01",
    sleep: null,
    recovery: null,
    strain: null,
    steps: 0,
    calories: 0,
    stress: 42,
    source: "manual",
    updatedAt: new Date().toISOString(),
  };

  applyHealthExport(
    db,
    { data: { metrics: [{ name: "step_count", units: "count", data: [{ qty: 9000, date: "2026-12-01 12:00:00 -0300" }] }] } },
    { timezone: TZ },
  );

  assert.equal(db.days["2026-12-01"].steps, 9000);
  assert.equal(db.days["2026-12-01"].stress, 42, "estresse registrado à mão sobrevive");
});

test("apple: payload vazio avisa em vez de explodir", () => {
  const result = parseHealthExport({}, { timezone: TZ, maxHr: MAX_HR });
  assert.equal(result.days.length, 0);
  assert.ok(result.warnings.length > 0);
});

test("apple: métrica desconhecida é listada, não quebra", () => {
  const result = parseHealthExport(
    { data: { metrics: [{ name: "flights_climbed", units: "count", data: [{ qty: 12, date: "2026-12-01 12:00:00 -0300" }] }] } },
    { timezone: TZ, maxHr: MAX_HR },
  );
  assert.deepEqual(result.metricsIgnored, ["flights_climbed"]);
});

test("apple: temperatura da pele vira desvio da própria base", () => {
  const db = emptyDatabase();
  const mk = (date, temp) => ({
    data: {
      metrics: [
        { name: "apple_sleeping_wrist_temperature", units: "degC", data: [{ qty: temp, date: `${date} 07:00:00 -0300` }] },
        { name: "heart_rate_variability", units: "ms", data: [{ qty: 60, date: `${date} 07:00:00 -0300` }] },
      ],
    },
  });

  applyHealthExport(db, mk("2026-11-01", 35.0), { timezone: TZ });
  applyHealthExport(db, mk("2026-11-02", 35.1), { timezone: TZ });
  applyHealthExport(db, mk("2026-11-03", 35.0), { timezone: TZ });
  applyHealthExport(db, mk("2026-11-04", 35.8), { timezone: TZ });

  const last = db.days["2026-11-04"];
  assert.ok(last.skinTempC > 35.5, "guarda o valor absoluto");
  assert.ok(last.recovery.skinTempDelta >= 0.5, `desvio esperado ~0,8°C, veio ${last.recovery.skinTempDelta}`);
});

test("esforço por energia: satura e nunca estoura", () => {
  assert.equal(strainFromActiveEnergy(0), 0);
  assert.ok(strainFromActiveEnergy(300) < strainFromActiveEnergy(900));
  assert.ok(strainFromActiveEnergy(5000) <= 21);
});

test("zonas por série: intervalos longos são limitados", () => {
  const zones = zonesFromHeartRateSeries(
    [
      { date: 0, hr: 170 },
      { date: 60_000, hr: 170 },
      // salto de 3 horas: não pode virar 180 minutos de Z4
    ],
    189,
    5,
  );
  assert.ok(sumZones(zones) <= 5, `esperava <= 5 min, veio ${sumZones(zones)}`);
});

test("esforço do dia informa a base usada", () => {
  assert.equal(estimateDayStrain({ steps: 9000 }).basis, "passos");
  assert.equal(estimateDayStrain({ activeCalories: 500 }).basis, "energia");
  assert.equal(
    estimateDayStrain({ zones: { z1: 10, z2: 0, z3: 0, z4: 0, z5: 0 } }).basis,
    "zonas",
  );
  assert.equal(estimateDayStrain({}).basis, "nenhuma");
});

/* ----------------------- Saúde da sincronização ---------------------- */

import { relativeFromNow } from "../.test-build/date.js";
import { normalizeDb } from "../.test-build/store.js";

test("tempo relativo: cobre de segundos a meses", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const at = (iso) => relativeFromNow(iso, now);

  assert.equal(at("2026-12-01T11:59:30Z"), "agora");
  assert.equal(at("2026-12-01T11:45:00Z"), "há 15 min");
  assert.equal(at("2026-12-01T09:00:00Z"), "há 3 h");
  assert.equal(at("2026-11-30T12:00:00Z"), "há 1 dia");
  assert.equal(at("2026-11-27T12:00:00Z"), "há 4 dias");
  assert.equal(at(null), "nunca");
  assert.equal(at("data inválida"), "nunca");
});

test("banco novo já tem registro de sincronização zerado", () => {
  const db = emptyDatabase();
  assert.deepEqual(db.sync, {
    healthMetrics: null,
    healthWorkouts: null,
    ingest: null,
    healthCount: 0,
    ingestCount: 0,
  });
});

test("envio do Apple Health grava o resumo do último payload", () => {
  const db = emptyDatabase();
  const payload = {
    data: {
      metrics: [
        { name: "step_count", units: "count", data: [{ qty: 5000, date: "2026-12-01 12:00:00 -0300" }] },
        { name: "flights_climbed", units: "count", data: [{ qty: 3, date: "2026-12-01 12:00:00 -0300" }] },
      ],
    },
  };

  const applied = applyHealthExport(db, payload, { timezone: TZ });

  // O registro de sync é gravado pela rota; aqui validamos que o parser
  // entrega o que a rota precisa para montar esse resumo.
  assert.equal(applied.days.length, 1);
  assert.deepEqual(applied.metricsSeen, ["step_count"]);
  assert.deepEqual(applied.metricsIgnored, ["flights_climbed"]);
  assert.equal(applied.days[0].steps, 5000);
});

test("banco antigo, sem os campos novos, é remendado ao ler", () => {
  // Formato de antes do Apple Health: sem `sync`, sem `tokens`.
  const antigo = {
    version: 1,
    days: { "2026-11-01": { date: "2026-11-01", steps: 1000 } },
    activities: [],
    journal: {},
    plan: { steps: 5000 },
    settings: { displayName: "Antigo" },
    seeded: true,
  };

  const db = normalizeDb(antigo);

  assert.deepEqual(db.sync, {
    healthMetrics: null,
    healthWorkouts: null,
    ingest: null,
    healthCount: 0,
    ingestCount: 0,
  });
  assert.deepEqual(db.tokens, []);
  assert.equal(db.plan.steps, 5000, "preserva o que já existia");
  assert.equal(db.plan.sleepHours, 8, "preenche o que faltava");
  assert.equal(db.settings.timezone, "America/Fortaleza");
  assert.equal(db.days["2026-11-01"].steps, 1000);
});

test("banco corrompido não derruba o app", () => {
  for (const entrada of [null, undefined, "texto", 42, []]) {
    const db = normalizeDb(entrada);
    assert.deepEqual(db.days, {});
    assert.deepEqual(db.activities, []);
  }
});

test("sync parcial é completado sem perder contadores", () => {
  const db = normalizeDb({ sync: { healthCount: 7, healthMetrics: { at: "2026-12-01T10:00:00Z" } } });
  assert.equal(db.sync.healthCount, 7);
  assert.equal(db.sync.ingestCount, 0);
  assert.equal(db.sync.healthMetrics.at, "2026-12-01T10:00:00Z");
  assert.equal(db.sync.healthWorkouts, null);
});

test("banco com sync no formato antigo continua legível", () => {
  // Antes de separar métricas e treinos o campo era um único `health`.
  const db = normalizeDb({ sync: { health: { at: "2026-12-01T10:00:00Z" }, healthCount: 3 } });
  assert.equal(db.sync.healthCount, 3);
  assert.deepEqual(db.sync.healthMetrics, null, "campo antigo é descartado sem quebrar");
});

test("cabeçalho com acento é recuperado do latin-1", () => {
  // "Pulso — métricas" em UTF-8, lido como latin-1 (como o Node entrega headers).
  const corrompido = Buffer.from("Pulso — métricas", "utf8").toString("latin1");
  assert.equal(decodeHeaderText(corrompido), "Pulso — métricas");

  // ASCII puro passa intacto.
  assert.equal(decodeHeaderText("Pulso - metricas"), "Pulso - metricas");
  // Latin-1 legítimo (que não é UTF-8 válido) é preservado como veio.
  assert.equal(decodeHeaderText("Café"), "Café");
  assert.equal(decodeHeaderText(null), null);
  assert.equal(decodeHeaderText(""), null);
});

/* -------------------- Regra única de saúde do sync ------------------- */

import { syncHealthOf, toneForRecord, worstTone } from "../.test-build/sync.js";

const HORA = 3_600_000;
const agora = Date.parse("2026-12-01T12:00:00Z");
const iso = (msAtras) => new Date(agora - msAtras).toISOString();

test("sync: frescor por tempo", () => {
  assert.equal(toneForRecord(null, agora), "idle");
  assert.equal(toneForRecord({ at: iso(1 * HORA) }, agora), "ok");
  assert.equal(toneForRecord({ at: iso(20 * HORA) }, agora), "warn");
  assert.equal(toneForRecord({ at: iso(50 * HORA) }, agora), "alert");
});

test("sync: pior estado vence", () => {
  assert.equal(worstTone(["ok", "ok"]), "ok");
  assert.equal(worstTone(["ok", "warn"]), "warn");
  assert.equal(worstTone(["ok", "alert"]), "alert");
  // Fonte nunca usada é o menos severo: não deve derrubar quem funciona.
  assert.equal(worstTone(["idle", "ok"]), "ok");
  assert.equal(worstTone(["idle", "idle"]), "idle");
  assert.equal(worstTone([]), "idle");
});

test("sync: automação parada não é escondida pela que funciona", () => {
  // O bug que a regra única corrige: métricas paradas há 3 dias,
  // treinos enviando agora. Antes a home mostrava tudo verde.
  const sync = {
    healthMetrics: { at: iso(72 * HORA), automation: "métricas", days: 1, activities: 0, metricsSeen: [], metricsIgnored: [], dates: [], warnings: [] },
    healthWorkouts: { at: iso(0.1 * HORA), automation: "treinos", days: 0, activities: 2, metricsSeen: [], metricsIgnored: [], dates: [], warnings: [] },
    ingest: null,
    healthCount: 2,
    ingestCount: 0,
  };

  const health = syncHealthOf(sync, agora);
  assert.equal(health.tone, "alert");
  assert.equal(health.headline, "Sincronização parada");
  assert.equal(health.worstLabel, "Métricas");
  assert.ok(health.detail.includes("Métricas"), "aponta qual automação está parada");
});

test("sync: tudo em dia quando todas as fontes enviam", () => {
  const sync = {
    healthMetrics: { at: iso(1 * HORA), automation: "m", days: 1, activities: 0, metricsSeen: [], metricsIgnored: [], dates: [], warnings: [] },
    healthWorkouts: { at: iso(2 * HORA), automation: "t", days: 0, activities: 1, metricsSeen: [], metricsIgnored: [], dates: [], warnings: [] },
    ingest: null,
    healthCount: 5,
    ingestCount: 0,
  };

  const health = syncHealthOf(sync, agora);
  assert.equal(health.tone, "ok");
  assert.equal(health.headline, "Sincronizando");
  assert.equal(health.worstLabel, null);
});

test("sync: nada configurado ainda é 'idle', não erro", () => {
  const health = syncHealthOf(
    { healthMetrics: null, healthWorkouts: null, ingest: null, healthCount: 0, ingestCount: 0 },
    agora,
  );
  assert.equal(health.tone, "idle");
  assert.equal(health.headline, "Aguardando o primeiro envio");
  assert.equal(health.latestAt, null);
});

test("sync: fonte nunca usada não conta contra as que funcionam", () => {
  // Métricas em dia, treinos nunca configurados: não é alerta.
  const health = syncHealthOf(
    {
      healthMetrics: { at: iso(1 * HORA), automation: "m", days: 1, activities: 0, metricsSeen: [], metricsIgnored: [], dates: [], warnings: [] },
      healthWorkouts: null,
      ingest: null,
      healthCount: 1,
      ingestCount: 0,
    },
    agora,
  );
  assert.equal(health.tone, "ok");
});

test("sync: concordância em português", () => {
  const rec = (at) => ({ at, automation: "x", days: 1, activities: 0, metricsSeen: [], metricsIgnored: [], dates: [], warnings: [] });

  const metricasParadas = syncHealthOf(
    {
      healthMetrics: rec(iso(72 * HORA)),
      healthWorkouts: rec(iso(1 * HORA)),
      ingest: null,
      healthCount: 2,
      ingestCount: 0,
    },
    agora,
  );
  assert.equal(metricasParadas.worstPhrase, "Métricas paradas");

  const treinosParados = syncHealthOf(
    {
      healthMetrics: rec(iso(1 * HORA)),
      healthWorkouts: rec(iso(72 * HORA)),
      ingest: null,
      healthCount: 2,
      ingestCount: 0,
    },
    agora,
  );
  assert.equal(treinosParados.worstPhrase, "Treinos parados");
});

/* -------------------------- Diagnóstico do Redis --------------------- */

test("storage: Vercel sem Redis cai para memória (não tenta escrever disco)", async () => {
  const { storageMode } = await import("../.test-build/store.js");
  const antes = { ...process.env };
  try {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.PULSO_DATA_FILE;

    process.env.VERCEL = "1";
    assert.equal(storageMode(), "memory");

    // Localmente (sem VERCEL) o arquivo é o padrão.
    delete process.env.VERCEL;
    assert.equal(storageMode(), "file");

    // Com as variáveis REST, Redis vence tudo.
    process.env.KV_REST_API_URL = "https://exemplo.upstash.io";
    process.env.KV_REST_API_TOKEN = "x";
    assert.equal(storageMode(), "redis");
  } finally {
    for (const key of Object.keys(process.env)) {
      if (!(key in antes)) delete process.env[key];
    }
    Object.assign(process.env, antes);
  }
});

test("storage: só URL sem token não é Redis", async () => {
  const { storageMode } = await import("../.test-build/store.js");
  const antes = { ...process.env };
  try {
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.KV_REST_API_URL = "https://exemplo.upstash.io";
    assert.notEqual(storageMode(), "redis", "sem token o modo não pode ser redis");
  } finally {
    for (const key of Object.keys(process.env)) {
      if (!(key in antes)) delete process.env[key];
    }
    Object.assign(process.env, antes);
  }
});

/* --------------------- Export nativo do Apple Health ------------------ */

import {
  AppleHealthXmlParser,
  mergeAppleImport,
  parseAppleDate,
} from "../.test-build/apple-health-xml.js";

/** Roda o parser sobre um XML sintético e devolve o resultado. */
function parseXml(xml, timezone = TZ) {
  const parser = new AppleHealthXmlParser({ timezone });
  let carry = parser.feed(xml);
  if (carry.trim()) parser.feed(carry + "\n");
  return parser.finish();
}

const CABECALHO = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData locale="pt_BR">
 <ExportDate value="2026-12-01 21:00:00 -0300"/>
 <Me HKCharacteristicTypeIdentifierDateOfBirth="1994-03-15" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSexMale"/>
`;

test("xml: lê data no formato do HealthKit", () => {
  assert.equal(parseAppleDate("2026-12-01 07:30:00 -0300"), Date.parse("2026-12-01T10:30:00Z"));
  assert.equal(parseAppleDate("2026-12-01 07:30:00 +0000"), Date.parse("2026-12-01T07:30:00Z"));
  assert.equal(parseAppleDate("nada"), null);
});

test("xml: passos, energia e FC viram um dia", () => {
  const xml = `${CABECALHO}
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="2026-12-01 09:00:00 -0300" endDate="2026-12-01 10:00:00 -0300" value="1200"/>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="2026-12-01 15:00:00 -0300" endDate="2026-12-01 16:00:00 -0300" value="800"/>
 <Record type="HKQuantityTypeIdentifierActiveEnergyBurned" sourceName="iPhone" unit="Cal" startDate="2026-12-01 12:00:00 -0300" endDate="2026-12-01 13:00:00 -0300" value="250"/>
 <Record type="HKQuantityTypeIdentifierBasalEnergyBurned" sourceName="iPhone" unit="Cal" startDate="2026-12-01 12:00:00 -0300" endDate="2026-12-01 13:00:00 -0300" value="1600"/>
 <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Mi Fitness" unit="count/min" startDate="2026-12-01 03:00:00 -0300" endDate="2026-12-01 04:00:00 -0300" value="52"/>
 <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Mi Fitness" unit="count/min" startDate="2026-12-01 18:00:00 -0300" endDate="2026-12-01 19:00:00 -0300" value="120"/>
</HealthData>`;

  const r = parseXml(xml);
  assert.equal(r.days.length, 1);

  const dia = r.days[0];
  assert.equal(dia.date, "2026-12-01");
  assert.equal(dia.steps, 2000, "soma dentro da mesma fonte");
  assert.equal(dia.activeCalories, 250);
  assert.equal(dia.basalCalories, 1600);
  assert.equal(dia.restingHr, 52, "repouso = menor leitura");
  assert.equal(r.profile.birthDate, "1994-03-15");
});

test("xml: passos de fontes diferentes não somam (evita contagem dupla)", () => {
  // Confirmamos no export real: 59 dias têm passos do iPhone e do Mi Fitness.
  const xml = `${CABECALHO}
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="2026-12-01 09:00:00 -0300" endDate="2026-12-01 10:00:00 -0300" value="3000"/>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Mi Fitness" unit="count" startDate="2026-12-01 09:00:00 -0300" endDate="2026-12-01 10:00:00 -0300" value="2000"/>
</HealthData>`;

  const dia = parseXml(xml).days[0];
  assert.equal(dia.steps, 3000, "usa o maior, não 5000");
});

test("xml: energia ativa prioriza a medição da Apple", () => {
  // O Mi Fitness declara energia ~10x maior (0,3-1,0 kcal/passo). Se somássemos
  // ou pegássemos o máximo, um dia de 1.300 passos viraria esforço máximo.
  const device = "&lt;&lt;HKDevice: 0x1&gt;, name:iPhone, manufacturer:Apple Inc., model:iPhone, hardware:iPhone15,4&gt;";
  const xml = `${CABECALHO}
 <Record type="HKQuantityTypeIdentifierActiveEnergyBurned" sourceName="iPhone" unit="Cal" device="${device}" startDate="2026-12-01 12:00:00 -0300" endDate="2026-12-01 13:00:00 -0300" value="43"/>
 <Record type="HKQuantityTypeIdentifierActiveEnergyBurned" sourceName="Mi Fitness" unit="Cal" startDate="2026-12-01 12:00:00 -0300" endDate="2026-12-01 13:00:00 -0300" value="1255"/>
</HealthData>`;

  const dia = parseXml(xml).days[0];
  assert.equal(dia.activeCalories, 43, "usa a fonte Apple, não o valor inflado");
});

test("xml: sem fonte Apple, usa a que houver", () => {
  const xml = `${CABECALHO}
 <Record type="HKQuantityTypeIdentifierActiveEnergyBurned" sourceName="Mi Fitness" unit="Cal" startDate="2026-12-01 12:00:00 -0300" endDate="2026-12-01 13:00:00 -0300" value="300"/>
</HealthData>`;
  assert.equal(parseXml(xml).days[0].activeCalories, 300);
});

test("xml: sono pertence ao dia em que você acordou", () => {
  // Noite de 30/11 22:49 → 01/12 06:29 deve contar como 01/12.
  const xml = `${CABECALHO}
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Mi Fitness" value="HKCategoryValueSleepAnalysisInBed" startDate="2026-11-30 22:49:00 -0300" endDate="2026-12-01 06:29:00 -0300"/>
</HealthData>`;

  const r = parseXml(xml);
  assert.equal(r.days.length, 1);
  assert.equal(r.days[0].date, "2026-12-01", "não 30/11");
  assert.equal(r.days[0].sleep.totalMinutes, 460);
  assert.equal(r.days[0].sleep.stagesMissing, true, "só tempo na cama, sem fases");
});

test("xml: fases do sono são somadas quando existem", () => {
  const xml = `${CABECALHO}
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="2026-11-30 23:00:00 -0300" endDate="2026-12-01 01:00:00 -0300"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" value="HKCategoryValueSleepAnalysisAsleepDeep" startDate="2026-12-01 01:00:00 -0300" endDate="2026-12-01 02:00:00 -0300"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" value="HKCategoryValueSleepAnalysisAsleepREM" startDate="2026-12-01 02:00:00 -0300" endDate="2026-12-01 03:00:00 -0300"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" value="HKCategoryValueSleepAnalysisAwake" startDate="2026-12-01 03:00:00 -0300" endDate="2026-12-01 03:15:00 -0300"/>
</HealthData>`;

  const sono = parseXml(xml).days[0].sleep;
  assert.equal(sono.totalMinutes, 240, "core + deep + rem");
  assert.equal(sono.deep, 60);
  assert.equal(sono.rem, 60);
  assert.equal(sono.core, 120);
  assert.equal(sono.awake, 15);
  assert.equal(sono.stagesMissing, false);
});

test("xml: treino vira atividade com duração, kcal e distância", () => {
  const xml = `${CABECALHO}
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="31.5" durationUnit="min" sourceName="Mi Fitness" startDate="2026-12-01 06:40:00 -0300" endDate="2026-12-01 07:12:00 -0300">
  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="2026-12-01 06:40:00 -0300" endDate="2026-12-01 07:12:00 -0300" sum="402" unit="Cal"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="2026-12-01 06:40:00 -0300" endDate="2026-12-01 07:12:00 -0300" sum="4.6" unit="mi"/>
 </Workout>
</HealthData>`;

  const r = parseXml(xml);
  assert.equal(r.workouts.length, 1);
  const w = r.workouts[0];
  assert.equal(w.type, "corrida");
  assert.equal(w.durationMinutes, 32);
  assert.equal(w.calories, 402);
  assert.equal(w.distanceKm, 7.4, "milhas convertidas");
  assert.equal(w.date, "2026-12-01");
});

test("xml: mesclagem não apaga registro manual", () => {
  const db = emptyDatabase();
  db.days["2026-12-01"] = {
    date: "2026-12-01",
    sleep: null,
    recovery: null,
    strain: null,
    steps: 0,
    calories: 0,
    stress: 55,
    source: "manual",
    updatedAt: new Date().toISOString(),
  };

  const r = parseXml(`${CABECALHO}
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="2026-12-01 09:00:00 -0300" endDate="2026-12-01 10:00:00 -0300" value="4000"/>
</HealthData>`);

  const summary = mergeAppleImport(db, r);
  assert.equal(summary.daysImported, 0);
  assert.equal(summary.daysUpdated, 1);
  assert.equal(db.days["2026-12-01"].steps, 4000, "completa o que faltava");
  assert.equal(db.days["2026-12-01"].stress, 55, "preserva o registro manual");
});

test("xml: treino repetido não duplica na segunda importação", () => {
  const xml = `${CABECALHO}
 <Workout workoutActivityType="HKWorkoutActivityTypeWalking" duration="30" durationUnit="min" sourceName="iPhone" startDate="2026-12-01 08:00:00 -0300" endDate="2026-12-01 08:30:00 -0300"/>
</HealthData>`;

  const db = emptyDatabase();
  const a = mergeAppleImport(db, parseXml(xml));
  const b = mergeAppleImport(db, parseXml(xml));

  assert.equal(a.activitiesAdded, 1);
  assert.equal(b.activitiesAdded, 0);
  assert.equal(db.activities.length, 1);
});

test("xml: parser em blocos dá o mesmo resultado que de uma vez", () => {
  const xml = `${CABECALHO}
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="2026-12-01 09:00:00 -0300" endDate="2026-12-01 10:00:00 -0300" value="1234"/>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" startDate="2026-12-02 09:00:00 -0300" endDate="2026-12-02 10:00:00 -0300" value="5678"/>
</HealthData>`;

  const inteiro = parseXml(xml);

  // Fatia em pedaços de 40 caracteres, como o stream do navegador faz.
  const parser = new AppleHealthXmlParser({ timezone: TZ });
  let carry = "";
  for (let i = 0; i < xml.length; i += 40) {
    carry = parser.feed(carry + xml.slice(i, i + 40));
  }
  if (carry.trim()) parser.feed(carry + "\n");
  const fatiado = parser.finish();

  assert.deepEqual(
    fatiado.days.map((d) => [d.date, d.steps]),
    inteiro.days.map((d) => [d.date, d.steps]),
  );
});

test("ingestão: energia ativa sozinha vira esforço", () => {
  // Corpo exato documentado para o Atalho do iOS: sem zonas de FC.
  const db = freshDb();
  const result = applyIngest(db, {
    steps: 8200,
    hrv: 62,
    resting_hr: 54,
    active_calories: 430,
    sleep_minutes: 445,
  });

  const day = db.days[result.date];
  assert.equal(day.steps, 8200);
  assert.equal(day.recovery.hrv, 62);
  assert.equal(day.recovery.restingHr, 54);
  assert.equal(day.strain.activeCalories, 430, "energia não pode ser descartada");
  assert.ok(day.strain.score > 0, `esforço deveria vir da energia, veio ${day.strain.score}`);
  assert.ok(result.updated.includes("esforço"));
});

test("ingestão: zonas continuam tendo prioridade sobre a energia", () => {
  const db = freshDb();
  applyIngest(db, {
    date: "2026-11-25",
    z1: 10, z2: 30, z3: 25, z4: 10, z5: 2,
    active_calories: 200,
  });
  const day = db.days["2026-11-25"];
  assert.equal(day.strain.activeCalories, 200, "guarda a energia");
  // Zonas dão esforço maior que 200 kcal sozinhas.
  assert.ok(day.strain.score > strainFromActiveEnergy(200));
});

test("ingestão: valores vazios do Atalho não quebram", () => {
  // No Atalhos, uma variável vazia pode chegar como "" ou "0".
  const db = freshDb();
  const result = applyIngest(db, {
    steps: "8200",
    hrv: "",
    resting_hr: "0",
    active_calories: "",
  });
  const day = db.days[result.date];
  assert.equal(day.steps, 8200);
  assert.equal(day.recovery, null, "HRV vazia não cria recuperação falsa");
});
