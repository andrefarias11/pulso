import Link from "next/link";
import type { ReactNode } from "react";

/* ------------------------------------------------------------------ */
/* Cabeçalho de página                                                */
/* ------------------------------------------------------------------ */

export function PageHeader({
  title,
  subtitle,
  right,
  back,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  back?: string;
}) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pt-[calc(18px+var(--safe-top))] pb-4">
      <div className="min-w-0">
        {back ? (
          <Link
            href={back}
            className="mb-2 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-muted)]"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Voltar
          </Link>
        ) : null}
        <h1 className="truncate text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
        {subtitle ? <p className="mt-0.5 text-[13px] text-[var(--color-muted)]">{subtitle}</p> : null}
      </div>
      {right ? <div className="shrink-0 pt-1">{right}</div> : null}
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Cartões                                                            */
/* ------------------------------------------------------------------ */

export function Card({
  children,
  className,
  as: Tag = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article";
}) {
  return <Tag className={`card p-4 ${className ?? ""}`}>{children}</Tag>;
}

export function SectionTitle({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-2.5 flex items-end justify-between gap-2 px-1">
      <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{children}</h2>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pequenos elementos                                                 */
/* ------------------------------------------------------------------ */

export function Pill({
  children,
  color,
  className,
}: {
  children: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-[3px] text-[10px] font-bold uppercase tracking-[0.1em] ${className ?? ""}`}
      style={{
        color: color ?? "var(--color-muted)",
        background: color ? `${color}1a` : "rgba(255,255,255,0.06)",
        border: `1px solid ${color ? `${color}33` : "var(--color-line)"}`,
      }}
    >
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
  color,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  color?: string;
}) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="numeral mt-1 text-[22px] leading-none" style={color ? { color } : undefined}>
        {value}
        {unit ? <span className="ml-1 text-[12px] font-medium text-[var(--color-muted)]">{unit}</span> : null}
      </p>
      {hint ? <p className="mt-1 text-[11px] text-[var(--color-dim)]">{hint}</p> : null}
    </div>
  );
}

export function Row({
  label,
  value,
  hint,
  color,
  last,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  color?: string;
  last?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 py-2.5 ${last ? "" : "border-b border-[var(--color-line)]"}`}
    >
      <div className="min-w-0">
        <p className="truncate text-[13.5px] text-[var(--color-fg)]">{label}</p>
        {hint ? <p className="mt-0.5 text-[11px] text-[var(--color-dim)]">{hint}</p> : null}
      </div>
      <p className="numeral shrink-0 text-[15px]" style={color ? { color } : undefined}>
        {value}
      </p>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface-2)]">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M3 12h3l2-6 3 12 2.5-8 1.8 4H21"
            stroke="var(--color-muted)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div>
        <p className="text-[15px] font-semibold">{title}</p>
        <p className="mx-auto mt-1 max-w-[300px] text-[12.5px] leading-relaxed text-[var(--color-muted)]">{body}</p>
      </div>
      {action}
    </div>
  );
}

export function Divider() {
  return <div className="h-px w-full bg-[var(--color-line)]" />;
}
