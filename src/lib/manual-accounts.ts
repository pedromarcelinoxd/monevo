import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { z } from "zod";
import { localDate } from "./format";
import { AppError } from "./http";
import type { Mode } from "./types";

/**
 * Contas manuais: dinheiro que não vem do banco pela Pluggy, como a carteira
 * com dinheiro em espécie. O saldo é o inicial mais os lançamentos pagos
 * ligados à conta (calculado em getData).
 *
 * Lançamentos sem conta (id null) contam no banco principal, a conta marcada
 * com is_main. Sem banco principal, ficam na "Conta principal".
 */
export const MANUAL_ACCOUNT_KINDS = {
  cash: { label: "Dinheiro em espécie", type: "CASH" },
  bank: { label: "Conta bancária", type: "BANK" },
  savings: { label: "Poupança", type: "SAVINGS" },
  other: { label: "Outra", type: "OTHER" },
} as const;
export type ManualAccountKind = keyof typeof MANUAL_ACCOUNT_KINDS;
export const TRANSFER_CATEGORY = "Transferência";

const kinds = Object.keys(MANUAL_ACCOUNT_KINDS) as [
  ManualAccountKind,
  ...ManualAccountKind[],
];
const cents = z.number().int().min(-100_000_000_000).max(100_000_000_000);
const accountSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome.").max(60),
  kind: z.enum(kinds).default("cash"),
  institution: z.string().trim().max(60).optional(),
  openingBalance: cents.default(0),
  /** Marca (ou desmarca) esta conta como banco principal. */
  main: z.boolean().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#16a34a"),
});
const transferSchema = z.object({
  from: z.string().nullable(),
  to: z.string().nullable(),
  amount: z.number().int().positive("Informe o valor.").max(100_000_000_000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().max(160).optional(),
});

function institutionFor(kind: ManualAccountKind, institution?: string) {
  return institution || MANUAL_ACCOUNT_KINDS[kind].label;
}

function manualAccount(database: Database.Database, mode: Mode, id: unknown) {
  if (typeof id !== "string") return undefined;
  return database
    .prepare("SELECT id,name FROM accounts WHERE id=? AND mode=? AND manual=1")
    .get(id, mode) as { id: string; name: string } | undefined;
}

function ensureTransferCategory(database: Database.Database, mode: Mode) {
  if (
    database
      .prepare("SELECT 1 FROM categories WHERE mode=? AND name=?")
      .get(mode, TRANSFER_CATEGORY)
  )
    return;
  const { n } = database
    .prepare(
      "SELECT coalesce(max(sort_order), -1) AS n FROM categories WHERE mode=?",
    )
    .get(mode) as { n: number };
  database
    .prepare(
      "INSERT INTO categories(id,mode,name,color,image_slug,sort_order) VALUES(?,?,?,?,?,?)",
    )
    .run(randomUUID(), mode, TRANSFER_CATEGORY, "#64748b", null, n + 1);
}

/** Cria o par de lançamentos de uma transferência entre contas. */
function transfer(
  database: Database.Database,
  mode: Mode,
  body: Record<string, unknown>,
) {
  const row = transferSchema.parse(body);
  if (row.from === row.to)
    throw new AppError("Escolha contas diferentes para a transferência.");
  const from = row.from ? manualAccount(database, mode, row.from) : null;
  const to = row.to ? manualAccount(database, mode, row.to) : null;
  if (from === undefined || to === undefined)
    throw new AppError("Conta inválida.");
  const main = database
    .prepare("SELECT name FROM accounts WHERE mode=? AND manual=1 AND is_main=1")
    .get(mode) as { name: string } | undefined;
  const fromName = from?.name ?? main?.name ?? "Conta principal";
  const toName = to?.name ?? main?.name ?? "Conta principal";
  const description =
    row.description || `Transferência de ${fromName} para ${toName}`;
  const group = randomUUID();
  const status = row.date <= localDate() ? "paid" : "pending";
  ensureTransferCategory(database, mode);
  const insert = database.prepare(
    `INSERT INTO transactions(id,mode,description,amount,kind,date,status,category,account_id,flow,transfer_group)
     VALUES(?,?,?,?,'transfer',?,?,?,?,?,?)`,
  );
  database.transaction(() => {
    insert.run(randomUUID(), mode, description, row.amount, row.date, status, TRANSFER_CATEGORY, from?.id ?? null, "out", group);
    insert.run(randomUUID(), mode, description, row.amount, row.date, status, TRANSFER_CATEGORY, to?.id ?? null, "in", group);
  })();
  return { ok: true, id: group };
}

/** Só uma conta é o banco principal. */
function setMain(database: Database.Database, mode: Mode, id: string, main: boolean | undefined) {
  if (!main) return;
  database.transaction(() => {
    database.prepare("UPDATE accounts SET is_main=0 WHERE mode=?").run(mode);
    database.prepare("UPDATE accounts SET is_main=1 WHERE id=? AND mode=? AND manual=1").run(id, mode);
  })();
}

/** Sem banco principal, a primeira conta que não é dinheiro em espécie vira o principal. */
function ensureMain(database: Database.Database, mode: Mode) {
  if (database.prepare("SELECT 1 FROM accounts WHERE mode=? AND manual=1 AND is_main=1").get(mode)) return;
  database
    .prepare(
      `UPDATE accounts SET is_main=1 WHERE id=(
         SELECT id FROM accounts WHERE mode=? AND manual=1 AND type<>'CASH' ORDER BY rowid LIMIT 1
       )`,
    )
    .run(mode);
}

export function manageManualAccount(
  database: Database.Database,
  mode: Mode,
  method: string,
  body: Record<string, unknown>,
) {
  if (method === "POST" && body.action === "transfer")
    return transfer(database, mode, body);

  if (method === "DELETE") {
    const account = manualAccount(database, mode, body.id);
    if (!account) throw new AppError("Conta não encontrada.", 404);
    database.transaction(() => {
      // Os lançamentos continuam existindo, agora na conta principal.
      database
        .prepare("UPDATE transactions SET account_id=NULL WHERE account_id=? AND mode=?")
        .run(account.id, mode);
      database
        .prepare("UPDATE recurrings SET account_id=NULL WHERE account_id=? AND mode=?")
        .run(account.id, mode);
      database
        .prepare("DELETE FROM accounts WHERE id=? AND mode=? AND manual=1")
        .run(account.id, mode);
      ensureMain(database, mode);
    })();
    return { ok: true };
  }

  const row = accountSchema.parse(body);
  const type = MANUAL_ACCOUNT_KINDS[row.kind].type;
  const institution = institutionFor(row.kind, row.institution);
  if (method === "PATCH") {
    const account = manualAccount(database, mode, body.id);
    if (!account) throw new AppError("Conta não encontrada.", 404);
    database
      .prepare(
        "UPDATE accounts SET name=?,institution=?,type=?,opening_balance=?,color=? WHERE id=? AND mode=? AND manual=1",
      )
      .run(row.name, institution, type, row.openingBalance, row.color, account.id, mode);
    setMain(database, mode, account.id, row.main);
    ensureMain(database, mode);
    return { ok: true, id: account.id };
  }
  if (method !== "POST") throw new AppError("Método não suportado.", 405);
  const id = `manual-${randomUUID()}`;
  database
    .prepare(
      `INSERT INTO accounts(id,mode,name,institution,type,balance,color,currency,manual,opening_balance)
       VALUES(?,?,?,?,?,0,?,'BRL',1,?)`,
    )
    .run(id, mode, row.name, institution, type, row.color, row.openingBalance);
  setMain(database, mode, id, row.main);
  ensureMain(database, mode);
  return { ok: true, id };
}
