/* =====================================================================
   Monevo: cálculo das dívidas (portado do Monevo 2). Valores em centavos.
   Premissas: juros simples = taxa × principal em aberto × tempo; compostos =
   taxa sobre (principal + juros em aberto). Taxa mensal usa mês de 30 dias.
   Multa % incide uma vez sobre cada parcela vencida e não paga; mora % a.m.
   (pro rata dia) incide sobre o valor em atraso. Pagamentos abatem primeiro
   multas/encargos, depois juros, depois principal.
   "previsto" = calculado pelas regras; "cobrado" = só os encargos lançados.
   ===================================================================== */
import { localDate, monthKey } from "./format";
import { shiftMonth } from "./analytics";
import type { Debt, DebtPlan } from "./types";

export const DEBT_TYPES = [
  "Cartão de crédito",
  "Empréstimo",
  "Financiamento",
  "Cheque especial",
  "Consignado",
  "Outros",
];
export const PAYMENT_METHODS = ["Pix", "Boleto", "Débito automático", "Transferência", "Dinheiro", "Cartão"];
export const STRATEGIES: DebtPlan["strategy"][] = ["Avalanche", "Bola de neve", "Prioridade"];

const rc = (x: number) => Math.round(x);
const pad = (n: number) => String(n).padStart(2, "0");
export const dayDiff = (a: string, b: string) =>
  Math.round(
    (new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 864e5,
  );
export const parcelDue = (d: Debt, k: number) =>
  `${shiftMonth(d.due.slice(0, 7), k)}-${pad(Math.min(Number(d.due.slice(8)), 28))}`;
/** Taxa mensal equivalente (%). */
export const monthlyEq = (d: Debt) =>
  d.ratePeriod === "Diária" ? (Math.pow(1 + d.rate / 100, 30) - 1) * 100 : d.rate;
export const fmtPct = (x: number) =>
  (+x).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Valor de referência da parcela (Price, se houver juros). */
export function instValue(d: Debt) {
  if (d.instValue > 0) return d.instValue;
  const n = d.installments || 1,
    r = monthlyEq(d) / 100;
  return n > 1
    ? rc(r > 0 ? (d.original * r) / (1 - Math.pow(1 + r, -n)) : d.original / n)
    : d.original;
}
function growth(d: Debt, P: number, I: number, t: number) {
  const r = d.rate / 100,
    n = d.ratePeriod === "Diária" ? t : t / 30;
  return d.interestType === "Simples"
    ? P * r * n
    : (P + I) * (Math.pow(1 + r, n) - 1);
}

export type Ledger = {
  P: number;
  I: number;
  M: number;
  bal: number;
  iv: number;
  n: number;
  paidTotal: number;
  paidP: number;
  paidI: number;
  paidM: number;
  accI: number;
  accM: number;
  excess: number;
  paidParcels: number;
  overdue: number;
  tl: { date: string; bal: number; label: string; ref?: string }[];
};

/** Linha do tempo da dívida até `asOf`: separa principal, juros e multas. */
export function ledger(
  d: Debt,
  asOf = localDate(),
  mode: "previsto" | "cobrado" = "previsto",
): Ledger {
  const n = d.installments || 1,
    iv = instValue(d),
    prev = mode === "previsto";
  let P = d.original,
    I = 0,
    M = 0,
    cur = d.start,
    dueN = 0;
  const L = {
    paidTotal: 0,
    paidP: 0,
    paidI: 0,
    paidM: 0,
    accI: 0,
    accM: 0,
    excess: 0,
    tl: [{ date: d.start, bal: P, label: "Contratação" }] as Ledger["tl"],
  };
  const grow = (to: string) => {
    const t = dayDiff(cur, to);
    if (t <= 0) return;
    cur = to;
    if (!prev) return;
    const g = rc(growth(d, P, I, t));
    I += g;
    L.accI += g;
    const od =
      dueN >= n ? P + I : Math.min(Math.max(dueN * iv - L.paidTotal, 0), P + I);
    if (d.lateRate && od > 0) {
      const m = rc((od * (d.lateRate / 100) * t) / 30);
      M += m;
      L.accM += m;
    }
  };
  type Ev =
    | { date: string; o: 1; p: Debt["payments"][number] }
    | { date: string; o: 0; c: Debt["charges"][number] }
    | { date: string; o: 2 };
  const ev: Ev[] = [
    ...(d.payments || [])
      .filter((p) => !p.voided && p.date <= asOf)
      .map((p) => ({ date: p.date, o: 1 as const, p })),
    ...(prev
      ? []
      : (d.charges || [])
          .filter((c) => !c.voided && c.date <= asOf)
          .map((c) => ({ date: c.date, o: 0 as const, c }))),
    ...Array.from({ length: n }, (_, k) => ({ date: parcelDue(d, k), o: 2 as const })).filter(
      (e) => e.date <= asOf,
    ),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.o - b.o);
  for (const e of ev) {
    grow(e.date);
    if (e.o === 1) {
      let a = e.p.amount;
      const m = Math.min(a, M);
      M -= m;
      a -= m;
      const i = Math.min(a, I);
      I -= i;
      a -= i;
      const p = Math.min(a, P);
      P -= p;
      a -= p;
      L.paidM += m;
      L.paidI += i;
      L.paidP += p;
      L.excess += a;
      L.paidTotal += e.p.amount;
      L.tl.push({ date: e.date, bal: P + I + M, label: "Pagamento", ref: e.p.id });
    } else if (e.o === 0) {
      if (e.c.kind === "Juros") {
        I += e.c.amount;
        L.accI += e.c.amount;
      } else {
        M += e.c.amount;
        L.accM += e.c.amount;
      }
      L.tl.push({ date: e.date, bal: P + I + M, label: "Encargo " + e.c.kind, ref: e.c.id });
    } else {
      dueN++;
      const short = Math.min(iv, Math.max(dueN * iv - L.paidTotal, 0));
      if (prev && d.fine && short > 0) {
        const f = rc((short * d.fine) / 100);
        M += f;
        L.accM += f;
        L.tl.push({ date: e.date, bal: P + I + M, label: `Multa da parcela ${dueN}` });
      }
    }
  }
  grow(asOf);
  const bal = P + I + M,
    paidParcels = Math.min(n, Math.floor(L.paidTotal / Math.max(iv, 1)));
  return {
    ...L,
    P,
    I,
    M,
    bal,
    iv,
    n,
    paidParcels,
    overdue: bal > 0 ? Math.max(dueN - paidParcels, dueN >= n ? 1 : 0) : 0,
  };
}
/** Saldo oficial: usa o "cobrado" se houver encargos lançados; senão o "previsto". */
export const fullLedger = (d: Debt, asOf?: string) =>
  ledger(d, asOf, d.charges?.some((c) => !c.voided) ? "cobrado" : "previsto");

export type DebtStatus = "quitada" | "atrasada" | "parcial" | "pendente" | "arquivada";
export const DEBT_STATUS_LABEL: Record<DebtStatus, string> = {
  quitada: "Quitada",
  atrasada: "Atrasada",
  parcial: "Parcialmente paga",
  pendente: "Pendente",
  arquivada: "Arquivada",
};
export function debtStatus(d: Debt, L = fullLedger(d)): DebtStatus {
  if (d.archived) return "arquivada";
  if (L.bal <= 0) return "quitada"; // pagamento parcial nunca quita
  if (L.overdue) return "atrasada";
  return L.paidTotal > 0 ? "parcial" : "pendente";
}
export const nextDue = (d: Debt, L: Ledger) =>
  L.bal > 0 ? parcelDue(d, Math.min(L.paidParcels, L.n - 1)) : null;
export function allDebts(debts: Debt[]) {
  return debts.map((d) => {
    const L = fullLedger(d);
    return { d, L, st: debtStatus(d, L), nd: nextDue(d, L) };
  });
}

/* ---------- Simulação e planejamento ---------- */
type Buckets = { P: number; I: number; M: number };
const left = (s: Buckets) => s.P + s.I + s.M;
/** Aplica pagamento a {P,I,M}: multas → juros → principal. Retorna o valor usado. */
function alloc(s: Buckets, a: number) {
  const used = Math.min(a, left(s));
  let r = used;
  for (const k of ["M", "I", "P"] as const) {
    const x = Math.min(r, s[k]);
    s[k] -= x;
    r -= x;
  }
  return used;
}
/** Projeta a quitação mês a mês (meses de 30 dias). */
export function simulate(d: Debt, monthly: number, extra: number, lump: number) {
  const L = fullLedger(d),
    s = { P: L.P, I: L.I, M: L.M };
  let paid = 0,
    intr = 0,
    m = 0;
  const bal = [left(s)];
  if (lump > 0) {
    paid += alloc(s, lump);
    bal[0] = left(s);
  }
  while (left(s) > 0 && m < 600) {
    const g = rc(growth(d, s.P, s.I, 30));
    s.I += g;
    intr += g;
    const used = alloc(s, monthly + extra);
    paid += used;
    m++;
    bal.push(left(s));
    if (used <= 0) {
      m = 600;
      break;
    }
  }
  return { months: left(s) > 0 ? null : m, paid, intr, bal };
}

type PlanItem = { d: Debt; L: Ledger; bal: number; iv: number; rate: number; pr: number };
const strategyOrder = (s: DebtPlan["strategy"]) =>
  s === "Avalanche"
    ? (a: PlanItem, b: PlanItem) => b.rate - a.rate
    : s === "Bola de neve"
      ? (a: PlanItem, b: PlanItem) => a.bal - b.bal
      : (a: PlanItem, b: PlanItem) => a.pr - b.pr || b.rate - a.rate;

export function planItems(debts: Debt[]): PlanItem[] {
  return allDebts(debts)
    .filter((x) => x.st !== "arquivada" && x.L.bal > 0)
    .map((x) => ({ d: x.d, L: x.L, bal: x.L.bal, iv: x.L.iv, rate: monthlyEq(x.d), pr: x.d.priority }));
}
/** Distribui a meta mensal: primeiro as parcelas mínimas, depois o excedente pela estratégia. */
export function planAlloc(items: PlanItem[], monthly: number, strat: DebtPlan["strategy"]) {
  const ord = [...items].sort(strategyOrder(strat)).map((x) => ({ ...x, min: 0, pay: 0, extra: 0 }));
  let rest = monthly;
  for (const x of ord) {
    x.min = Math.min(x.iv, x.bal);
    x.pay = Math.min(x.min, rest);
    rest -= x.pay;
  }
  for (const x of ord) {
    x.extra = Math.min(rest, x.bal - x.pay);
    x.pay += x.extra;
    rest -= x.extra;
  }
  return { ord, left: rest };
}
export function planMonths(items: PlanItem[], monthly: number, strat: DebtPlan["strategy"]) {
  const S = items.map((x) => ({ ...x, P: x.L.P, I: x.L.I, M: x.L.M }));
  let m = 0,
    intr = 0;
  while (S.some((s) => left(s) > 0) && m < 600) {
    m++;
    for (const s of S) {
      const g = rc(growth(s.d, s.P, s.I, 30));
      s.I += g;
      intr += g;
    }
    let rest = monthly;
    const open = S.filter((s) => left(s) > 0)
      .map((s) => Object.assign(s, { bal: left(s) }))
      .sort(strategyOrder(strat));
    for (const s of open) rest -= alloc(s, Math.min(s.iv, rest));
    for (const s of open) rest -= alloc(s, rest);
  }
  return { months: S.some((s) => left(s) > 0) ? null : m, intr };
}

/** Avisos: parcelas atrasadas, vencendo em 7 dias, juros altos e sem pagamento. */
export function debtAlerts(debts: Debt[], today = localDate()) {
  const out: { tone: "negative" | "warning"; text: string }[] = [];
  for (const { d, L, nd } of allDebts(debts)) {
    if (d.archived || L.bal <= 0) continue;
    if (L.overdue)
      out.push({ tone: "negative", text: `${d.institution} (${d.name}): ${L.overdue} parcela(s) em atraso` });
    else if (nd && dayDiff(today, nd) <= 7)
      out.push({ tone: "warning", text: `${d.institution} vence em ${Math.max(dayDiff(today, nd), 0)} dia(s)` });
    const acc = L.I + L.M;
    if (acc > 0.15 * L.P && acc > 0)
      out.push({ tone: "warning", text: `Juros em ${d.institution} já somam ${Math.round((acc / Math.max(L.P, 1)) * 100)}% do principal` });
  }
  return out;
}

/** Saldo devedor total no fim de cada um dos últimos 12 meses. */
export function debtHistory(debts: Debt[], today = localDate()) {
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(monthKey(), i - 11));
  return months.map((m) => {
    const [y, mo] = m.split("-").map(Number);
    let end = `${m}-${pad(new Date(y, mo, 0).getDate())}`;
    if (end > today) end = today;
    return {
      month: m,
      total: debts
        .filter((d) => !d.archived && d.start <= end)
        .reduce((a, d) => a + fullLedger(d, end).bal, 0),
    };
  });
}
