"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  {
    href: "/",
    label: "Hoje",
    icon: (
      <path
        d="M4 11.5 12 4l8 7.5M6 10.5V20h12v-9.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  {
    href: "/sono",
    label: "Sono",
    icon: (
      <path
        d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  {
    href: "/treinos",
    label: "Treinos",
    icon: (
      <path
        d="M7 8v8M4.5 10v4M17 8v8M19.5 10v4M7 12h10"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    ),
  },
  {
    href: "/plano",
    label: "Plano",
    icon: (
      <path
        d="M5 7h14M5 12h14M5 17h9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    ),
  },
  {
    href: "/conexoes",
    label: "Conexões",
    icon: (
      <path
        d="M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0Zm-4.5 0h2m13 0h2M12 4.5v2m0 11v2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    ),
  },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-line)] bg-[#080a0e]/90 backdrop-blur-xl"
      style={{ paddingBottom: "var(--safe-bottom)" }}
    >
      <div className="mx-auto flex w-full max-w-[520px] items-stretch justify-between px-2 py-1.5">
        {TABS.map((tab) => {
          const active = tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className="press flex flex-1 flex-col items-center gap-1 rounded-xl py-1.5"
              style={{ color: active ? "#F3F5F8" : "var(--color-dim)" }}
            >
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full transition-colors"
                style={{
                  background: active ? "rgba(56,189,248,0.14)" : "transparent",
                  color: active ? "#38BDF8" : "inherit",
                }}
              >
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
                  {tab.icon}
                </svg>
              </span>
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em]">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
