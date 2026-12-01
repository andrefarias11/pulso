import type { ActivityType } from "@/lib/types";

const PATHS: Record<ActivityType, React.ReactNode> = {
  corrida: (
    <path
      d="M13.5 4.5a1.5 1.5 0 1 0 0-.01M11 8l-2.5 3 2 2.5L9 20M11 8l3.5 1.5L17 12M13.5 10.5 15 20"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  caminhada: (
    <path
      d="M13 5a1.4 1.4 0 1 0 0-.01M11.5 9l-1.5 4 2 2-.5 5M11.5 9l2.5 2 2.5 1M14 15l2 5"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  ciclismo: (
    <>
      <circle cx="6" cy="17" r="3.2" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <circle cx="18" cy="17" r="3.2" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <path d="M6 17l4-6h5l3 6M9.5 11h5M14 8h2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  forca: (
    <path
      d="M7 8v8M4.5 10v4M17 8v8M19.5 10v4M7 12h10"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  ),
  natacao: (
    <path
      d="M3 15c1.6 0 1.6 1.6 3.2 1.6S7.8 15 9.4 15s1.6 1.6 3.2 1.6S14.2 15 15.8 15s1.6 1.6 3.2 1.6M6 9.5l3-2 3.5 2.5M13 12l3-3"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  hiit: (
    <path
      d="M13 3 6.5 13H11l-1 8 7.5-10.5H13l1-7.5Z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  yoga: (
    <path
      d="M12 4.5a1.4 1.4 0 1 0 0-.01M12 8v5M12 13l-4 6M12 13l4 6M6 10l6 1.5L18 10"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  outro: (
    <path
      d="M3 12h3l2-6 3 12 2.5-8 1.8 4H21"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
};

export function ActivityIcon({ type, size = 18 }: { type: ActivityType; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      {PATHS[type] ?? PATHS.outro}
    </svg>
  );
}
