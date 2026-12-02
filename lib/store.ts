/**
 * Persistência do Pulso.
 *
 * O app funciona em três modos, escolhidos automaticamente:
 *
 *  1. `redis`  — Upstash Redis / Vercel KV via REST. É o modo recomendado
 *                quando você faz deploy na Vercel (o disco é somente leitura).
 *  2. `file`   — um JSON em `.data/pulso.json`. Perfeito para rodar local.
 *  3. `memory` — se nem Redis nem disco estiverem disponíveis, os dados
 *                vivem só enquanto o processo existir (útil para preview).
 *
 * As variáveis de ambiente aceitas são as mesmas que a Vercel e a Upstash
 * já injetam quando você conecta um banco ao projeto.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { emptyDatabase } from "./defaults";
import type { Database } from "./types";

const REDIS_URL =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? null;
const REDIS_TOKEN =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? null;

const DATA_FILE =
  process.env.PULSO_DATA_FILE ?? path.join(process.cwd(), ".data", "pulso.json");

const REDIS_KEY = process.env.PULSO_REDIS_KEY ?? "pulso:db:v1";

export type StorageMode = "redis" | "file" | "memory";

export function storageMode(): StorageMode {
  if (REDIS_URL && REDIS_TOKEN) return "redis";
  // Na Vercel sem Redis o disco é somente leitura: cai para memória.
  if (process.env.VERCEL && !process.env.PULSO_DATA_FILE) return "memory";
  return "file";
}

export function storageDescription(): string {
  switch (storageMode()) {
    case "redis":
      return "Upstash Redis (persistente)";
    case "file":
      return "Arquivo local .data/pulso.json";
    default:
      return "Memória temporária — configure o Upstash para salvar de verdade";
  }
}

/* ------------------------------- Redis -------------------------------- */

async function redisCommand(command: string, body?: string): Promise<unknown> {
  const res = await fetch(`${REDIS_URL}/${command}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      ...(body === undefined ? {} : { "Content-Type": "text/plain" }),
    },
    body,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Redis respondeu ${res.status}: ${await res.text()}`);
  }
  const json = (await res.json()) as { result?: unknown };
  return json.result ?? null;
}

/* -------------------------------- Arquivo ------------------------------ */

let fileQueue: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const next = fileQueue.then(task, task);
  fileQueue = next.catch(() => undefined);
  return next;
}

async function readFileDb(): Promise<Database | null> {
  try {
    // O caminho vem de uma variável de ambiente, então o bundler não consegue
    // provar que é estático — o ignore evita rastrear o projeto inteiro.
    const raw = await fs.readFile(/*turbopackIgnore: true*/ DATA_FILE, "utf8");
    return normalizeDb(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function writeFileDb(db: Database): Promise<void> {
  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ tmp, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(/*turbopackIgnore: true*/ tmp, DATA_FILE);
}

/* -------------------------------- Memória ------------------------------ */

const globalStore = globalThis as unknown as { __pulsoDb?: Database | null };

/* --------------------------------- API --------------------------------- */

/**
 * Garante que um JSON antigo/incompleto não quebre o app.
 * Exportada para os testes: é aqui que bancos de versões anteriores são
 * remendados quando ganham campos novos.
 */
export function normalizeDb(input: unknown): Database {
  const base = emptyDatabase();
  if (!input || typeof input !== "object") return base;
  const db = input as Partial<Database>;
  return {
    ...base,
    ...db,
    days: db.days ?? {},
    activities: Array.isArray(db.activities) ? db.activities : [],
    journal: db.journal ?? {},
    plan: { ...base.plan, ...(db.plan ?? {}) },
    settings: { ...base.settings, ...(db.settings ?? {}) },
    tokens: Array.isArray(db.tokens) ? db.tokens : [],
    sync: {
      ...base.sync,
      ...(db.sync ?? {}),
      healthCount: db.sync?.healthCount ?? 0,
      ingestCount: db.sync?.ingestCount ?? 0,
    },
    seeded: Boolean(db.seeded),
  };
}

export async function readDb(): Promise<Database> {
  const mode = storageMode();

  if (mode === "redis") {
    const raw = await redisCommand(`get/${REDIS_KEY}`);
    if (typeof raw !== "string" || raw.length === 0) return emptyDatabase();
    try {
      return normalizeDb(JSON.parse(raw));
    } catch {
      return emptyDatabase();
    }
  }

  if (mode === "memory") {
    return globalStore.__pulsoDb ?? emptyDatabase();
  }

  const fromFile = await readFileDb();
  return fromFile ?? emptyDatabase();
}

export async function writeDb(db: Database): Promise<void> {
  const mode = storageMode();

  if (mode === "redis") {
    await redisCommand(`set/${REDIS_KEY}`, JSON.stringify(db));
    return;
  }

  if (mode === "memory") {
    globalStore.__pulsoDb = db;
    return;
  }

  await serialize(() => writeFileDb(db));
}

/**
 * Lê, transforma e grava. A fila evita que duas requisições simultâneas
 * sobrescrevam uma à outra quando o modo é arquivo.
 */
export async function mutateDb(
  fn: (db: Database) => Database | Promise<Database>,
): Promise<Database> {
  if (storageMode() === "file") {
    return serialize(async () => {
      const current = (await readFileDb()) ?? emptyDatabase();
      const next = normalizeDb(await fn(current));
      await writeFileDb(next);
      return next;
    });
  }

  const current = await readDb();
  const next = normalizeDb(await fn(current));
  await writeDb(next);
  return next;
}

/** Apaga tudo (usado pelo botão "recomeçar do zero"). */
export async function resetDb(): Promise<Database> {
  const fresh = emptyDatabase();
  await writeDb(fresh);
  return fresh;
}
