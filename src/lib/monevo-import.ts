/* =====================================================================
   Monevo: backup completo e importação dos dados do Monevo 2 (a versão
   em HTML que guardava tudo em Documentos\Monevo\dados.json).
   ===================================================================== */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import { colorForCategory } from "./categorize";
import { normalizeMatchKey } from "./recurring";
import { AppError } from "./http";
import { localDate } from "./format";
import type { Mode } from "./types";

/* ---------- Backup ---------- */
// Ordem de inserção (respeita as chaves estrangeiras); a exclusão usa a ordem inversa.
const BACKUP_TABLES = [
  "connections",
  "accounts",
  "categories",
  "category_rules",
  "transactions",
  "investments",
  "goals",
  "recurrings",
  "recurring_generated",
  "plan_months",
  "plan_settings",
  "merchant_assets",
  "items",
] as const;

export function exportBackup(database: Database.Database, mode: Mode) {
  const tables: Record<string, unknown[]> = {};
  for (const table of BACKUP_TABLES)
    tables[table] = database.prepare(`SELECT * FROM ${table} WHERE mode=?`).all(mode);
  return { app: "monevo", version: 3, exportedAt: new Date().toISOString(), mode, tables };
}

export function restoreBackup(database: Database.Database, mode: Mode, body: unknown) {
  const backup = body as { app?: string; version?: number; tables?: Record<string, unknown[]> };
  if (backup?.app !== "monevo" || backup.version !== 3 || !backup.tables || typeof backup.tables !== "object")
    throw new AppError("Use um backup gerado pelo Monevo 3. Para dados do Monevo 2, use Importar do Monevo 2.");
  let count = 0;
  database.transaction(() => {
    for (const table of [...BACKUP_TABLES].reverse())
      database.prepare(`DELETE FROM ${table} WHERE mode=?`).run(mode);
    for (const table of BACKUP_TABLES) {
      const rows = backup.tables![table];
      if (!Array.isArray(rows)) continue;
      const columns = new Set((database.pragma(`table_info(${table})`) as { name: string }[]).map((c) => c.name));
      for (const raw of rows) {
        if (!raw || typeof raw !== "object") continue;
        const row: Record<string, unknown> = { ...(raw as Record<string, unknown>), mode };
        const keys = Object.keys(row).filter((k) => columns.has(k));
        database
          .prepare(`INSERT OR REPLACE INTO ${table}(${keys.join(",")}) VALUES(${keys.map(() => "?").join(",")})`)
          .run(...keys.map((k) => row[k] as never));
        if (table === "transactions") count++;
      }
    }
  })();
  return { ok: true, message: `Backup restaurado (${count} lançamentos).` };
}

/* ---------- Importação do Monevo 2 ---------- */
type M2Tx = {
  id: string;
  type: "receita" | "despesa";
  kind?: string;
  desc: string;
  amount: number;
  category?: string;
  date: string;
  due?: string;
  paid?: boolean;
  paidDate?: string;
  paidAmount?: number;
  ruleId?: string;
  ym?: string;
  pgId?: string;
  pgMv?: string;
};
type M2State = {
  transactions?: M2Tx[];
  budgets?: Record<string, number>;
  goals?: { id: string; name: string; target: number; saved?: number; deadline?: string }[];
  investments?: { id: string; name: string; type?: string; invested?: number; current?: number; date?: string }[];
  recurring?: { id: string; mode?: string; desc: string; amount: number; category?: string; start: string; count?: number; skip?: string[] }[];
  tasks?: Record<string, unknown>[];
  events?: Record<string, unknown>[];
  notes?: Record<string, unknown>[];
  projects?: Record<string, unknown>[];
  areas?: { id: string; name: string }[];
  debts?: Record<string, unknown>[];
  debtPlan?: { monthly?: number; strategy?: string };
  piggies?: { id: string; name: string; bank?: string; rate?: string; goal?: number; created?: string; moves?: { id: string; date: string; kind: string; amount: number; note?: string; txId?: string }[] }[];
};

/** Aceita o dados.json do programa, um backup exportado ou o estado puro. */
export function parseMonevo2(file: unknown): M2State {
  const f = file as Record<string, unknown>;
  let state: unknown = f;
  if (f && typeof f === "object" && f.storage && typeof f.storage === "object") {
    const raw = (f.storage as Record<string, unknown>).caderno_contas_v1;
    state = typeof raw === "string" ? JSON.parse(raw) : raw;
  } else if (f && typeof f === "object" && f.state && typeof f.state === "object") state = f.state;
  const s = state as M2State;
  if (!s || typeof s !== "object" || !Array.isArray(s.transactions))
    throw new AppError("Arquivo não reconhecido. Use o dados.json do Monevo 2 ou um backup monevo-backup-*.json.");
  return s;
}

const cents = (v: unknown) => Math.round((Number(v) || 0) * 100);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const INVESTMENT_TYPES: Record<string, string> = {
  "Renda fixa": "FIXED_INCOME",
  Ações: "EQUITY",
  ETF: "ETF",
  Fundos: "MUTUAL_FUND",
  "Previdência": "SECURITY",
};

export function importMonevo2(database: Database.Database, mode: Mode, s: M2State) {
  const id = (old: string) => `m2-${old}`;
  const stats = { transactions: 0, items: 0 };
  const now = localDate();
  database.transaction(() => {
    /* Categorias usadas */
    const names = new Set<string>();
    for (const t of s.transactions || []) if (!t.pgMv) names.add(t.category || "Sem categoria");
    for (const r of s.recurring || []) names.add(r.category || "Outros");
    for (const c of Object.keys(s.budgets || {})) names.add(c);
    if ((s.piggies || []).length) names.add("Cofrinho");
    const hasCat = database.prepare("SELECT 1 FROM categories WHERE mode=? AND name=?");
    let sort = (database.prepare("SELECT coalesce(max(sort_order), -1) AS n FROM categories WHERE mode=?").get(mode) as { n: number }).n;
    for (const name of names)
      if (!hasCat.get(mode, name))
        database
          .prepare("INSERT INTO categories(id, mode, name, color, image_slug, sort_order) VALUES(?, ?, ?, ?, NULL, ?)")
          .run(`m2-cat-${mode}-${normalizeMatchKey(name) || name}`, mode, name, name === "Cofrinho" ? "#16a34a" : colorForCategory(name), ++sort);

    /* Lançamentos (parcial vira um pago + um pendente com o restante) */
    const insertTx = database.prepare(
      `INSERT OR IGNORE INTO transactions(id, mode, description, amount, kind, date, status, category)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const add = (txId: string, desc: string, amount: number, kind: string, date: string, status: string, category: string) => {
      if (amount <= 0 || !isDate(date)) return;
      stats.transactions += insertTx.run(txId, mode, (desc || "Lançamento").slice(0, 160), amount, kind, date, status, category).changes;
    };
    for (const t of s.transactions || []) {
      const amount = cents(t.amount),
        category = t.category || "Sem categoria";
      if (t.pgMv) {
        add(id(t.id), t.desc, amount, "transfer", t.date, "paid", "Cofrinho");
        continue;
      }
      if (t.type === "receita") {
        add(id(t.id), t.desc, amount, "income", t.date, t.paid === false ? "pending" : "paid", category);
        continue;
      }
      const partial = cents(t.paidAmount);
      const paid = t.paid === true || (partial > 0 && partial >= amount);
      if (paid) add(id(t.id), t.desc, amount, "expense", t.paidDate || t.due || t.date, "paid", category);
      else if (partial > 0) {
        add(id(t.id) + "-pago", `${t.desc} (parte paga)`, partial, "expense", t.paidDate || t.due || t.date, "paid", category);
        add(id(t.id), `${t.desc} (restante)`, amount - partial, "expense", t.due || t.date, "pending", category);
      } else add(id(t.id), t.desc, amount, "expense", t.due || t.date, "pending", category);
    }

    /* Recorrências: viram recorrências manuais; os meses já lançados ficam marcados */
    const markMonth = database.prepare("INSERT OR IGNORE INTO recurring_generated(mode, recurring_id, month, transaction_id) VALUES(?, ?, ?, ?)");
    for (const r of s.recurring || []) {
      if (!isDate(r.start) || !r.desc) continue;
      const rid = id(r.id),
        installment = r.mode === "Parcelado" && Number(r.count) > 0;
      database
        .prepare(
          `INSERT OR IGNORE INTO recurrings(id, mode, kind, type, description, amount, day_of_month, frequency, category, account_id,
             installment_current, installment_total, start_date, end_date, source, match_key, ignored, active, user_edited, currency)
           VALUES(?, ?, 'expense', ?, ?, ?, ?, 'monthly', ?, NULL, ?, ?, ?, NULL, 'manual', ?, 0, 1, 1, 'BRL')`,
        )
        .run(rid, mode, installment ? "installment" : "fixed", r.desc.slice(0, 160), cents(r.amount), Math.min(Number(r.start.slice(8)), 28),
          r.category || "Outros", installment ? 1 : null, installment ? Number(r.count) : null, r.start, normalizeMatchKey(r.desc) || r.desc.toLowerCase());
      const months = new Set<string>([...(r.skip || [])]);
      for (const t of s.transactions || []) if (t.ruleId === r.id && t.ym) months.add(t.ym);
      for (const m of months) markMonth.run(mode, rid, m, null);
    }

    /* Metas e investimentos */
    for (const g of s.goals || []) {
      const target = cents(g.target);
      if (target <= 0) continue;
      database
        .prepare(
          `INSERT OR IGNORE INTO goals(id, mode, name, description, target, current, deadline, icon, color, image_slug, completed, category, created_at, completed_at)
           VALUES(?, ?, ?, '', ?, ?, ?, 'target', '#16a34a', NULL, 0, 'Sem categoria', ?, NULL)`,
        )
        .run(id(g.id), mode, g.name.slice(0, 80), target, cents(g.saved), isDate(g.deadline) ? g.deadline : `${Number(now.slice(0, 4)) + 1}-12-31`, now);
    }
    for (const i of s.investments || [])
      database
        .prepare("INSERT OR IGNORE INTO investments(id, mode, name, institution, type, balance, invested) VALUES(?, ?, ?, 'Manual', ?, ?, ?)")
        .run(id(i.id), mode, i.name.slice(0, 120), INVESTMENT_TYPES[i.type || ""] || "OTHER", Math.max(0, cents(i.current)), Math.max(0, cents(i.invested)));

    /* Módulos (tabela items) */
    const insertItem = database.prepare("INSERT OR IGNORE INTO items(id, mode, collection, data) VALUES(?, ?, ?, ?)");
    const put = (collection: string, itemId: string, data: Record<string, unknown>) => {
      const { id: _drop, ...rest } = data;
      void _drop;
      stats.items += insertItem.run(itemId, mode, collection, JSON.stringify(rest)).changes;
    };
    for (const [category, amount] of Object.entries(s.budgets || {}))
      if (Number(amount) > 0) put("budgets", `m2-budget-${mode}-${normalizeMatchKey(category) || category}`, { category, amount: cents(amount) });
    for (const t of s.tasks || [])
      put("tasks", id(String(t.id)), { title: t.title, due: t.due || "", priority: t.priority || "Média", project: t.project || "", focus: !!t.focus, done: !!t.done, doneAt: t.doneAt || "" });
    for (const e of s.events || [])
      put("events", id(String(e.id)), { title: e.title, type: e.type === "Reunião" ? "Reunião" : "Compromisso", date: e.date, time: e.time || "", repeat: e.repeat || "Nenhuma", notes: e.notes || "" });
    for (const n of s.notes || [])
      put("notes", id(String(n.id)), { title: n.title, body: n.body || "", tag: n.tag || "", pinned: !!n.pinned, created: n.created || now, updated: n.updated || now });
    for (const p of s.projects || [])
      put("projects", id(String(p.id)), { name: p.name, area: p.area || "", status: p.status || "Ativo", deadline: p.deadline || "" });
    const areaNames = new Set(
      (database.prepare("SELECT data FROM items WHERE mode=? AND collection='areas'").all(mode) as { data: string }[]).map((r) => JSON.parse(r.data).name),
    );
    for (const a of s.areas || []) if (a?.name && !areaNames.has(a.name)) put("areas", id(a.id), { name: a.name });
    for (const d of s.debts || []) {
      const pays = (d.payments as { amount: number }[] | undefined) || [],
        chs = (d.charges as { amount: number }[] | undefined) || [];
      put("debts", id(String(d.id)), {
        ...d,
        original: cents(d.original),
        instValue: cents(d.instValue),
        installments: Math.max(1, Number(d.installments) || 1),
        payments: pays.map((p) => ({ ...p, amount: cents(p.amount) })),
        charges: chs.map((c) => ({ ...c, amount: cents(c.amount) })),
        audit: (d.audit as unknown[]) || [],
      });
    }
    if (s.debtPlan && Number(s.debtPlan.monthly) > 0 && !database.prepare("SELECT 1 FROM items WHERE mode=? AND collection='debtPlan'").get(mode))
      put("debtPlan", `m2-plan-${mode}`, { monthly: cents(s.debtPlan.monthly), strategy: s.debtPlan.strategy || "Avalanche" });
    for (const p of s.piggies || [])
      put("piggies", id(p.id), {
        name: p.name, bank: p.bank || "", rate: p.rate || "", goal: cents(p.goal), created: p.created || now,
        moves: (p.moves || []).map((m) => ({ id: m.id, date: m.date, kind: m.kind, amount: cents(m.amount), note: m.note || "", ...(m.txId ? { txId: id(m.txId) } : {}) })),
      });
  })();
  return {
    ok: true,
    ...stats,
    message: stats.transactions || stats.items
      ? `Importado do Monevo 2: ${stats.transactions} lançamento(s) e ${stats.items} outro(s) registro(s).`
      : "Nada novo para importar: esses dados já estavam no Monevo.",
  };
}

/** Onde o Monevo 2 guardava os dados no Windows. */
export function findMonevo2File() {
  const home = os.homedir();
  const candidates = [
    process.env.MONEVO_DIR && path.join(process.env.MONEVO_DIR, "dados.json"),
    path.join(home, "Documents", "Monevo", "dados.json"),
    path.join(home, "Documentos", "Monevo", "dados.json"),
    path.join(home, "OneDrive", "Documents", "Monevo", "dados.json"),
    path.join(home, "OneDrive", "Documentos", "Monevo", "dados.json"),
  ].filter(Boolean) as string[];
  return candidates.find((file) => fs.existsSync(file)) || null;
}

/** Importação automática, uma única vez, na primeira abertura com dados pessoais. */
export function autoImportMonevo2(database: Database.Database) {
  const key = "monevo2-auto-import";
  if (database.prepare("SELECT 1 FROM app_meta WHERE key=?").get(key)) return { ok: true, skipped: true };
  const file = findMonevo2File();
  if (!file) return { ok: true, skipped: true };
  const result = importMonevo2(database, "personal", parseMonevo2(JSON.parse(fs.readFileSync(file, "utf8"))));
  database.prepare("INSERT OR REPLACE INTO app_meta(key, value) VALUES(?, ?)").run(key, new Date().toISOString());
  return { ...result, skipped: false };
}
