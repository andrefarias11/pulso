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
