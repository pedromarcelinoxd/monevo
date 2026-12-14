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
 * "Conta principal" (id null) é o dinheiro dos lançamentos sem conta, que é
 * como o Monevo sempre funcionou.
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
  const fromName = from?.name ?? "Conta principal";
  const toName = to?.name ?? "Conta principal";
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
  return { ok: true, id };
}
