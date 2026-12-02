/**
 * Saúde da sincronização — regra única usada pela tela inicial e por Conexões.
 *
 * Ficar em dois lugares diferentes já causou divergência: a home olhava o
 * envio mais recente e escondia uma automação parada quando a outra estava
 * funcionando. A regra correta é o PIOR estado entre os envios, porque a
 * pergunta é "estou perdendo dado?", não "alguma coisa chegou?".
 */

import type { SyncRecord, SyncStatus } from "./types";

export type SyncTone = "ok" | "warn" | "alert" | "idle";

/** A automação é horária; passou de ~8h, algo está errado. */
export const SYNC_FRESH_HOURS = 8;
export const SYNC_STALE_HOURS = 36;

export function toneForRecord(record: SyncRecord | null, now = Date.now()): SyncTone {
  if (!record) return "idle";
  const at = Date.parse(record.at);
  if (Number.isNaN(at)) return "idle";

  const hours = (now - at) / 3_600_000;
  if (hours < SYNC_FRESH_HOURS) return "ok";
  if (hours < SYNC_STALE_HOURS) return "warn";
  return "alert";
}

/**
 * `idle` (nunca enviado) é o MENOS severo: uma fonte não configurada não deve
 * piorar o estado de quem já está enviando. Se ele pesasse mais que `ok`, o
 * simples fato de não usar o Atalho derrubaria o diagnóstico para sempre.
 */
const SEVERITY: Record<SyncTone, number> = { idle: 0, ok: 1, warn: 2, alert: 3 };

export function worstTone(tones: SyncTone[]): SyncTone {
  if (tones.length === 0) return "idle";
  return tones.reduce<SyncTone>(
    (worst, tone) => (SEVERITY[tone] > SEVERITY[worst] ? tone : worst),
    "idle",
  );
}

export type SyncHealth = {
  tone: SyncTone;
  headline: string;
  detail: string;
  color: string;
  /** Envio mais recente entre todas as fontes. */
  latestAt: string | null;
  /** Automação que está pior, quando há alguma atrasada. */
  worstLabel: string | null;
  /** Frase já com concordância: "Métricas paradas". */
  worstPhrase: string | null;
};

const COLORS: Record<SyncTone, string> = {
  ok: "#34D399",
  warn: "#FBBF24",
  alert: "#F87171",
  idle: "#8B929C",
};

const LABELS: Record<SyncTone, string> = {
  ok: "em dia",
  warn: "atrasado",
  alert: "parado",
  idle: "nunca",
};

export function syncLabel(tone: SyncTone): string {
  return LABELS[tone];
}

export function syncColor(tone: SyncTone): string {
  return COLORS[tone];
}

export function syncHealthOf(sync: SyncStatus, now = Date.now()): SyncHealth {
  // `feminine` existe só para a concordância: "Métricas paradas" vs
  // "Treinos parados". Sem isso o texto fica errado em português.
  const sources: { name: string; feminine: boolean; record: SyncRecord | null }[] = [
    { name: "Métricas", feminine: true, record: sync.healthMetrics },
    { name: "Treinos", feminine: false, record: sync.healthWorkouts },
    { name: "Envios manuais", feminine: false, record: sync.ingest },
  ];

  const evaluated = sources.map((source) => ({
    ...source,
    tone: toneForRecord(source.record, now),
  }));

  // "Nunca enviado" não é falha quando nada foi configurado ainda; só entra
  // no cálculo se alguma outra fonte já funcionou.
  const anyActive = evaluated.some((s) => s.record !== null);
  const relevant = anyActive ? evaluated.filter((s) => s.record !== null) : evaluated;

  const tone = worstTone(relevant.map((s) => s.tone));

  const latestAt =
    evaluated
      .map((s) => s.record?.at)
      .filter((v): v is string => Boolean(v))
      .sort()
      .pop() ?? null;

  const worst = relevant.find((s) => s.tone === tone && s.tone !== "ok") ?? null;
  const worstName = worst ? worst.name : null;
  // Plural: "Métricas paradas" / "Treinos parados". Singular só se um dia
  // alguma fonte for singular.
  const worstPhrase = worst
    ? `${worst.name} ${
        worst.tone === "alert"
          ? worst.feminine
            ? "paradas"
            : "parados"
          : worst.feminine
            ? "atrasadas"
            : "atrasados"
      }`
    : null;

  const headline =
    tone === "ok"
      ? "Sincronizando"
      : tone === "warn"
        ? "Sem envios recentes"
        : tone === "alert"
          ? "Sincronização parada"
          : "Aguardando o primeiro envio";

  const detail =
    tone === "ok"
      ? "O Pulso está recebendo os dados sozinho. Nada a fazer."
      : tone === "warn"
        ? `${worstPhrase ?? "Um envio atrasou"}. Abra o Health Auto Export no iPhone e confira se a automação está habilitada.`
        : tone === "alert"
          ? `${worstPhrase ?? "Um envio parou"} há mais de um dia. Verifique o token, a URL e o Background App Refresh.`
          : "Nenhum dado automático chegou ainda. Se já configurou o Health Auto Export, rode um Manual Upload para testar.";

  return {
    tone,
    headline,
    detail,
    color: COLORS[tone],
    latestAt,
    worstLabel: worstName,
    worstPhrase,
  };
}
