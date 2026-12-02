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

/**
 * Lemos o ambiente a cada chamada, e não no carregamento do módulo.
 * Assim o comportamento não depende da ordem de importação — o que já
 * causou divergência entre a tela de Conexões e o resto do app.
 */
function redisConfig(): { url: string | null; token: string | null } {
  return {
    url: process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? null,
    token: process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? null,
  };
}

function dataFile(): string {
  return process.env.PULSO_DATA_FILE ?? path.join(process.cwd(), ".data", "pulso.json");
}

function redisKey(): string {
  return process.env.PULSO_REDIS_KEY ?? "pulso:db:v1";
}

export type StorageMode = "redis" | "file" | "memory";

export function storageMode(): StorageMode {
  const { url, token } = redisConfig();
  if (url && token) return "redis";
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
  const { url, token } = redisConfig();
  let res: Response;
  try {
    res = await fetch(`${url}/${command}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "text/plain" }),
      },
      body,
      cache: "no-store",
    });
  } catch (error) {
    // "fetch failed" é o que o undici devolve para DNS, TLS ou host inválido.
    // Traduzimos para algo acionável.
    const cause = (error as { cause?: { code?: string } }).cause?.code;
    const motivo =
      cause === "ENOTFOUND"
        ? "a URL do Redis não existe (host não encontrado)"
        : cause === "ECONNREFUSED"
          ? "o Redis recusou a conexão"
          : cause === "CERT_HAS_EXPIRED" || cause === "UNABLE_TO_VERIFY_LEAF_SIGNATURE"
            ? "problema no certificado TLS da URL"
            : "não foi possível alcançar o host";
    throw new Error(`Falha de rede: ${motivo}. Confira KV_REST_API_URL.`);
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `O banco recusou a autenticação (HTTP ${res.status}). O token está errado ou foi rotacionado.`,
    );
  }
  if (res.status === 404) {
    throw new Error(
      "A URL respondeu 404. Verifique se KV_REST_API_URL é a URL REST (https://xxx.upstash.io), sem barra no final.",
    );
  }
  if (!res.ok) {
    throw new Error(`O Redis respondeu HTTP ${res.status}.`);
  }

  const json = (await res.json()) as { result?: unknown; error?: string };
  if (json.error) throw new Error(`O Redis recusou o comando: ${json.error}`);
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
    const raw = await fs.readFile(/*turbopackIgnore: true*/ dataFile(), "utf8");
    return normalizeDb(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function writeFileDb(db: Database): Promise<void> {
  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(dataFile()), { recursive: true });
  const tmp = `${dataFile()}.${process.pid}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ tmp, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(/*turbopackIgnore: true*/ tmp, dataFile());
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
    const raw = await redisCommand(`get/${redisKey()}`);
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
    await redisCommand(`set/${redisKey()}`, JSON.stringify(db));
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

/* ------------------------------ Diagnóstico ---------------------------- */

/**
 * Variáveis que indicam conexão com Redis, por família.
 *
 * A Vercel já usou nomes diferentes ao longo do tempo, e a integração
 * "Upstash for Redis" pode injetar `REDIS_URL` (TCP) em vez das variáveis
 * REST. O Pulso fala REST, então é importante distinguir os casos — senão
 * você configura tudo certo e o app continua sem persistir.
 */
const REDIS_ENV_CANDIDATES = [
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "KV_URL",
  "REDIS_URL",
  "UPSTASH_REDIS_URL",
] as const;

export type StorageDiagnosis = {
  mode: StorageMode;
  ok: boolean;
  /** Variáveis encontradas no ambiente (nomes apenas, nunca valores). */
  envPresent: string[];
  envMissing: string[];
  /** Presentes mas não usadas pelo Pulso (ex.: conexão TCP). */
  envUnsupported: string[];
  checks: { name: string; ok: boolean; detail: string }[];
  recommendation: string | null;
};

/**
 * Testa a persistência de verdade: escreve, lê de volta e apaga uma chave
 * temporária. Um selo "nuvem" só prova que a variável existe; isto prova
 * que o banco responde.
 */
export async function diagnoseStorage(): Promise<StorageDiagnosis> {
  const mode = storageMode();
  const envPresent = REDIS_ENV_CANDIDATES.filter((name) => Boolean(process.env[name]));
  const envUnsupported = ["KV_URL", "REDIS_URL", "UPSTASH_REDIS_URL"].filter((name) =>
    Boolean(process.env[name]),
  );
  const envMissing = REDIS_ENV_CANDIDATES.filter(
    (name) => !process.env[name] && !envUnsupported.includes(name),
  );

  const checks: StorageDiagnosis["checks"] = [];

  if (mode === "redis") {
    const probeKey = `pulso:diagnostico:${Date.now()}`;
    const probeValue = `ok-${Math.random().toString(36).slice(2, 10)}`;

    // 1. A URL responde?
    try {
      const pong = await redisCommand("ping");
      checks.push({
        name: "Conexão",
        ok: true,
        detail: `O banco respondeu (${String(pong)}).`,
      });
    } catch (error) {
      checks.push({
        name: "Conexão",
        ok: false,
        detail: error instanceof Error ? error.message : "Falha ao conectar.",
      });
    }

    // 2. Escrita e leitura
    if (checks[0]?.ok) {
      try {
        await redisCommand(`set/${probeKey}`, probeValue);
        const read = await redisCommand(`get/${probeKey}`);
        const ok = read === probeValue;
        checks.push({
          name: "Escrita e leitura",
          ok,
          detail: ok
            ? "Gravou e leu o valor de teste corretamente."
            : `Valor lido diferente do gravado (${JSON.stringify(read)}).`,
        });
        await redisCommand(`del/${probeKey}`).catch(() => undefined);
      } catch (error) {
        checks.push({
          name: "Escrita e leitura",
          ok: false,
          detail: error instanceof Error ? error.message : "Falha ao gravar.",
        });
      }
    }

    // 3. O banco do Pulso já tem dados?
    try {
      const raw = await redisCommand(`get/${redisKey()}`);
      const size = typeof raw === "string" ? raw.length : 0;
      checks.push({
        name: "Dados do Pulso",
        ok: true,
        detail:
          size > 0
            ? `Chave "${redisKey()}" encontrada (${(size / 1024).toFixed(1)} KB).`
            : `Chave "${redisKey()}" ainda vazia — normal antes do primeiro registro.`,
      });
    } catch (error) {
      checks.push({
        name: "Dados do Pulso",
        ok: false,
        detail: error instanceof Error ? error.message : "Falha ao ler a chave.",
      });
    }
  } else if (mode === "file") {
    try {
      await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(dataFile()), { recursive: true });
      const probe = `${dataFile()}.diag`;
      await fs.writeFile(/*turbopackIgnore: true*/ probe, "ok", "utf8");
      await fs.unlink(/*turbopackIgnore: true*/ probe);
      checks.push({ name: "Disco", ok: true, detail: "O arquivo local pode ser escrito." });
    } catch (error) {
      checks.push({
        name: "Disco",
        ok: false,
        detail: error instanceof Error ? error.message : "Falha ao escrever.",
      });
    }
  } else {
    checks.push({
      name: "Persistência",
      ok: false,
      detail: "Rodando em memória: os dados somem a cada requisição na Vercel.",
    });
  }

  const ok = mode === "redis" && checks.every((c) => c.ok);

  let recommendation: string | null = null;
  if (mode === "memory" && envUnsupported.length > 0) {
    recommendation = `Encontrei ${envUnsupported.join(", ")}, que é conexão TCP — o Pulso usa a API REST. No painel da Upstash, aba REST API, copie a URL e o token e crie KV_REST_API_URL e KV_REST_API_TOKEN no projeto da Vercel.`;
  } else if (mode === "memory") {
    recommendation =
      "Nenhuma variável de Redis encontrada. Conecte o Upstash em Storage → Marketplace no projeto da Vercel e faça um novo deploy.";
  } else if (mode === "redis" && !ok) {
    recommendation =
      "As variáveis existem, mas o banco não respondeu. Confira se copiou o token da aba REST API (não o da aba Connect) e refaça o deploy.";
  } else if (ok && envMissing.includes("KV_REST_API_URL")) {
    recommendation = null;
  }

  return { mode, ok, envPresent, envMissing, envUnsupported, checks, recommendation };
}
