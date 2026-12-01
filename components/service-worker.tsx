"use client";

import { useEffect } from "react";

/**
 * Registra o service worker que dá suporte offline ao app instalado.
 * Só roda em produção — em desenvolvimento o SW atrapalharia o HMR.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        /* offline é opcional: falhar aqui não quebra o app */
      });
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });

    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
