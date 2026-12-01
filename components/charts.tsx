import { ZONES } from "@/lib/metrics";
import type { HrZones, SleepStages } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Linha de tendência                                                 */
/* ------------------------------------------------------------------ */

export function Sparkline({
  values,
  color = "#38BDF8",
  width = 260,
  height = 48,
  fill = true,
  showDots = false,
}: {
  values: (number | null)[];
  color?: string;
  width?: number;
  height?: number;
  fill?: boolean;
  showDots?: boolean;
}) {
  const points = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (points.length < 2) {
    return <div className="h-[48px] w-full rounded-lg bg-white/[0.02]" aria-hidden />;
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const stepX = width / Math.max(1, values.length - 1);
  const pad = 3;

  const coords = values.map((v, i) => {
    const x = i * stepX;
    const y = v === null ? null : height - pad - ((v - min) / span) * (height - pad * 2);
    return { x, y };
  });

  // Quebra a linha em segmentos contínuos (ignora buracos de dados).
  const segments: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] = [];
  for (const c of coords) {
    if (c.y === null) {
      if (current.length > 1) segments.push(current);
      current = [];
    } else {
      current.push({ x: c.x, y: c.y });
    }
  }
  if (current.length > 1) segments.push(current);

  const gradientId = `spark-${color.replace(/[^a-z0-9]/gi, "")}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill &&
        segments.map((seg, i) => (
          <path
            key={`f${i}`}
            d={`M${seg[0].x},${height} ${seg.map((p) => `L${p.x},${p.y}`).join(" ")} L${seg[seg.length - 1].x},${height} Z`}
            fill={`url(#${gradientId})`}
          />
        ))}
      {segments.map((seg, i) => (
        <polyline
          key={`l${i}`}
          points={seg.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {showDots &&
        coords.map((c, i) =>
          c.y === null ? null : <circle key={i} cx={c.x} cy={c.y} r="2.4" fill={color} />,
        )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Barras por dia                                                     */
/* ------------------------------------------------------------------ */

export function DayBars({
  data,
  color = "#38BDF8",
  max,
  height = 72,
  suffix,
}: {
  data: { label: string; value: number | null; highlight?: boolean }[];
  color?: string;
  max?: number;
  height?: number;
  suffix?: string;
}) {
  const values = data.map((d) => d.value ?? 0);
  const top = max ?? Math.max(1, ...values);

  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {data.map((item) => {
        const ratio = item.value === null ? 0 : Math.min(1, item.value / top);
        return (
          <div key={item.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="tabular text-[9px] leading-none text-[var(--color-dim)]">
              {item.value === null ? "" : `${Math.round(item.value)}${suffix ?? ""}`}
            </span>
            <div
              className="w-full rounded-[4px] transition-all"
              style={{
                height: `${Math.max(3, ratio * (height - 26))}px`,
                background: item.value === null ? "rgba(255,255,255,0.06)" : color,
                opacity: item.highlight === false ? 0.45 : 1,
              }}
            />
            <span className="text-[9px] font-medium uppercase tracking-wide text-[var(--color-dim)]">{item.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Etapas do sono                                                     */
/* ------------------------------------------------------------------ */

export const SLEEP_STAGE_META = {
  deep: { label: "Profundo", color: "#4A9EFF" },
  rem: { label: "REM", color: "#A78BFA" },
  light: { label: "Leve", color: "#2E5C8A" },
  awake: { label: "Acordado", color: "#3B4250" },
} as const;

export function SleepStagesBar({ stages, total }: { stages: SleepStages; total: number }) {
  const safeTotal = Math.max(1, total);
  const parts = [
    { key: "deep" as const, minutes: stages.deep },
    { key: "rem" as const, minutes: stages.rem },
    { key: "light" as const, minutes: stages.light },
  ];

  return (
    <div className="space-y-2.5">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
        {parts.map((part) =>
          part.minutes > 0 ? (
            <div
              key={part.key}
              style={{
                width: `${(part.minutes / safeTotal) * 100}%`,
                background: SLEEP_STAGE_META[part.key].color,
              }}
            />
          ) : null,
        )}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {parts.map((part) => (
          <div key={part.key}>
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: SLEEP_STAGE_META[part.key].color }} />
              <span className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                {SLEEP_STAGE_META[part.key].label}
              </span>
            </div>
            <p className="numeral mt-0.5 text-[14px]">
              {Math.floor(part.minutes / 60)}h{String(part.minutes % 60).padStart(2, "0")}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Zonas de frequência cardíaca                                       */
/* ------------------------------------------------------------------ */

export function ZoneBars({ zones, maxHr }: { zones: HrZones; maxHr: number }) {
  const max = Math.max(1, ...ZONES.map((z) => zones[z.key]));

  return (
    <div className="space-y-2">
      {ZONES.map((zone) => {
        const minutes = zones[zone.key];
        const from = Math.round(zone.from * maxHr);
        const to = Math.round(zone.to * maxHr);
        return (
          <div key={zone.key} className="flex items-center gap-2.5">
            <div className="w-[86px] shrink-0">
              <p className="text-[11px] font-semibold" style={{ color: zone.color }}>
                Z{zone.index}
              </p>
              <p className="tabular text-[9.5px] text-[var(--color-dim)]">
                {from}–{to} bpm
              </p>
            </div>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(minutes > 0 ? 3 : 0, (minutes / max) * 100)}%`,
                  background: zone.color,
                  opacity: minutes > 0 ? 1 : 0,
                }}
              />
            </div>
            <span className="tabular w-[46px] shrink-0 text-right text-[11px] text-[var(--color-muted)]">
              {minutes > 0 ? `${minutes}min` : "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
}
