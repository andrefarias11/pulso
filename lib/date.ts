/**
 * Utilidades de data.
 *
 * Tudo no Pulso é indexado por dia local (`YYYY-MM-DD`) no fuso do usuário,
 * porque "o sono de hoje" é o sono que terminou hoje de manhã, não o que
 * terminou em UTC.
 */

export function todayInTz(timeZone: string, now = new Date()): string {
  // en-CA produz YYYY-MM-DD diretamente.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function toDateParts(dateStr: string): { y: number; m: number; d: number } {
  const [y, m, d] = dateStr.split("-").map(Number);
  return { y, m, d };
}

/** Soma dias a uma data `YYYY-MM-DD` sem sofrer com fuso horário. */
export function addDays(dateStr: string, days: number): string {
  const { y, m, d } = toDateParts(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** Lista de datas, da mais antiga para a mais recente, terminando em `end`. */
export function lastNDates(n: number, end: string): string[] {
  return Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));
}

export function diffDays(a: string, b: string): number {
  const pa = toDateParts(a);
  const pb = toDateParts(b);
  const ta = Date.UTC(pa.y, pa.m - 1, pa.d);
  const tb = Date.UTC(pb.y, pb.m - 1, pb.d);
  return Math.round((tb - ta) / 86_400_000);
}

const WEEKDAYS = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const WEEKDAYS_LONG = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

function weekdayIndex(dateStr: string): number {
  const { y, m, d } = toDateParts(dateStr);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function weekdayShort(dateStr: string): string {
  return WEEKDAYS[weekdayIndex(dateStr)];
}

export function weekdayLong(dateStr: string): string {
  return WEEKDAYS_LONG[weekdayIndex(dateStr)];
}

export function formatShortDate(dateStr: string): string {
  const { d, m } = toDateParts(dateStr);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** "Hoje", "Ontem" ou "seg, 01/12". */
export function relativeLabel(dateStr: string, today: string): string {
  const delta = diffDays(dateStr, today);
  if (delta === 0) return "Hoje";
  if (delta === 1) return "Ontem";
  if (delta === -1) return "Amanhã";
  return `${weekdayShort(dateStr).toLowerCase()}, ${formatShortDate(dateStr)}`;
}

export function formatClock(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "--:--";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}min`;
  return `${h}h ${String(m).padStart(2, "0")}`;
}

/** Minutos -> "7h 05" (formato compacto usado nos cartões). */
export function durationShort(minutes: number): { h: string; m: string } {
  const total = Math.max(0, Math.round(minutes));
  return {
    h: String(Math.floor(total / 60)),
    m: String(total % 60).padStart(2, "0"),
  };
}

export function minutesSinceMidnight(iso: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
  const [h, m] = parts.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Horário de deitar recomendado: acordar em `wakeIso` menos `sleepHours`,
 * com 15 minutos de margem para pegar no sono.
 */
export function recommendedBedtime(
  wakeIso: string | null | undefined,
  sleepHours: number,
  timeZone: string,
  fallbackWake = "07:00",
): string {
  const wake = wakeIso ? new Date(wakeIso) : null;
  let base: Date;

  if (wake && !Number.isNaN(wake.getTime())) {
    base = wake;
  } else {
    const [h, m] = fallbackWake.split(":").map(Number);
    base = new Date();
    base.setHours(h, m, 0, 0);
  }

  const bed = new Date(base.getTime() - (sleepHours * 60 + 15) * 60_000);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(bed);
}

/** "agora", "há 12 min", "há 3 h", "há 2 dias". */
export function relativeFromNow(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "nunca";
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "nunca";

  const diff = now - at;
  if (diff < 0) return "agora";
  if (diff < 60_000) return "agora";

  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;

  const days = Math.floor(hours / 24);
  if (days === 1) return "há 1 dia";
  if (days < 30) return `há ${days} dias`;

  const months = Math.floor(days / 30);
  return months <= 1 ? "há 1 mês" : `há ${months} meses`;
}
