"use client";

import { useState } from "react";

/** Botão de copiar com feedback e fallback para navegadores sem Clipboard API. */
export function CopyButton({
  value,
  label = "Copiar",
  className,
  variant,
}: {
  value: string;
  label?: string;
  className?: string;
  variant?: "primary" | "ghost";
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement("textarea");
        area.value = value;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`btn shrink-0 ${variant === "primary" ? "btn-primary" : "btn-ghost"} ${className ?? ""}`}
      aria-live="polite"
    >
      {copied ? "Copiado" : label}
    </button>
  );
}
