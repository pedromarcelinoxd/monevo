import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { closeDb, databaseFile, db } from "./db";
import { AppError } from "./http";

/**
 * Na Vercel não há disco permanente: o banco SQLite vive em /tmp e uma cópia
 * fica guardada (privada) no Vercel Blob.
 *
 * - Antes de cada requisição, baixa o banco se o do Blob mudou (no máximo a
 *   cada CHECK_INTERVAL_MS por instância).
 * - Depois de uma requisição que alterou dados, envia o banco de volta. O envio
 *   só vale se ninguém mudou o Blob nesse meio tempo (ETag); se mudou, a
 *   alteração é descartada e o app pede para recarregar.
 *
 * Fora da Vercel (sem BLOB_READ_WRITE_TOKEN) nada disso roda.
 */
const BLOB_PATH = "monevo/monevo.sqlite";
const CHECK_INTERVAL_MS = 10_000;

type Remote = { etag: string; data?: Buffer } | null | "unchanged";
type Store = {
  read(ifNoneMatch?: string): Promise<Remote>;
  write(data: Buffer, ifMatch?: string): Promise<string>;
};

const state = globalThis as unknown as {
  monevoCloud?: { etag?: string; checkedAt?: number; queue: Promise<unknown> };
};
function cloud() {
  return (state.monevoCloud ??= { queue: Promise.resolve() });
}

export function cloudEnabled() {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN || process.env.MONEVO_FAKE_BLOB_DIR,
  );
}

class Conflict extends Error {}

const vercelBlob: Store = {
  async read(ifNoneMatch) {
    const result = await get(BLOB_PATH, {
      access: "private",
      useCache: false,
      ifNoneMatch,
    });
    if (!result) return null;
    if (result.statusCode === 304) return "unchanged";
    const data = Buffer.from(await new Response(result.stream).arrayBuffer());
    return { etag: result.blob.etag, data };
  },
  async write(data, ifMatch) {
    try {
      const result = await put(BLOB_PATH, data, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/vnd.sqlite3",
        ...(ifMatch ? { ifMatch } : {}),
      });
      return result.etag;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError) throw new Conflict();
      throw error;
    }
  },
};

/** Imitação local do Blob, para testar sem conta na Vercel. */
function fakeBlob(dir: string): Store {
  const file = path.join(dir, "monevo.sqlite");
  const etagOf = (data: Buffer) =>
    createHash("sha1").update(data).digest("hex");
  return {
    async read(ifNoneMatch) {
      if (!fs.existsSync(file)) return null;
      const data = fs.readFileSync(file);
      const etag = etagOf(data);
      return etag === ifNoneMatch ? "unchanged" : { etag, data };
    },
    async write(data, ifMatch) {
      const current = fs.existsSync(file) ? etagOf(fs.readFileSync(file)) : "";
      if (ifMatch !== undefined ? ifMatch !== current : current !== "")
        throw new Conflict();
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, data);
      return etagOf(data);
    },
  };
}

function store(): Store {
  const fake = process.env.MONEVO_FAKE_BLOB_DIR;
  return fake ? fakeBlob(fake) : vercelBlob;
}

async function pull(force = false) {
  const c = cloud();
  const file = databaseFile();
  const hasLocal = fs.existsSync(file);
  if (
    !force &&
    hasLocal &&
    c.checkedAt &&
    Date.now() - c.checkedAt < CHECK_INTERVAL_MS
  )
    return;
  const remote = await store().read(hasLocal ? c.etag : undefined);
  c.checkedAt = Date.now();
  if (remote === "unchanged") return;
  if (remote === null) {
    // Ainda não existe cópia no Blob: começa com um banco novo.
    if (c.etag) {
      closeDb();
      for (const extra of ["", "-journal", "-wal", "-shm"])
        fs.rmSync(`${file}${extra}`, { force: true });
    }
    c.etag = undefined;
    return;
  }
  closeDb();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const extra of ["-journal", "-wal", "-shm"])
    fs.rmSync(`${file}${extra}`, { force: true });
  fs.writeFileSync(file, remote.data!);
  c.etag = remote.etag;
}

function changeCount() {
  return Number(
    db().prepare("SELECT total_changes()").pluck().get() as number,
  );
}

async function push() {
  const c = cloud();
  try {
    c.etag = await store().write(db().serialize(), c.etag);
  } catch (error) {
    if (!(error instanceof Conflict)) throw error;
    // Outro aparelho salvou antes: descarta a alteração local e baixa de novo.
    c.checkedAt = undefined;
    await pull(true);
    throw new AppError(
      "Os dados foram alterados em outro aparelho. Recarregue a página e tente de novo.",
      409,
    );
  }
}

/** Roda uma tarefa com o banco sincronizado com o Blob (uma de cada vez). */
export function withCloudDatabase<T>(task: () => Promise<T> | T): Promise<T> {
  if (!cloudEnabled()) return Promise.resolve().then(task);
  const c = cloud();
  const run = c.queue.then(async () => {
    await pull();
    const before = changeCount();
    const result = await task();
    if (changeCount() !== before) await push();
    return result;
  });
  c.queue = run.catch(() => undefined);
  return run;
}

/** Envolve um handler de rota para usar o banco sincronizado. */
export function cloudRoute<A extends unknown[]>(
  handler: (...args: A) => Promise<Response> | Response,
  onError: (error: unknown) => Response,
) {
  return async (...args: A): Promise<Response> => {
    try {
      return await withCloudDatabase(() => handler(...args));
    } catch (error) {
      return onError(error);
    }
  };
}
