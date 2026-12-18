/* =====================================================================
   Monevo: registros dos módulos extras (tarefas, agenda, notas, dívidas,
   orçamento, cofrinhos...). Cada registro é um JSON na tabela `items`,
   separado por modo (pessoal/demonstração) e coleção.
   ===================================================================== */
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { z } from "zod";
import { localDate, monthKey } from "./format";
import { shiftMonth } from "./analytics";
import { AppError } from "./http";
import type { ItemCollection, Mode, MonevoItems } from "./types";

export const ITEM_COLLECTIONS = [
  "tasks",
  "events",
  "areas",
  "projects",
  "notes",
  "budgets",
  "debts",
  "debtPlan",
  "piggies",
  "eventTypes",
] as const satisfies readonly ItemCollection[];

const text = (max: number) => z.string().trim().max(max).default("");
const day = z
  .string()
  .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Data inválida")
  .default("");
const cents = z.number().int().min(0).max(100_000_000_000);
const id = z.string().min(1).max(80);
const color = z.string().regex(/^(#[0-9a-fA-F]{6})?$/, "Cor inválida.").default("");

const schemas: Record<ItemCollection, z.ZodType> = {
  tasks: z.object({
    title: z.string().trim().min(1, "Informe a tarefa.").max(200),
    due: day,
    priority: z.enum(["Alta", "Média", "Baixa"]).default("Média"),
    project: text(120),
    focus: z.boolean().default(false),
    done: z.boolean().default(false),
    doneAt: day,
  }),
  events: z.object({
    title: z.string().trim().min(1, "Informe o título.").max(200),
    type: z.string().trim().min(1).max(40).default("Compromisso"),
    color,
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
    time: z
      .string()
      .regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "Use o formato HH:MM.")
      .default(""),
    endTime: z
      .string()
      .regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "Use o formato HH:MM.")
      .default(""),
    repeat: z
      .enum(["Nenhuma", "Diária", "Dias úteis", "Semanal", "Mensal", "Anual", "Personalizada"])
      .default("Nenhuma"),
    every: z.number().int().min(1, "Repita a cada 1 ou mais.").max(99).default(1),
    unit: z.enum(["dia", "semana", "mes", "ano"]).default("semana"),
    count: z.number().int().min(0).max(999).default(0),
    days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    until: day,
    skipHolidays: z.boolean().default(false),
    notes: text(500),
  }),
  areas: z.object({ name: z.string().trim().min(1).max(80) }),
  eventTypes: z.object({
    name: z.string().trim().min(1, "Informe o nome do tipo.").max(40),
    look: z.enum(["destaque", "suave", "tracejado", "expediente"]).default("destaque"),
    color,
  }),
  projects: z.object({
    name: z.string().trim().min(1, "Informe o nome.").max(120),
    area: text(80),
    status: z.enum(["Ativo", "Pausado", "Concluído"]).default("Ativo"),
    deadline: day,
  }),
  notes: z.object({
    title: z.string().trim().min(1, "Informe o título.").max(200),
    body: text(20000),
    tag: text(60),
    pinned: z.boolean().default(false),
    created: day,
    updated: day,
  }),
  budgets: z.object({
    category: z.string().trim().min(1).max(80),
    amount: cents,
  }),
  debts: z.object({
    institution: z.string().trim().min(1, "Informe a instituição.").max(120),
    name: z.string().trim().min(1, "Informe a descrição.").max(160),
    type: text(60),
    original: cents.refine((v) => v > 0, "Informe o valor original."),
    start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    installments: z.number().int().min(1).max(600),
    instValue: cents.default(0),
    rate: z.number().min(0).max(1000),
    ratePeriod: z.enum(["Mensal", "Diária"]),
    interestType: z.enum(["Simples", "Composto"]),
    fine: z.number().min(0).max(100),
    lateRate: z.number().min(0).max(100),
    priority: z.number().int().min(1).max(5),
    archived: z.boolean().optional(),
    payments: z
      .array(
        z.object({
          id,
          date: z.string(),
          amount: cents,
          method: text(60),
          note: text(300),
          voided: z.boolean().optional(),
          voidedAt: z.string().optional(),
        }),
      )
      .max(5000)
      .default([]),
    charges: z
      .array(
        z.object({
          id,
          date: z.string(),
          amount: cents,
          kind: z.enum(["Juros", "Multa/encargos"]),
          note: text(300),
          voided: z.boolean().optional(),
        }),
      )
      .max(5000)
      .default([]),
    audit: z
      .array(z.object({ date: z.string(), text: z.string().max(2000) }))
      .max(5000)
      .default([]),
  }),
  debtPlan: z.object({
    monthly: cents,
    strategy: z.enum(["Avalanche", "Bola de neve", "Prioridade"]),
  }),
  piggies: z.object({
    name: z.string().trim().min(1, "Informe o nome.").max(120),
    bank: text(120),
    rate: text(60),
    goal: cents.default(0),
    created: day,
    moves: z
      .array(
        z.object({
          id,
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          kind: z.enum(["in", "out", "yield"]),
          amount: z.number().int().min(-100_000_000_000).max(100_000_000_000),
          note: text(300),
          txId: z.string().max(80).optional(),
        }),
      )
      .max(20000)
      .default([]),
  }),
};

export function emptyItems(): MonevoItems {
  return {
    tasks: [],
    events: [],
    areas: [],
    projects: [],
    notes: [],
    budgets: [],
    debts: [],
    debtPlan: [],
    piggies: [],
    eventTypes: [],
  };
}

const DEFAULT_AREAS = ["Finanças", "Saúde", "Carreira", "Estudos", "Casa"];

export function listItems(database: Database.Database, mode: Mode) {
  const items = emptyItems();
  const rows = database
    .prepare(
      "SELECT id, collection, data FROM items WHERE mode=? ORDER BY rowid",
    )
    .all(mode) as { id: string; collection: string; data: string }[];
  for (const row of rows) {
    if (!(ITEM_COLLECTIONS as readonly string[]).includes(row.collection))
      continue;
    try {
      (items[row.collection as ItemCollection] as unknown[]).push({
        ...JSON.parse(row.data),
        id: row.id,
      });
    } catch {
      /* registro corrompido: ignora em vez de derrubar a tela */
    }
  }
  return items;
}

export function isItemCollection(value: unknown): value is ItemCollection {
  return (
    typeof value === "string" &&
    (ITEM_COLLECTIONS as readonly string[]).includes(value)
  );
}

export function insertItem(
  database: Database.Database,
  mode: Mode,
  collection: ItemCollection,
  body: Record<string, unknown>,
  itemId: string = randomUUID(),
) {
  const data = schemas[collection].parse(body);
  database
    .prepare(
      "INSERT INTO items(id, mode, collection, data) VALUES(?, ?, ?, ?)",
    )
    .run(itemId, mode, collection, JSON.stringify(data));
  return itemId;
}

/** Cria (POST), atualiza (PATCH, mescla com o registro atual) ou exclui (DELETE). */
export function manageItem(
  database: Database.Database,
  mode: Mode,
  method: string,
  body: Record<string, unknown>,
) {
  const collection = body.collection;
  if (!isItemCollection(collection))
    throw new AppError("Tipo de registro desconhecido.");
  const { collection: _c, id: rawId, ...fields } = body;
  void _c;
  if (collection === "eventTypes" && typeof fields.name === "string") {
    const name = fields.name.trim().toLowerCase();
    const clash = (database
      .prepare("SELECT id, data FROM items WHERE mode=? AND collection='eventTypes'")
      .all(mode) as { id: string; data: string }[]).some(
      (row) => row.id !== rawId && String(JSON.parse(row.data).name).trim().toLowerCase() === name,
    );
    if (clash) throw new AppError("Já existe um tipo com esse nome.");
  }
  if (method === "POST") {
    if (collection === "debtPlan") {
      // Plano de quitação é único por modo: atualiza se já existir.
      const current = database
        .prepare("SELECT id FROM items WHERE mode=? AND collection='debtPlan'")
        .get(mode) as { id: string } | undefined;
      if (current) return manageItem(database, mode, "PATCH", { ...body, id: current.id });
    }
    return { ok: true, id: insertItem(database, mode, collection, fields) };
  }
  if (typeof rawId !== "string" || !rawId)
    throw new AppError("Informe o registro a atualizar.");
  const current = database
    .prepare("SELECT data FROM items WHERE id=? AND mode=? AND collection=?")
    .get(rawId, mode, collection) as { data: string } | undefined;
  if (!current) throw new AppError("Registro não encontrado.", 404);
  if (method === "DELETE") {
    database.transaction(() => {
      if (collection === "eventTypes") {
        // Os compromissos desse tipo passam para o primeiro tipo que sobrar.
        const old = JSON.parse(current.data).name as string;
        const rest = database
          .prepare("SELECT data FROM items WHERE mode=? AND collection='eventTypes' AND id<>? ORDER BY rowid LIMIT 1")
          .get(mode, rawId) as { data: string } | undefined;
        if (!rest) throw new AppError("Mantenha pelo menos um tipo.");
        renameEventType(database, mode, old, JSON.parse(rest.data).name);
      }
      database.prepare("DELETE FROM items WHERE id=? AND mode=?").run(rawId, mode);
    })();
    return { ok: true, id: rawId };
  }
  const before = JSON.parse(current.data);
  const merged = { ...before, ...fields };
  const data = schemas[collection].parse(merged);
  database.transaction(() => {
    database
      .prepare(
        "UPDATE items SET data=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND mode=?",
      )
      .run(JSON.stringify(data), rawId, mode);
    // Renomear um tipo leva junto os compromissos que já usam o nome antigo.
    if (collection === "eventTypes" && before.name !== (data as { name: string }).name)
      renameEventType(database, mode, before.name, (data as { name: string }).name);
  })();
  return { ok: true, id: rawId };
}

function renameEventType(database: Database.Database, mode: Mode, from: string, to: string) {
  database
    .prepare(
      "UPDATE items SET data=json_set(data, '$.type', ?), updated_at=CURRENT_TIMESTAMP WHERE mode=? AND collection='events' AND json_extract(data, '$.type')=?",
    )
    .run(to, mode, from);
}

const DEFAULT_EVENT_TYPES = [
  { name: "Compromisso", look: "destaque" },
  { name: "Reunião", look: "destaque" },
  { name: "Trabalho", look: "expediente" },
  { name: "Estudo", look: "tracejado" },
  { name: "Pessoal", look: "suave" },
] as const;

/** Cria os tipos de compromisso padrão uma vez por modo. O antigo tipo "Evento" vira "Compromisso". */
export function ensureDefaultEventTypes(database: Database.Database, mode: Mode) {
  const key = `event-types-seeded:${mode}`;
  if (database.prepare("SELECT 1 FROM app_meta WHERE key=?").get(key)) return;
  database.transaction(() => {
    const has = database
      .prepare("SELECT 1 FROM items WHERE mode=? AND collection='eventTypes'")
      .get(mode);
    if (!has)
      for (const type of DEFAULT_EVENT_TYPES)
        insertItem(database, mode, "eventTypes", { ...type });
    renameEventType(database, mode, "Evento", "Compromisso");
    database
      .prepare("INSERT OR REPLACE INTO app_meta(key, value) VALUES(?, '1')")
      .run(key);
  })();
}

/** Garante as áreas de foco padrão na primeira abertura de cada modo. */
export function ensureDefaultAreas(database: Database.Database, mode: Mode) {
  const key = `areas-seeded:${mode}`;
  if (database.prepare("SELECT 1 FROM app_meta WHERE key=?").get(key)) return;
  database.transaction(() => {
    const has = database
      .prepare("SELECT 1 FROM items WHERE mode=? AND collection='areas'")
      .get(mode);
    if (!has)
      for (const name of DEFAULT_AREAS)
        insertItem(database, mode, "areas", { name });
    database
      .prepare("INSERT OR REPLACE INTO app_meta(key, value) VALUES(?, '1')")
      .run(key);
  })();
}

/* ---------- Recorrências manuais viram contas a pagar/receber ----------
   Como no Monevo: cada recorrência criada pelo usuário gera um lançamento
   pendente por mês, do início até o mês que vem. O mês gerado fica marcado,
   então excluir o lançamento não faz ele voltar. */
const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (month: string) =>
  new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

export function generateRecurringBills(
  database: Database.Database,
  mode: Mode,
) {
  const rows = database
    .prepare(
      `SELECT id, kind, type, description, amount, day_of_month AS day, category,
              account_id AS accountId, installment_current AS current,
              installment_total AS total, start_date AS startDate, end_date AS endDate
       FROM recurrings
       WHERE mode=? AND source='manual' AND active=1 AND ignored=0`,
    )
    .all(mode) as {
    id: string;
    kind: "income" | "expense";
    type: "fixed" | "installment";
    description: string;
    amount: number;
    day: number;
    category: string;
    accountId: string | null;
    current: number | null;
    total: number | null;
    startDate: string | null;
    endDate: string | null;
  }[];
  if (!rows.length) return;
  const today = localDate(),
    limit = shiftMonth(monthKey(), 1);
  const done = database.prepare(
    "SELECT 1 FROM recurring_generated WHERE mode=? AND recurring_id=? AND month=?",
  );
  const mark = database.prepare(
    "INSERT OR IGNORE INTO recurring_generated(mode, recurring_id, month, transaction_id) VALUES(?, ?, ?, ?)",
  );
  const account = database.prepare(
    "SELECT 1 FROM accounts WHERE id=? AND mode=?",
  );
  const insert = database.prepare(
    `INSERT INTO transactions(id, mode, description, amount, kind, date, status, category, account_id, installment_number, installment_total)
     VALUES(?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
  );
  database.transaction(() => {
    for (const r of rows) {
      const installment = r.type === "installment" && r.total;
      // Sem data de início: começa no mês atual. Limite de 24 meses para trás.
      let first = (r.startDate || today).slice(0, 7);
      const floor = shiftMonth(monthKey(), -24);
      if (first < floor) first = floor;
      const firstNumber = installment ? Math.max(1, r.current || 1) : 1;
      for (let month = first, n = firstNumber; month <= limit; month = shiftMonth(month, 1), n++) {
        if (installment && n > (r.total as number)) break;
        const date = `${month}-${pad(Math.min(Math.max(r.day || 1, 1), daysIn(month)))}`;
        if (r.endDate && date > r.endDate) break;
        if (done.get(mode, r.id, month)) continue;
        const txId = randomUUID();
        insert.run(
          txId,
          mode,
          installment ? `${r.description} (${n}/${r.total})` : r.description,
          r.amount,
          r.kind,
          date,
          r.category || "Sem categoria",
          r.accountId && account.get(r.accountId, mode) ? r.accountId : null,
          installment ? n : null,
          installment ? r.total : null,
        );
        mark.run(mode, r.id, month, txId);
      }
    }
  })();
}
