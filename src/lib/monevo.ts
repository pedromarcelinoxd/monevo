/* =====================================================================
   Monevo: utilitários do lado do navegador para os módulos portados do
   Monevo 2 (agenda, tarefas, contas a pagar, cofrinhos, orçamento).
   ===================================================================== */
import { localDate } from "./format";
import { currentHolidayRegion, isDayOff, type HolidayRegion } from "./holidays";
import type {
  CalendarEvent,
  FinanceData,
  MonevoItems,
  Piggy,
  Task,
  Transaction,
} from "./types";

const EMPTY: MonevoItems = {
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
export const itemsOf = (data: FinanceData): MonevoItems => ({
  ...EMPTY,
  ...(data.items || {}),
});

const pad = (n: number) => String(n).padStart(2, "0");
export const today = () => localDate();
export function plusDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const dayDiff = (a: string, b: string) =>
  Math.round(
    (new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 864e5,
  );
export function isoWeek(iso: string) {
  const d = new Date(iso + "T12:00:00");
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
export const longDate = (iso: string) =>
  new Date(iso + "T12:00:00")
    .toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })
    .replace(/^./, (c) => c.toUpperCase());
export const shortDate = (iso: string) =>
  new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/* ---------- Agenda ---------- */
/** O compromisso acontece no dia? Considera repetição, data final e feriados. */
/** O dia cai no padrão da repetição? (sem olhar início, fim, limite de vezes nem feriados) */
function matchesRepeat(e: CalendarEvent, d: string) {
  const weekday = new Date(d + "T12:00:00").getDay();
  const weekDays = e.days?.length ? e.days : [new Date(e.date + "T12:00:00").getDay()];
  if (e.repeat === "Personalizada") {
    const every = Math.max(1, e.every || 1);
    const months = (Number(d.slice(0, 4)) - Number(e.date.slice(0, 4))) * 12 + Number(d.slice(5, 7)) - Number(e.date.slice(5, 7));
    switch (e.unit) {
      case "dia":
        return dayDiff(e.date, d) % every === 0;
      case "mes":
        return d.slice(8) === e.date.slice(8) && months % every === 0;
      case "ano":
        return d.slice(5) === e.date.slice(5) && (months / 12) % every === 0;
      default: {
        // Semanas contadas de domingo a sábado, a partir da semana do início.
        const startSunday = plusDays(e.date, -new Date(e.date + "T12:00:00").getDay());
        const week = Math.floor(dayDiff(startSunday, d) / 7);
        return week % every === 0 && weekDays.includes(weekday);
      }
    }
  }
  switch (e.repeat) {
    case "Diária":
      return true;
    case "Dias úteis":
      return weekday >= 1 && weekday <= 5;
    case "Semanal":
      return e.days?.length ? e.days.includes(weekday) : dayDiff(e.date, d) % 7 === 0;
    case "Mensal":
      return d.slice(8) === e.date.slice(8);
    case "Anual":
      return d.slice(5) === e.date.slice(5);
    default:
      return d === e.date;
  }
}

/** Data da última vez quando a repetição termina depois de N vezes. Guarda o cálculo. */
const lastByCount = new Map<string, string>();
function lastOccurrence(e: CalendarEvent) {
  const key = [e.date, e.repeat, e.every, e.unit, e.days?.join(","), e.count].join("|");
  const cached = lastByCount.get(key);
  if (cached) return cached;
  let found = 0,
    d = e.date,
    last = e.date;
  // Limite de segurança: até 100 anos de dias.
  for (let i = 0; i < 36600 && found < (e.count || 0); i++, d = plusDays(d, 1))
    if (matchesRepeat(e, d)) {
      found++;
      last = d;
    }
  lastByCount.set(key, last);
  return last;
}

export function occursOn(e: CalendarEvent, d: string, region: HolidayRegion = currentHolidayRegion()) {
  if (d < e.date || (e.until && d > e.until)) return false;
  if (e.repeat !== "Nenhuma" && e.count && d > lastOccurrence(e)) return false;
  if (e.skipHolidays && isDayOff(d, region)) return false;
  return matchesRepeat(e, d);
}
export const eventsOn = (events: CalendarEvent[], d: string, region: HolidayRegion = currentHolidayRegion()) =>
  events
    .filter((e) => occursOn(e, d, region))
    .sort((a, b) => (a.time || "").localeCompare(b.time || ""));

/** Minutos desde a meia-noite ("08:30" = 510). */
export const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};
/** Fim do compromisso em minutos: o informado ou uma hora depois do início. */
export const eventEnd = (e: CalendarEvent) => {
  const start = minutesOf(e.time);
  const end = e.endTime ? minutesOf(e.endTime) : start + 60;
  return end > start ? end : Math.min(start + 60, 24 * 60);
};
export const eventTimeLabel = (e: CalendarEvent) =>
  e.time ? (e.endTime ? `${e.time} às ${e.endTime}` : e.time) : "Dia todo";
export const tasksOn = (tasks: Task[], d: string) => tasks.filter((t) => t.due === d);

/* ---------- Contas a pagar e a receber ----------
   No Clara, um lançamento "pendente" com data é uma conta em aberto; a data é o vencimento. */
export type BillState = "vencida" | "proxima" | "aberta";
export const isBill = (t: Transaction) =>
  t.status === "pending" && t.kind !== "transfer" && t.currency === "BRL";
export function billState(t: Transaction, now = today()): BillState {
  if (t.date < now) return "vencida";
  return dayDiff(now, t.date) <= 7 ? "proxima" : "aberta";
}
export const billsOn = (data: FinanceData, d: string) =>
  data.transactions.filter((t) => isBill(t) && t.date === d);

/* ---------- Saldo em conta ----------
   Tudo o que já entrou menos tudo o que já saiu, até hoje. O dinheiro guardado
   em cofrinhos sai do saldo (as transferências de cofrinho entram aqui).

   "Conta principal" é o dinheiro dos lançamentos sem conta manual. As contas
   manuais (ex.: carteira) têm o saldo calculado no servidor. */
export const manualAccounts = (data: FinanceData) =>
  data.accounts.filter((a) => a.manual && a.currency === "BRL");

/**
 * Banco principal: recebe os lançamentos sem conta escolhida. O servidor marca
 * o primeiro banco criado e o usuário pode trocar. Sem nenhum, os lançamentos
 * sem conta ficam na "Conta principal".
 */
export function primaryAccount(data: FinanceData) {
  return manualAccounts(data).find((a) => a.main) ?? null;
}

/** Saldo mostrado da conta: o banco principal soma os lançamentos sem conta. */
export function accountBalance(data: FinanceData, account: { id: string; balance: number }, now = today()) {
  return primaryAccount(data)?.id === account.id ? account.balance + mainBalance(data, now) : account.balance;
}

/** Lançamentos ligados a cofrinhos: "in" guarda (sai da conta), "out" resgata. */
function piggyTxKinds(data: FinanceData) {
  const piggyTx = new Map<string, "in" | "out">();
  for (const p of itemsOf(data).piggies)
    for (const m of p.moves) if (m.txId && m.kind !== "yield") piggyTx.set(m.txId, m.kind);
  return piggyTx;
}

/** Quanto o lançamento soma (positivo) ou tira (negativo) do saldo da conta dele. */
function signedAmount(t: Transaction, piggyTx: Map<string, "in" | "out">) {
  if (t.kind === "income") return t.amount;
  if (t.kind === "expense") return -t.amount;
  if (t.flow === "in") return t.amount;
  if (t.flow === "out") return -t.amount;
  if (piggyTx.get(t.id) === "in") return -t.amount;
  if (piggyTx.get(t.id) === "out") return t.amount;
  return 0;
}

export function mainBalance(data: FinanceData, now = today()) {
  const manual = new Set(manualAccounts(data).map((a) => a.id));
  const piggyTx = piggyTxKinds(data);
  let total = 0;
  for (const t of data.transactions) {
    if (t.currency !== "BRL" || t.status !== "paid" || t.date > now) continue;
    if (t.accountId && manual.has(t.accountId)) continue;
    total += signedAmount(t, piggyTx);
  }
  return total;
}

/** Dinheiro em espécie: soma das contas manuais do tipo dinheiro (ex.: Carteira). */
export function cashOnHand(data: FinanceData) {
  return manualAccounts(data)
    .filter((a) => a.type === "CASH")
    .reduce((sum, a) => sum + accountBalance(data, a), 0);
}

/**
 * Extrato até hoje de uma conta manual, ou da Conta principal (accountId vazio).
 * O banco principal inclui os lançamentos sem conta. Mais recentes primeiro.
 */
export function accountStatement(data: FinanceData, accountId: string | null, limit = 40, now = today()) {
  const manual = new Set(manualAccounts(data).map((a) => a.id));
  const piggyTx = piggyTxKinds(data);
  const withUnassigned = !accountId || primaryAccount(data)?.id === accountId;
  return data.transactions
    .filter((t) => {
      if (t.currency !== "BRL" || t.date > now) return false;
      if (accountId && t.accountId === accountId) return true;
      return withUnassigned && !(t.accountId && manual.has(t.accountId));
    })
    .map((t) => ({ transaction: t, value: signedAmount(t, piggyTx) }))
    .filter((row) => row.value !== 0)
    .sort((a, b) => b.transaction.date.localeCompare(a.transaction.date))
    .slice(0, limit);
}

/** Conta principal + contas manuais (o dinheiro disponível, fora dos cofrinhos). */
export function cashBalance(data: FinanceData, now = today()) {
  return (
    mainBalance(data, now) +
    manualAccounts(data).reduce((sum, a) => sum + a.balance, 0)
  );
}

/* ---------- Cofrinhos ---------- */
/** Movimentos válidos: os ligados a lançamentos acompanham o lançamento (valor e data). */
export function piggyMoves(p: Piggy, data: FinanceData) {
  const tx = new Map(data.transactions.map((t) => [t.id, t]));
  return p.moves
    .filter((m) => !m.txId || tx.has(m.txId))
    .map((m) => {
      const t = m.txId ? tx.get(m.txId) : undefined;
      return t ? { ...m, amount: t.amount, date: t.date } : m;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
export function piggyStats(p: Piggy, data: FinanceData) {
  let bal = 0,
    net = 0,
    yld = 0;
  const moves = piggyMoves(p, data);
  for (const m of moves) {
    const v = m.kind === "out" ? -m.amount : m.amount;
    bal += v;
    if (m.kind === "yield") yld += m.amount;
    else net += v;
  }
  return { bal, net, yld, moves, last: moves[moves.length - 1] };
}
export const piggyTotal = (data: FinanceData) =>
  itemsOf(data).piggies.reduce((a, p) => a + piggyStats(p, data).bal, 0);

/* ---------- Orçamento ---------- */
export function budgetRows(data: FinanceData, from: string, to: string) {
  const budgets = itemsOf(data).budgets;
  const spent = new Map<string, number>();
  for (const t of data.transactions)
    if (t.kind === "expense" && t.currency === "BRL" && t.date >= from && t.date <= to)
      spent.set(t.category, (spent.get(t.category) || 0) + t.amount);
  return budgets
    .map((b) => {
      const used = spent.get(b.category) || 0;
      return { ...b, used, pct: b.amount ? (used / b.amount) * 100 : 0 };
    })
    .sort((a, b) => b.pct - a.pct);
}

export const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
export const monthTitle = (y: number, m: number) => `${MONTH_NAMES[m]} de ${y}`;
