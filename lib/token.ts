import { createHash, randomBytes } from "node:crypto";
import type { Database, IngestToken } from "./types";

/**
 * Tokens de ingestão.
 *
 * O app não tem login: a proteção é um token de longa duração que você cola
 * no Atalho do iOS (ou em qualquer script). Guardamos apenas o SHA-256 —
 * se o banco vazar, ninguém consegue reconstruir o token.
 */

export function hashToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}

export function generateToken(label: string): { token: string; record: IngestToken } {
  const token = `pls_${randomBytes(24).toString("hex")}`;
  const record: IngestToken = {
    id: randomBytes(6).toString("hex"),
    label,
    hash: hashToken(token),
    prefix: `${token.slice(0, 8)}…${token.slice(-4)}`,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
  };
  return { token, record };
}

/** Compara em tempo constante o suficiente para não vazar por timing. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function findToken(db: Database, presented: string | null): IngestToken | null {
  if (!presented) return null;
  const candidate = hashToken(presented);
  for (const token of db.tokens) {
    if (safeEqual(token.hash, candidate)) return token;
  }
  return null;
}

export function extractToken(request: Request, body?: unknown): string | null {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();

  const custom = request.headers.get("x-pulso-token");
  if (custom) return custom.trim();

  const url = new URL(request.url);
  const query = url.searchParams.get("token");
  if (query) return query.trim();

  if (body && typeof body === "object") {
    const token = (body as Record<string, unknown>).token;
    if (typeof token === "string") return token;
  }

  return null;
}
