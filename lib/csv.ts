/**
 * Importação de CSV.
 *
 * Serve para os arquivos que o Mi Fitness / Xiaomi Home entregam quando você
 * pede "Exportar dados" (a Xiaomi manda um ZIP com vários CSVs), para o
 * Takeout do Google Fit e para qualquer planilha sua no Excel/Sheets.
 *
 * O parser não exige nomes de coluna exatos: ele procura por sinônimos em
 * português e inglês. Assim um arquivo com "Passos", "steps" ou "step_count"
 * funciona igual.
 */

import { todayInTz } from "./date";
import { normalizeSleep, sleepScore } from "./metrics";
import type { DayRecord, SleepRecord } from "./types";

export type CsvTable = {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: string;
};

function detectDelimiter(sample: string): string {
  const candidates = [",", ";", "\t", "|"];
  const counts = candidates.map((d) => (sample.match(new RegExp(`\\${d}`, "g")) ?? []).length);
  const best = counts.indexOf(Math.max(...counts));
  return candidates[best] ?? ",";
}

/** Parser de CSV com suporte a aspas, aspas escapadas e quebras dentro do campo. */
export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const firstLine = clean.split("\n")[0] ?? "";
  const delimiter = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];

    if (inQuotes) {
      if (char === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length === 0) return { headers: [], rows: [], delimiter };

  const headers = nonEmpty[0].map((h) => h.trim());
  const dataRows = nonEmpty.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = (cells[index] ?? "").trim();
    });
    return record;
  });

  return { headers, rows: dataRows, delimiter };
}

/* --------------------------- Reconhecimento ---------------------------- */

const ALIASES = {
  date: ["date", "data", "day", "dia", "start_time", "starttime", "start", "inicio", "início", "timestamp", "time"],
  end: ["end_time", "endtime", "end", "fim"],
  steps: ["steps", "passos", "step_count", "stepcount", "total_steps", "totalsteps", "contagem de passos"],
  sleep: [
    "sleep_minutes",
    "sleepminutes",
    "sono_minutos",
    "minutos_de_sono",
    "minutos sono",
    "sleep_duration",
    "duracao_sono",
    "duração do sono",
    "sleep",
    "sono",
  ],
  deep: ["deep", "deep_sleep", "deep_sleep_minutes", "sono_profundo", "sono profundo", "profundo"],
  rem: ["rem", "rem_sleep", "rem_sleep_minutes", "sono_rem", "sono rem"],
  light: ["light", "light_sleep", "light_sleep_minutes", "sono_leve", "sono leve", "leve"],
  awake: ["awake", "awake_minutes", "acordado", "tempo_acordado"],
  efficiency: ["efficiency", "sleep_efficiency", "eficiencia", "eficiência"],
  hrv: ["hrv", "hrv_ms", "vfc", "rmssd", "heart_rate_variability"],
  restingHr: ["resting_hr", "restingheartrate", "resting_heart_rate", "rhr", "fc_repouso", "fc de repouso", "pulso_repouso"],
  calories: ["calories", "calorias", "kcal", "energy", "energia", "active_calories"],
  stress: ["stress", "estresse", "stress_level"],
  spo2: ["spo2", "sp_o2", "spo2_pct", "oxigenio", "oxigênio", "blood_oxygen"],
} as const;

type Field = keyof typeof ALIASES;

/** Normaliza cabeçalhos: sem acento, sem unidade entre parênteses, sem pontuação. */
function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)/g, " ") // "sono (min)" -> "sono"
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function squash(value: string): string {
  return value.replace(/_/g, "");
}

function buildMap(headers: string[]): Partial<Record<Field, string>> {
  const normalized = headers.map((raw) => ({
    raw,
    key: normalizeHeader(raw),
    compact: squash(normalizeHeader(raw)),
  }));

  const map: Partial<Record<Field, string>> = {};

  for (const field of Object.keys(ALIASES) as Field[]) {
    const aliasList = (ALIASES[field] as readonly string[]).map((alias) => ({
      key: normalizeHeader(alias),
      compact: squash(normalizeHeader(alias)),
    }));

    // 1ª passada: igualdade exata (evita "sono" casar com "sono_profundo").
    const exact = normalized.find((header) =>
      aliasList.some((alias) => header.key === alias.key || header.compact === alias.compact),
    );
    if (exact) {
      map[field] = exact.raw;
      continue;
    }

    // 2ª passada: o cabeçalho começa com o alias ("passos_dia", "hrv_ms").
    const prefixed = normalized.find((header) =>
      aliasList.some((alias) => alias.compact.length >= 3 && header.compact.startsWith(alias.compact)),
    );
    if (prefixed) map[field] = prefixed.raw;
  }

  return map;
}

function toNumber(value: string | undefined): number | null {
  if (!value) return null;
  const cleaned = value.replace(/[^\d.,-]/g, "").trim();
  if (cleaned === "") return null;
  const normalized =
    cleaned.includes(",") && cleaned.includes(".")
      ? cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "")
      : cleaned.replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDateKey(value: string | undefined, fallback: string): string | null {
  if (!value) return null;
  const raw = value.trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const brShort = raw.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  if (brShort) return `20${brShort[3]}-${brShort[2]}-${brShort[1]}`;

  // Timestamp em milissegundos (Google Fit / Xiaomi)
  if (/^\d{10,13}$/.test(raw)) {
    const ms = raw.length === 13 ? Number(raw) : Number(raw) * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }

  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);

  return fallback;
}

export type CsvImportResult = {
  days: DayRecord[];
  rowsRead: number;
  rowsUsed: number;
  columnsFound: string[];
  warnings: string[];
};

/**
 * Converte linhas de CSV em registros diários.
 * Linhas do mesmo dia são somadas quando o valor é aditivo (passos, minutos)
 * e mantidas quando é instantâneo (HRV, FC de repouso).
 */
export function csvToDays(text: string, options?: { timezone?: string }): CsvImportResult {
  const timezone = options?.timezone ?? "America/Fortaleza";
  const today = todayInTz(timezone);
  const table = parseCsv(text);
  const warnings: string[] = [];

  if (table.rows.length === 0) {
    return { days: [], rowsRead: 0, rowsUsed: 0, columnsFound: [], warnings: ["Arquivo vazio ou sem linhas de dados."] };
  }

  const map = buildMap(table.headers);
  const columnsFound = Object.entries(map).map(([field, header]) => `${field} ← "${header}"`);

  if (Object.keys(map).length === 0) {
    return {
      days: [],
      rowsRead: table.rows.length,
      rowsUsed: 0,
      columnsFound,
      warnings: [
        "Não reconheci nenhuma coluna. Cabeçalhos esperados incluem date/data, steps/passos, sleep_minutes, hrv, resting_hr.",
      ],
    };
  }

  const byDate = new Map<string, DayRecord>();

  for (const row of table.rows) {
    const date = toDateKey(map.date ? row[map.date] : undefined, today);
    if (!date) continue;

    const existing: DayRecord =
      byDate.get(date) ??
      ({
        date,
        sleep: null,
        recovery: null,
        strain: null,
        steps: 0,
        calories: 0,
        stress: null,
        source: "csv",
        updatedAt: new Date().toISOString(),
      } satisfies DayRecord);

    const steps = toNumber(map.steps ? row[map.steps] : undefined);
    if (steps !== null) existing.steps += Math.round(steps);

    const calories = toNumber(map.calories ? row[map.calories] : undefined);
    if (calories !== null) existing.calories = Math.max(existing.calories, Math.round(calories));

    const stress = toNumber(map.stress ? row[map.stress] : undefined);
    if (stress !== null) existing.stress = Math.round(stress);

    const sleepMinutes = toNumber(map.sleep ? row[map.sleep] : undefined);
    const deep = toNumber(map.deep ? row[map.deep] : undefined);
    const rem = toNumber(map.rem ? row[map.rem] : undefined);
    const light = toNumber(map.light ? row[map.light] : undefined);
    const awake = toNumber(map.awake ? row[map.awake] : undefined);

    // Algumas exportações trazem só início/fim do sono.
    let derivedMinutes = sleepMinutes;
    if (derivedMinutes === null && map.end && map.date) {
      const start = Date.parse(row[map.date] ?? "");
      const end = Date.parse(row[map.end] ?? "");
      if (!Number.isNaN(start) && !Number.isNaN(end) && end > start) {
        derivedMinutes = Math.round((end - start) / 60_000);
      }
    }

    if (derivedMinutes !== null || deep !== null || rem !== null) {
      const stages = {
        deep: Math.round(deep ?? 0),
        rem: Math.round(rem ?? 0),
        light: Math.round(light ?? 0),
        awake: Math.round(awake ?? 0),
      };
      const total = Math.round(derivedMinutes ?? stages.deep + stages.rem + stages.light);
      if (total > 0 && total < 24 * 60) {
        const efficiency =
          toNumber(map.efficiency ? row[map.efficiency] : undefined) ??
          (stages.awake > 0 ? Math.round((total / (total + stages.awake)) * 100) : 92);

        const sleep: SleepRecord = normalizeSleep({
          totalMinutes: total,
          efficiency,
          stages,
          score: sleepScore(total, efficiency, stages),
        });
        // Mantém o maior bloco de sono do dia (soneca não substitui a noite).
        if (!existing.sleep || sleep.totalMinutes > existing.sleep.totalMinutes) {
          existing.sleep = sleep;
        }
      }
    }

    const hrv = toNumber(map.hrv ? row[map.hrv] : undefined);
    const restingHr = toNumber(map.restingHr ? row[map.restingHr] : undefined);
    const spo2 = toNumber(map.spo2 ? row[map.spo2] : undefined);

    if (hrv !== null || restingHr !== null || spo2 !== null) {
      const previous = existing.recovery;
      existing.recovery = {
        score: previous?.score ?? 0,
        hrv: hrv ?? previous?.hrv ?? 0,
        restingHr: restingHr ?? previous?.restingHr ?? 0,
        respiratoryRate: previous?.respiratoryRate ?? null,
        spo2: spo2 ?? previous?.spo2 ?? null,
        skinTempDelta: previous?.skinTempDelta ?? null,
      };
    }

    byDate.set(date, existing);
  }

  const days = [...byDate.values()].filter(
    (d) => d.steps > 0 || d.sleep !== null || d.recovery !== null || d.calories > 0,
  );

  if (days.length === 0) {
    warnings.push("Nenhuma linha produziu dados utilizáveis. Verifique o formato da data.");
  }

  return {
    days,
    rowsRead: table.rows.length,
    rowsUsed: days.length,
    columnsFound,
    warnings,
  };
}
