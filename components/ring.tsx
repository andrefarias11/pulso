type RingProps = {
  /** 0 a 100 (ou 0 a max para o esforço). */
  value: number;
  max?: number;
  size?: number;
  stroke?: number;
  color?: string;
  trackColor?: string;
  /** Arco de fundo tracejado, como na referência. */
  dashed?: boolean;
  children?: React.ReactNode;
  className?: string;
};

/**
 * Anel de progresso em SVG.
 * Usa `stroke-dasharray` com pontas arredondadas e gradiente sutil.
 */
export function Ring({
  value,
  max = 100,
  size = 120,
  stroke = 9,
  color = "#34D399",
  trackColor = "rgba(255,255,255,0.08)",
  dashed = false,
  children,
  className,
}: RingProps) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.max(0, Math.min(1, value / max));
  const dash = circumference * ratio;
  const gradientId = `ring-${color.replace(/[^a-z0-9]/gi, "")}-${size}`;

  return (
    <div className={`relative inline-flex items-center justify-center ${className ?? ""}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={color} stopOpacity="1" />
            <stop offset="100%" stopColor={color} stopOpacity="0.65" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={stroke}
          strokeDasharray={dashed ? "2 6" : undefined}
          strokeLinecap="round"
        />
        {ratio > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference - dash}`}
            style={{ transition: "stroke-dasharray 700ms cubic-bezier(0.22,1,0.36,1)" }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** Anel pequeno com rótulo — usado na barra superior (sono/recuperação/esforço). */
export function MiniRing({
  value,
  label,
  color,
  sub,
}: {
  value: number | null;
  label: string;
  color: string;
  sub?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <Ring value={value ?? 0} size={54} stroke={5} color={color} dashed={value === null}>
        <span className="numeral text-[15px] leading-none" style={{ color }}>
          {value === null ? "—" : Math.round(value)}
        </span>
      </Ring>
      <div className="text-center">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-muted)]">{label}</p>
        {sub ? <p className="text-[10px] text-[var(--color-dim)]">{sub}</p> : null}
      </div>
    </div>
  );
}

/** Barra de progresso acessível. */
export function Meter({
  value,
  color = "#38BDF8",
  className,
}: {
  value: number;
  color?: string;
  className?: string;
}) {
  return (
    <div className={`meter ${className ?? ""}`} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}
