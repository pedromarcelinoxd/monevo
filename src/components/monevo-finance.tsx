"use client";
/* =====================================================================
   Monevo: telas financeiras portadas do Monevo 2 para o visual do Clara.
   Contas a pagar · Orçamento · Dívidas · Cofrinhos · Relatórios
   ===================================================================== */
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowsClockwise,
  ArrowsLeftRight,
  Bank,
  Check,
  ChartBar,
  ChartPieSlice,
  Clock,
  CreditCard,
  DownloadSimple,
  PencilSimple,
  Money,
  Plant,
  Plus,
  Receipt,
  Scales,
  Target,
  Trash,
  Wallet,
  Warning,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { FinanceSurface } from "@/components/ui/finance-surface";
import { ShellHeader } from "@/components/ui/surface";
import { StatCard } from "@/components/ui/stat-card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusPill } from "@/components/ui/status-pill";
import { ChartCard } from "@/components/ui/chart-card";
import { FieldSelect } from "@/components/ui/field-select";
import { MoneyInput } from "@/components/ui/money-input";
import { MotionSegmentedControl } from "./finance-motion";
import { Amount } from "./finance-views";
import { CategoryMark } from "./category-mark";
import { ConfirmDialog, ItemDialog, type FieldSpec, type FormValues } from "./monevo-form";
import type { FormState, Mutate } from "./finance-form";
import type { View } from "./finance-app";
import {
  periodDateBounds,
  periodLabel,
  shiftMonth,
  type AppPeriod,
} from "@/lib/analytics";
import { dateLabel, formatMoneyInput, localDate, money, monthKey, monthLabel, parseMoney } from "@/lib/format";
import {
  billState,
  budgetRows,
  cashBalance,
  dayDiff,
  accountStatement,
  accountBalance,
  cashOnHand,
  isBill,
  itemsOf,
  mainBalance,
  manualAccounts,
  piggyStats,
  primaryAccount,
  piggyTotal,
} from "@/lib/monevo";
import {
  allDebts,
  DEBT_STATUS_LABEL,
  DEBT_TYPES,
  debtAlerts,
  debtHistory,
  fmtPct,
  fullLedger,
  ledger,
  monthlyEq,
  PAYMENT_METHODS,
  planAlloc,
  planItems,
  planMonths,
  simulate,
  STRATEGIES,
  type DebtStatus,
} from "@/lib/debts";
import type { Account, Debt, DebtPlan, FinanceData, Piggy, Transaction } from "@/lib/types";

export type MonevoProps = {
  data: FinanceData;
  month: string;
  period: AppPeriod;
  openForm: (form: FormState) => void;
  mutate: Mutate;
  navigate: (view: View) => void;
};
type Dialog = ReactNode | null;
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));
const brl = (cents: number) => money(cents);
const record = (value: object) => value as Record<string, unknown>;

/** Atalho para gravar um registro dos módulos do Monevo. */
export function saveItem(mutate: Mutate, collection: string, body: Record<string, unknown>, id?: string, silent = false) {
  return mutate("items", { collection, ...body, ...(id ? { id } : {}) }, id ? "PATCH" : "POST", silent ? { silent: true } : undefined);
}
export function deleteItem(mutate: Mutate, collection: string, id: string) {
  return mutate("items", { collection, id }, "DELETE");
}

export function Section({
  icon,
  title,
  subtitle,
  aside,
  children,
  className,
}: {
  icon?: React.ComponentProps<typeof ShellHeader>["icon"];
  title: ReactNode;
  subtitle?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <FinanceSurface
      render={<section />}
      className={`finance-card monevo-section ${className || ""}`}
      header={<ShellHeader as="h2" icon={icon} title={title} subtitle={subtitle} aside={aside} />}
    >
      {children}
    </FinanceSurface>
  );
}
/** Marca da categoria com a cor e a imagem escolhidas pelo usuário. */
export function CatMark({ name, data, size = 28 }: { name: string; data: FinanceData; size?: number }) {
  const c = data.categories.find((x) => x.name === name);
  return <CategoryMark name={name} size={size} color={c?.color} imageSlug={c ? c.imageSlug : undefined} />;
}
export function EmptyNote({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="monevo-empty">
      <strong>{title}</strong>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}

/* =====================================================================
   CONTAS A PAGAR E A RECEBER
   ===================================================================== */
export function BillsView({ data, mutate, openForm }: MonevoProps) {
  const [tab, setTab] = useState("pagar");
  const now = localDate();
  const bills = data.transactions.filter(isBill);
  const pay = bills.filter((t) => t.kind === "expense"),
    receive = bills.filter((t) => t.kind === "income");
  const sum = (list: Transaction[]) => list.reduce((a, t) => a + t.amount, 0);
  const late = pay.filter((t) => billState(t, now) === "vencida"),
    soon = pay.filter((t) => billState(t, now) === "proxima");
  const list = (tab === "pagar" ? pay : tab === "receber" ? receive : bills).sort((a, b) => a.date.localeCompare(b.date));
  const groups: [string, Transaction[]][] = [
    ["Vencidas", list.filter((t) => billState(t, now) === "vencida")],
    ["Próximos 7 dias", list.filter((t) => billState(t, now) === "proxima")],
    ["Mais adiante", list.filter((t) => billState(t, now) === "aberta")],
  ];
  async function settle(t: Transaction) {
    await mutate(
      "transactions",
      { id: t.id, description: t.description, amount: t.amount, kind: t.kind, date: t.date, status: "paid", category: t.category, accountId: t.accountId },
      "PATCH",
      { silent: true },
    );
    toast.success(t.kind === "income" ? "Recebimento confirmado." : "Conta paga.");
  }
  return (
    <>
      <div className="summary-grid">
        <StatCard label="Vencidas" value={<Amount value={sum(late)} />} icon={Warning} tone={late.length ? "negative" : undefined} hint={`${late.length} conta(s)`} />
        <StatCard label="Vencem em 7 dias" value={<Amount value={sum(soon)} />} icon={Clock} hint={`${soon.length} conta(s)`} />
        <StatCard label="A receber" value={<Amount value={sum(receive)} />} icon={ArrowDownLeft} hint={`${receive.length} lançamento(s) pendente(s)`} />
      </div>
      <Section
        icon={Receipt}
        title="Contas em aberto"
        subtitle="Lançamentos pendentes. A data do lançamento é o vencimento."
        aside={
          <Button className="add-button" onClick={() => openForm({ resource: "transactions", kind: "expense", record: { status: "pending", date: now } })}>
            <Plus size={17} /> Nova conta
          </Button>
        }
      >
        <div className="monevo-toolbar">
          <MotionSegmentedControl
            label="Mostrar"
            value={tab}
            onChange={setTab}
            options={[
              ["pagar", `A pagar (${pay.length})`],
              ["receber", `A receber (${receive.length})`],
              ["tudo", "Tudo"],
            ]}
          />
        </div>
        {list.length ? (
          groups
            .filter(([, rows]) => rows.length)
            .map(([title, rows]) => (
              <div key={title} className="monevo-group">
                <h3 className="monevo-group-title">
                  {title} <span>{brl(sum(rows))}</span>
                </h3>
                <ul className="monevo-list">
                  {rows.map((t) => {
                    const st = billState(t, now),
                      d = dayDiff(now, t.date);
                    return (
                      <li key={t.id} className="monevo-row">
                        <CatMark name={t.category} data={data} size={34} />
                        <button className="monevo-row-main" onClick={() => openForm({ resource: "transactions", record: record(t) })}>
                          <strong>{t.description}</strong>
                          <small>
                            {t.category} · {t.kind === "income" ? "receber" : "pagar"} em {dateLabel(t.date)}
                          </small>
                        </button>
                        <StatusPill tone={st === "vencida" ? "negative" : st === "proxima" ? "warning" : "neutral"} size="sm">
                          {st === "vencida" ? `Atrasada ${-d} ${-d === 1 ? "dia" : "dias"}` : d === 0 ? "Vence hoje" : `Em ${d} ${d === 1 ? "dia" : "dias"}`}
                        </StatusPill>
                        <Amount value={t.amount} className={t.kind === "income" ? "positive" : ""} />
                        <Button size="sm" variant="outline" onClick={() => settle(t)}>
                          <Check size={14} /> {t.kind === "income" ? "Recebido" : "Pagar"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
        ) : (
          <EmptyNote
            title="Nada em aberto"
            text="Lançamentos marcados como pendentes aparecem aqui até serem pagos. Recorrências que você cadastrar geram as contas de cada mês sozinhas."
          />
        )}
      </Section>
    </>
  );
}

/* =====================================================================
   ORÇAMENTO
   ===================================================================== */
export function BudgetView({ data, mutate, period, navigate }: MonevoProps) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const bounds = periodDateBounds(period) || { from: "0000-01-01", to: "9999-12-31" };
  const rows = budgetRows(data, bounds.from, bounds.to);
  const budgets = itemsOf(data).budgets;
  // Meses no período: o teto é mensal
  const months = Math.max(1, (Number(bounds.to.slice(0, 4)) - Number(bounds.from.slice(0, 4))) * 12 + Number(bounds.to.slice(5, 7)) - Number(bounds.from.slice(5, 7)) + 1);
  const scaled = rows.map((r) => ({ ...r, limit: r.amount * (period.mode === "all" ? 1 : months), pct: r.amount ? (r.used / (r.amount * (period.mode === "all" ? 1 : months))) * 100 : 0 }));
  const total = scaled.reduce((a, r) => a + r.limit, 0),
    used = scaled.reduce((a, r) => a + r.used, 0),
    over = scaled.filter((r) => r.pct > 100);
  // Categorias com gasto e sem teto: sugere a média dos últimos 3 meses
  const suggestions = useMemo(() => {
    const from = `${shiftMonth(monthKey(), -3)}-01`,
      to = `${shiftMonth(monthKey(), -1)}-31`;
    const by = new Map<string, number>();
    for (const t of data.transactions)
      if (t.kind === "expense" && t.currency === "BRL" && t.date >= from && t.date <= to) by.set(t.category, (by.get(t.category) || 0) + t.amount);
    return [...by.entries()]
      .filter(([c]) => !budgets.some((b) => b.category === c))
      .map(([category, v]) => ({ category, avg: Math.round(v / 3 / 100) * 100 }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 6);
  }, [data.transactions, budgets]);
  const expenseCats = [...new Set([...data.categories.map((c) => c.name), ...data.transactions.filter((t) => t.kind === "expense").map((t) => t.category)])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const edit = (b?: { id: string; category: string; amount: number }, preset?: { category: string; amount: number }) =>
    setDialog(
      <ItemDialog
        title={b ? "Editar teto" : "Novo teto de gastos"}
        description="Limite mensal para a categoria. Quando passar de 80%, o Monevo avisa."
        fields={[
          { name: "category", label: "Categoria", type: "select", options: b ? [b.category] : expenseCats.filter((c) => !budgets.some((x) => x.category === c)) },
          { name: "amount", label: "Teto por mês (R$)", type: "money", required: true },
        ]}
        initial={b || preset || {}}
        onSubmit={(v) => saveItem(mutate, "budgets", v, b?.id)}
        onDelete={b ? () => deleteItem(mutate, "budgets", b.id) : undefined}
        onClose={() => setDialog(null)}
      />,
    );
  return (
    <>
      <div className="summary-grid">
        <StatCard label={`Orçado · ${periodLabel(period)}`} value={<Amount value={total} />} icon={ChartPieSlice} />
        <StatCard label="Gasto nas categorias" value={<Amount value={used} />} icon={ArrowUpRight} hint={total ? `${Math.round((used / total) * 100)}% do orçado` : undefined} />
        <StatCard label="Categorias estouradas" value={String(over.length)} icon={Warning} tone={over.length ? "negative" : undefined} hint={over.map((r) => r.category).join(", ") || "Nenhuma"} />
      </div>
      <Section
        icon={Target}
        title="Tetos por categoria"
        subtitle={period.mode === "month" ? "Gasto do mês contra o teto mensal" : `Teto mensal × ${months} meses do período`}
        aside={
          <Button className="add-button" onClick={() => edit()}>
            <Plus size={17} /> Novo teto
          </Button>
        }
      >
        {scaled.length ? (
          <ul className="monevo-budget">
            {scaled.map((r) => (
              <li key={r.id}>
                <button className="monevo-budget-row" onClick={() => edit(r)}>
                  <CatMark name={r.category} data={data} size={30} />
                  <span className="monevo-budget-name">{r.category}</span>
                  <span className="monevo-budget-values">
                    <Amount value={r.used} /> <small>de {brl(r.limit)}</small>
                  </span>
                  <StatusPill size="sm" tone={r.pct > 100 ? "negative" : r.pct >= 80 ? "warning" : "positive"}>
                    {r.pct.toFixed(0)}%
                  </StatusPill>
                </button>
                <ProgressBar value={Math.min(r.pct, 100)} tone={r.pct > 100 ? "negative" : r.pct >= 80 ? "warning" : "positive"} label={`Orçamento de ${r.category}`} size="sm" />
                <small className="monevo-budget-left">
                  {r.used > r.limit ? `Passou ${brl(r.used - r.limit)} do teto` : `Ainda pode gastar ${brl(r.limit - r.used)}`}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote title="Nenhum teto definido" text="Defina quanto quer gastar por mês em cada categoria para acompanhar o orçamento." />
        )}
      </Section>
      {suggestions.length ? (
        <Section icon={ChartBar} title="Sugestões" subtitle="Categorias com gastos nos últimos 3 meses e sem teto (média mensal)">
          <ul className="monevo-list">
            {suggestions.map((s) => (
              <li key={s.category} className="monevo-row">
                <CatMark name={s.category} data={data} size={30} />
                <div className="monevo-row-main">
                  <strong>{s.category}</strong>
                  <small>Média de {brl(s.avg)} por mês</small>
                </div>
                <Button size="sm" variant="outline" onClick={() => edit(undefined, { category: s.category, amount: s.avg })}>
                  Definir teto
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <p className="view-footnote">
        Para planejar o mês inteiro (renda, quanto guardar e limite de gastos), use o planejamento na{" "}
        <button className="text-link" onClick={() => navigate("dashboard")}>
          Visão geral
        </button>
        .
      </p>
      {dialog}
    </>
  );
}

/* =====================================================================
   DÍVIDAS
   ===================================================================== */
const STATUS_TONE: Record<DebtStatus, "positive" | "negative" | "warning" | "neutral"> = {
  quitada: "positive",
  atrasada: "negative",
  parcial: "warning",
  pendente: "neutral",
  arquivada: "neutral",
};
export function DebtsView({ data, mutate }: MonevoProps) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [showArchived, setShowArchived] = useState(false);
  const items = itemsOf(data);
  const debts = items.debts;
  const plan: DebtPlan = items.debtPlan[0] || { id: "", monthly: 0, strategy: "Avalanche" };
  const all = allDebts(debts),
    act = all.filter((x) => x.st !== "arquivada");
  const S = (f: (x: (typeof all)[number]) => number) => act.reduce((a, x) => a + f(x), 0);
  const accrued = S((x) => {
    const p = ledger(x.d);
    return p.accI + p.accM;
  });
  const alerts = debtAlerts(debts);
  const close = () => setDialog(null);
  const save = (d: Debt, patch: Partial<Debt>) => saveItem(mutate, "debts", patch, d.id);

  const editDebt = (d?: Debt) => {
    const cur: Partial<Debt> = d || { type: DEBT_TYPES[0], ratePeriod: "Mensal", interestType: "Composto", fine: 2, lateRate: 1, priority: 3, installments: 1, start: localDate(), due: localDate() };
    const fields: FieldSpec[] = [
      { name: "institution", label: "Banco / instituição", type: "text", required: true, half: true },
      { name: "name", label: "Descrição", type: "text", required: true, half: true },
      { name: "type", label: "Tipo de dívida", type: "select", options: DEBT_TYPES, half: true },
      { name: "original", label: "Valor original (R$)", type: "money", required: true, half: true },
      { name: "start", label: "Data de contratação", type: "date", required: true, half: true },
      { name: "due", label: "1º vencimento", type: "date", required: true, half: true, check: (v, all) => (v < all.start ? "O 1º vencimento é anterior à contratação." : "") },
      { name: "installments", label: "Nº de parcelas", type: "number", required: true, min: 1, max: 600, step: 1, half: true },
      { name: "instValue", label: "Valor da parcela (opcional)", type: "money", zero: true, half: true },
      { name: "rate", label: "Taxa de juros (%)", type: "number", min: 0, half: true },
      { name: "ratePeriod", label: "Período da taxa", type: "select", options: ["Mensal", "Diária"], half: true },
      { name: "interestType", label: "Tipo de juros", type: "select", options: ["Composto", "Simples"], half: true },
      { name: "priority", label: "Prioridade (1 = mais urgente)", type: "select", options: ["1", "2", "3", "4", "5"], half: true },
      { name: "fine", label: "Multa por atraso (%)", type: "number", min: 0, half: true },
      { name: "lateRate", label: "Juros de mora (% a.m.)", type: "number", min: 0, half: true },
    ];
    setDialog(
      <ItemDialog
        title={d ? "Editar dívida" : "Nova dívida"}
        description={d ? "Pagamentos e encargos já lançados são mantidos." : "O saldo é atualizado com juros, multa e mora a cada dia."}
        fields={fields}
        initial={{ ...cur, priority: String(cur.priority ?? 3) }}
        onSubmit={async (v) => {
          const body = { ...v, priority: Number(v.priority), installments: Math.max(1, Math.round(Number(v.installments))) };
          if (d) {
            const changed = Object.keys(body).filter((k) => String((d as Record<string, unknown>)[k] ?? "") !== String(body[k as keyof typeof body] ?? ""));
            await save(d, { ...body, audit: changed.length ? [...d.audit, { date: localDate(), text: `Editado: ${changed.join(", ")}` }] : d.audit } as Partial<Debt>);
          } else await saveItem(mutate, "debts", { ...body, payments: [], charges: [], audit: [{ date: localDate(), text: "Dívida cadastrada" }] });
        }}
        onDelete={d && !d.payments.length && !d.charges.length ? () => deleteItem(mutate, "debts", d.id) : undefined}
        onClose={close}
      />,
    );
  };
  const addPayment = (d: Debt) => {
    const L = fullLedger(d);
    setDialog(
      <ItemDialog
        title={`Pagamento · ${d.institution}`}
        description={`Saldo atualizado: ${brl(L.bal)}. Parcela de referência: ${brl(L.iv)}.`}
        fields={[
          { name: "amount", label: "Valor pago (R$)", type: "money", required: true, half: true },
          { name: "date", label: "Data do pagamento", type: "date", required: true, half: true, check: (v) => (v > localDate() ? "A data não pode ser futura." : v < d.start ? "Anterior à contratação da dívida." : "") },
          { name: "method", label: "Forma de pagamento", type: "select", options: PAYMENT_METHODS, half: true },
          { name: "note", label: "Observação (opcional)", type: "text", half: true },
        ]}
        initial={{ date: localDate(), amount: Math.min(L.iv, L.bal) }}
        submitLabel="Registrar pagamento"
        onSubmit={async (v) => {
          const payments = [...d.payments, { id: uid(), date: String(v.date), amount: Number(v.amount), method: String(v.method), note: String(v.note || "") }];
          await save(d, { payments });
          const after = fullLedger({ ...d, payments });
          toast.success(after.bal <= 0 ? `Dívida “${d.name}” quitada!` : `Saldo restante: ${brl(after.bal)}`);
        }}
        onClose={close}
      />,
    );
  };
  const addCharge = (d: Debt) =>
    setDialog(
      <ItemDialog
        title="Encargo cobrado pela instituição"
        description="Com encargos lançados, o saldo oficial passa a usar o valor cobrado em vez do previsto."
        fields={[
          { name: "kind", label: "Tipo", type: "select", options: ["Juros", "Multa/encargos"], half: true },
          { name: "amount", label: "Valor cobrado (R$)", type: "money", required: true, half: true },
          { name: "date", label: "Data da cobrança", type: "date", required: true, half: true },
          { name: "note", label: "Observação (opcional)", type: "text", half: true },
        ]}
        initial={{ date: localDate() }}
        onSubmit={(v) =>
          save(d, {
            charges: [...d.charges, { id: uid(), kind: v.kind as "Juros", amount: Number(v.amount), date: String(v.date), note: String(v.note || "") }],
            audit: [...d.audit, { date: localDate(), text: `Lançado encargo cobrado: ${v.kind} ${brl(Number(v.amount))}` }],
          })
        }
        onClose={close}
      />,
    );
  const showHistory = (d: Debt) => setDialog(<DebtHistory debt={d} onVoid={(kind, rid) => {
    const list = d[kind].map((r) => (r.id === rid ? { ...r, voided: true, voidedAt: localDate() } : r));
    const r = d[kind].find((x) => x.id === rid);
    return save(d, { [kind]: list, audit: [...d.audit, { date: localDate(), text: `Estornado ${kind === "payments" ? "pagamento" : "encargo"} de ${brl(r?.amount || 0)}` }] } as Partial<Debt>);
  }} onClose={close} />);
  const toggleArchive = (d: Debt) =>
    setDialog(
      <ConfirmDialog
        title={d.archived ? "Reativar dívida?" : "Arquivar dívida?"}
        message={d.archived ? "Ela volta para a lista e para o plano." : "O histórico é mantido, mas ela sai dos totais e do plano."}
        confirmLabel={d.archived ? "Reativar" : "Arquivar"}
        onConfirm={() => save(d, { archived: !d.archived, audit: [...d.audit, { date: localDate(), text: d.archived ? "Reativada" : "Arquivada" }] })}
        onClose={close}
      />,
    );

  // Plano de quitação
  const pItems = planItems(debts);
  const { ord } = planAlloc(pItems, plan.monthly, plan.strategy);
  const minTotal = pItems.reduce((a, x) => a + Math.min(x.iv, x.bal), 0);
  const top = Math.max(0, ...pItems.map((x) => x.rate));
  const projection = plan.monthly > 0 && pItems.length ? planMonths(pItems, plan.monthly, plan.strategy) : null;
  const paidMonth = debts.reduce((a, d) => a + d.payments.filter((p) => !p.voided && p.date.startsWith(monthKey())).reduce((s, p) => s + p.amount, 0), 0);
  const [planMonthly, setPlanMonthly] = useState(plan.monthly ? formatMoneyInput(plan.monthly) : "");
  const savePlan = (patch: Partial<DebtPlan>) => saveItem(mutate, "debtPlan", { monthly: plan.monthly, strategy: plan.strategy, ...patch }, plan.id || undefined, true);

  const history = debtHistory(debts);
  const shown = all.filter((x) => (showArchived ? true : x.st !== "arquivada")).sort((a, b) => b.L.bal - a.L.bal);
  return (
    <>
      {debts.length ? (
        <div className="summary-grid">
          <StatCard label="Saldo devedor atualizado" value={<Amount value={S((x) => x.L.bal)} />} icon={Scales} tone="negative" hint={`Original ${brl(S((x) => x.d.original))}`} />
          <StatCard label="Total já pago" value={<Amount value={S((x) => x.L.paidTotal)} />} icon={Check} hint={`Neste mês: ${brl(paidMonth)}`} />
          <StatCard label="Juros e multas acumulados" value={<Amount value={accrued} />} icon={Warning} hint={`${S((x) => x.L.overdue)} parcela(s) vencida(s)`} />
        </div>
      ) : null}
      {alerts.length ? (
        <ul className="monevo-alerts">
          {alerts.map((a, i) => (
            <li key={i} className={a.tone}>
              <Warning size={15} /> {a.text}
            </li>
          ))}
        </ul>
      ) : null}
      <Section
        icon={CreditCard}
        title="Suas dívidas"
        subtitle="Saldo com juros, multa e mora calculados até hoje"
        aside={
          <>
            {all.some((x) => x.st === "arquivada") && (
              <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
                {showArchived ? "Ocultar arquivadas" : "Ver arquivadas"}
              </Button>
            )}
            <Button className="add-button" onClick={() => editDebt()}>
              <Plus size={17} /> Nova dívida
            </Button>
          </>
        }
      >
        {shown.length ? (
          <ul className="monevo-list">
            {shown.map(({ d, L, st, nd }) => (
              <li key={d.id} className={`monevo-row monevo-debt ${st}`}>
                <button className="monevo-row-main" onClick={() => showHistory(d)}>
                  <strong>
                    {d.institution} <span className="muted">· {d.name}</span>
                  </strong>
                  <small>
                    {d.type} · {fmtPct(d.rate)}% {d.ratePeriod === "Diária" ? "a.d." : "a.m."} ({d.interestType.toLowerCase()}) · {L.paidParcels}/{L.n} parcelas
                    {nd ? ` · próximo vencimento ${dateLabel(nd)}` : ""}
                  </small>
                </button>
                {top > 0 && monthlyEq(d) >= top - 1e-9 && L.bal > 0 && st !== "arquivada" ? (
                  <StatusPill size="sm" tone="negative">
                    Juros mais altos
                  </StatusPill>
                ) : null}
                <StatusPill size="sm" tone={STATUS_TONE[st]}>
                  {DEBT_STATUS_LABEL[st]}
                </StatusPill>
                <span className="monevo-num">
                  <Amount value={L.bal} />
                  <small>de {brl(d.original)}</small>
                </span>
                <span className="monevo-actions">
                  {L.bal > 0 && st !== "arquivada" ? (
                    <>
                      <Button size="sm" onClick={() => addPayment(d)}>
                        Pagar
                      </Button>
                      <Button size="icon-sm" variant="ghost" aria-label="Lançar encargo cobrado" title="Lançar encargo cobrado" onClick={() => addCharge(d)}>
                        <Plus size={15} />
                      </Button>
                    </>
                  ) : null}
                  <Button size="icon-sm" variant="ghost" aria-label="Editar dívida" title="Editar" onClick={() => editDebt(d)}>
                    <PencilSimple size={15} />
                  </Button>
                  {d.payments.length || d.charges.length ? (
                    <Button size="icon-sm" variant="ghost" aria-label={d.archived ? "Reativar" : "Arquivar"} title={d.archived ? "Reativar" : "Arquivar"} onClick={() => toggleArchive(d)}>
                      <DownloadSimple size={15} />
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote
            title="Nenhuma dívida cadastrada"
            text="Cadastre empréstimos, financiamentos e cartões para ver o saldo atualizado com juros e montar um plano de quitação."
          />
        )}
      </Section>
      {pItems.length ? (
        <>
          <Section icon={Target} title="Plano de quitação" subtitle="Quanto pagar por mês e em que ordem">
            <div className="monevo-plan-form">
              <label>
                <span>Meta mensal para dívidas</span>
                <MoneyInput
                  aria-label="Meta mensal para dívidas"
                  defaultValue={planMonthly}
                  placeholder="0,00"
                  onChange={(e) => setPlanMonthly(e.target.value)}
                  onBlur={() => {
                    const v = parseMoney(planMonthly || "0");
                    if (Number.isSafeInteger(v) && v !== plan.monthly) void savePlan({ monthly: v });
                  }}
                />
              </label>
              <label>
                <span>Estratégia</span>
                <FieldSelect
                  aria-label="Estratégia"
                  value={plan.strategy}
                  onValueChange={(v) => void savePlan({ strategy: v as DebtPlan["strategy"] })}
                  options={STRATEGIES.map((s) => ({
                    value: s,
                    label: s === "Avalanche" ? "Avalanche (juros mais altos primeiro)" : s === "Bola de neve" ? "Bola de neve (menor saldo primeiro)" : "Por prioridade",
                  }))}
                />
              </label>
            </div>
            {plan.monthly > 0 ? (
              <>
                <ProgressBar value={plan.monthly ? Math.min((paidMonth / plan.monthly) * 100, 100) : 0} tone="positive" label="Meta do mês" />
                <p className="monevo-hint">
                  Pago neste mês: {brl(paidMonth)} de {brl(plan.monthly)}.{" "}
                  {plan.monthly < minTotal ? `Atenção: a meta é menor que a soma das parcelas mínimas (${brl(minTotal)}). ` : ""}
                  {projection
                    ? projection.months
                      ? `Projeção: quitar tudo em ${projection.months} mês(es), com ${brl(projection.intr)} de juros futuros.`
                      : "Com essa meta as dívidas não são quitadas: os juros superam os pagamentos."
                    : ""}
                </p>
                <div className="monevo-table-wrap">
                  <table className="monevo-table">
                    <thead>
                      <tr>
                        <th>Ordem</th>
                        <th>Dívida</th>
                        <th className="num">Parcela mínima</th>
                        <th className="num">Extra sugerido</th>
                        <th className="num">Total no mês</th>
                        <th className="num">Taxa a.m.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ord.map((x, i) => (
                        <tr key={x.d.id}>
                          <td>{i + 1}º</td>
                          <td>
                            {x.d.institution} <span className="muted">{x.d.name}</span>
                          </td>
                          <td className="num">{brl(x.min)}</td>
                          <td className="num">{brl(x.extra)}</td>
                          <td className="num">
                            <strong>{brl(x.pay)}</strong>
                          </td>
                          <td className="num">{fmtPct(x.rate)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="monevo-hint">Defina uma meta mensal para ver a ordem de pagamento e a projeção de quitação.</p>
            )}
          </Section>
          <DebtSimulator debts={pItems.map((x) => x.d)} />
          <ChartCard
            type="area"
            title="Saldo devedor"
            subtitle="Fim de cada mês, últimos 12 meses"
            data={{ labels: history.map((h) => monthLabel(h.month)), series: [{ id: "debt", label: "Saldo devedor", values: history.map((h) => h.total / 100), color: "var(--negative)" }] }}
            format={(v) => money(Math.round(v * 100))}
            sensitive
          />
        </>
      ) : null}
      {dialog}
    </>
  );
}

function DebtHistory({ debt: d, onVoid, onClose }: { debt: Debt; onVoid: (kind: "payments" | "charges", id: string) => Promise<unknown>; onClose: () => void }) {
  const Lp = ledger(d),
    hasC = d.charges.some((c) => !c.voided),
    Lc = hasC ? ledger(d, localDate(), "cobrado") : null,
    Lm = fullLedger(d);
  const after = Object.fromEntries(Lm.tl.filter((t) => t.ref).map((t) => [t.ref, t.bal]));
  const c2 = (f: (l: typeof Lp) => number) => (Lc ? brl(f(Lc)) : "—");
  const moves = [
    ...d.payments.map((p) => ({ date: p.date, kind: "Pagamento", det: `${p.method}${p.note ? " · " + p.note : ""}`, v: p.amount, id: p.id, voided: p.voided, k: "payments" as const })),
    ...d.charges.map((c) => ({ date: c.date, kind: "Encargo " + c.kind, det: c.note || "Cobrado pela instituição", v: c.amount, id: c.id, voided: c.voided, k: "charges" as const })),
    ...d.audit.map((a, i) => ({ date: a.date, kind: "Registro", det: a.text, v: null as number | null, id: "a" + i, voided: false, k: null })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <ItemDialog
      title={`${d.institution} · ${d.name}`}
      description={`Juros ${d.interestType.toLowerCase()}s de ${fmtPct(d.rate)}% ${d.ratePeriod === "Diária" ? "ao dia" : "ao mês"}; multa de ${fmtPct(d.fine)}% por parcela vencida; mora de ${fmtPct(d.lateRate)}% a.m.; pagamentos abatem multas, depois juros, depois principal. ${hasC ? "O saldo oficial usa os encargos cobrados que você lançou." : "Sem encargos lançados, o saldo oficial usa o previsto."}`}
      fields={[]}
      submitLabel="Fechar"
      onSubmit={() => undefined}
      onClose={onClose}
      extra={
        <div className="monevo-history">
          <table className="monevo-table">
            <thead>
              <tr>
                <th />
                <th className="num">Previsto</th>
                <th className="num">Cobrado</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Principal em aberto</td><td className="num">{brl(Lp.P)}</td><td className="num">{c2((l) => l.P)}</td></tr>
              <tr><td>Juros em aberto</td><td className="num">{brl(Lp.I)}</td><td className="num">{c2((l) => l.I)}</td></tr>
              <tr><td>Multas e encargos</td><td className="num">{brl(Lp.M)}</td><td className="num">{c2((l) => l.M)}</td></tr>
              <tr><th>Saldo atualizado</th><th className="num">{brl(Lp.bal)}</th><th className="num">{c2((l) => l.bal)}</th></tr>
            </tbody>
          </table>
          <p className="monevo-hint">
            Total pago: {brl(Lm.paidTotal)} (principal {brl(Lm.paidP)} · juros {brl(Lm.paidI)} · multas {brl(Lm.paidM)})
          </p>
          <h4>Movimentos</h4>
          <ul className="monevo-moves">
            {moves.map((m) => (
              <li key={m.k + m.id} className={m.voided ? "voided" : ""}>
                <small>{dateLabel(m.date, { year: true })}</small>
                <span>
                  <strong>{m.kind}</strong> {m.voided ? <em>(estornado)</em> : null}
                  <small>{m.det}</small>
                </span>
                <span className="monevo-num">
                  {m.v != null ? brl(m.v) : ""}
                  {after[m.id] != null ? <small>saldo {brl(after[m.id])}</small> : null}
                </span>
                {m.k && !m.voided ? (
                  <Button size="xs" variant="ghost" onClick={() => onVoid(m.k!, m.id)}>
                    Estornar
                  </Button>
                ) : <span />}
              </li>
            ))}
          </ul>
        </div>
      }
    />
  );
}

function DebtSimulator({ debts }: { debts: Debt[] }) {
  const [id, setId] = useState(debts[0]?.id || "");
  const d = debts.find((x) => x.id === id) || debts[0];
  const L = d ? fullLedger(d) : null;
  const [rows, setRows] = useState<{ debtId: string; v: [number, number, number][] } | null>(null);
  if (!d || !L) return null;
  const scen = rows?.debtId === d.id ? rows.v : ([[L.iv, 0, 0], [L.iv, Math.round(L.iv * 0.5), 0], [L.iv, 0, Math.round(L.bal * 0.2)]] as [number, number, number][]);
  const names = ["Parcela atual", "Com extra mensal", "Antecipação única"];
  const res = scen.map(([m, x, l]) => simulate(d, m, x, l));
  const len = Math.min(Math.max(...res.map((r) => r.bal.length)), 121);
  const set = (i: number, j: number, cents: number) => {
    const next = scen.map((r) => [...r]) as [number, number, number][];
    next[i][j] = Math.max(0, cents);
    setRows({ debtId: d.id, v: next });
  };
  return (
    <Section
      icon={ChartBar}
      title="Simulador de quitação"
      subtitle="Compare cenários para uma dívida (meses de 30 dias, sem novos atrasos)"
      aside={
        <FieldSelect
          aria-label="Dívida simulada"
          value={d.id}
          onValueChange={setId}
          options={debts.map((x) => ({ value: x.id, label: `${x.institution} · ${x.name}` }))}
        />
      }
    >
      <div className="monevo-table-wrap">
        <table className="monevo-table">
          <thead>
            <tr>
              <th>Cenário</th>
              <th>Mensal</th>
              <th>Extra mensal</th>
              <th>Pagamento único agora</th>
              <th className="num">Meses</th>
              <th className="num">Juros futuros</th>
              <th className="num">Economia</th>
            </tr>
          </thead>
          <tbody>
            {scen.map((r, i) => (
              <tr key={i}>
                <td>{names[i]}</td>
                {r.map((v, j) => (
                  <td key={j}>
                    <MoneyInput
                      key={`${d.id}-${i}-${j}`}
                      aria-label={`${names[i]}: ${["mensal", "extra", "único"][j]}`}
                      defaultValue={formatMoneyInput(v)}
                      className="monevo-cell-input"
                      onBlur={(e) => {
                        const c = parseMoney(e.target.value || "0");
                        if (Number.isSafeInteger(c)) set(i, j, c);
                      }}
                    />
                  </td>
                ))}
                <td className="num">{res[i].months ?? "Não quita"}</td>
                <td className="num">{brl(res[i].intr)}</td>
                <td className="num">{i && res[0].months != null && res[i].months != null ? brl(Math.max(0, res[0].paid - res[i].paid)) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ChartCard
        type="line"
        embedded
        title="Saldo devedor projetado"
        data={{
          labels: Array.from({ length: len }, (_, i) => `Mês ${i}`),
          series: res.map((r, i) => ({ id: "s" + i, label: names[i], values: Array.from({ length: len }, (_, k) => (r.bal[k] ?? 0) / 100) })),
        }}
        format={(v) => money(Math.round(v * 100))}
        legend
        sensitive
      />
    </Section>
  );
}

/* =====================================================================
   COFRINHOS (dentro de Investimentos)
   ===================================================================== */
const PG_CATEGORY = "Cofrinho";
export function PiggiesSection({ data, mutate }: MonevoProps) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const piggies = itemsOf(data).piggies;
  const close = () => setDialog(null);
  const total = piggyTotal(data);
  const ensureCategory = async () => {
    if (!data.categories.some((c) => c.name === PG_CATEGORY))
      await mutate("categories", { name: PG_CATEGORY, color: "#16a34a", imageSlug: null }, "POST", { silent: true }).catch(() => undefined);
  };
  /** Cria a transferência ligada ao movimento (o dinheiro sai ou volta para o saldo). */
  const linkTx = async (p: Piggy, kind: "in" | "out", amount: number, date: string) => {
    await ensureCategory();
    const res = await mutate(
      "transactions",
      { description: `${kind === "in" ? "Guardado em" : "Resgate de"} ${p.name}`, amount, kind: "transfer", date, status: "paid", category: PG_CATEGORY, accountId: null },
      "POST",
      { silent: true },
    );
    return res && typeof res === "object" ? res.id : undefined;
  };
  const editPiggy = (p?: Piggy) =>
    setDialog(
      <ItemDialog
        title={p ? "Editar cofrinho" : "Novo cofrinho"}
        description={p ? undefined : "O saldo inicial é registrado sem mexer nas Transações (o dinheiro já estava guardado)."}
        fields={[
          { name: "name", label: "Nome (ex.: Reserva de emergência)", type: "text", required: true },
          { name: "bank", label: "Banco ou aplicativo", type: "text", half: true },
          { name: "rate", label: "Rendimento (ex.: 100% do CDI)", type: "text", half: true },
          { name: "goal", label: "Meta (R$, opcional)", type: "money", zero: true, half: true },
          ...(p ? [] : [{ name: "start", label: "Saldo atual (R$)", type: "money", zero: true, half: true } as FieldSpec]),
        ]}
        initial={p || {}}
        onSubmit={async (v) => {
          if (p) return saveItem(mutate, "piggies", { name: v.name, bank: v.bank, rate: v.rate, goal: v.goal }, p.id);
          const start = Number(v.start || 0);
          await saveItem(mutate, "piggies", {
            name: v.name, bank: v.bank, rate: v.rate, goal: v.goal, created: localDate(),
            moves: start > 0 ? [{ id: uid(), date: localDate(), kind: "in", amount: start, note: "Saldo inicial" }] : [],
          });
        }}
        onDelete={p ? async () => {
          for (const m of p.moves) if (m.txId && data.transactions.some((t) => t.id === m.txId)) await mutate("transactions", { id: m.txId }, "DELETE", { silent: true });
          await deleteItem(mutate, "piggies", p.id);
        } : undefined}
        deleteLabel="Excluir o cofrinho? As transferências ligadas a ele também saem das Transações."
        onClose={close}
      />,
    );
  const move = (p: Piggy, kind: "in" | "out") => {
    const st = piggyStats(p, data);
    setDialog(
      <ItemDialog
        title={kind === "in" ? `Guardar em ${p.name}` : `Resgatar de ${p.name}`}
        description={kind === "out" ? `Saldo do cofrinho: ${brl(st.bal)}.` : undefined}
        fields={[
          { name: "amount", label: "Valor (R$)", type: "money", required: true, half: true },
          { name: "date", label: "Data", type: "date", required: true, half: true },
          { name: "note", label: "Observação (opcional)", type: "text" },
          {
            name: "tx",
            label: "Nas Transações",
            type: "select",
            options: kind === "in" ? ["Lançar como saída do saldo", "Não lançar (o dinheiro já saiu do saldo)"] : ["Lançar como entrada no saldo", "Não lançar"],
          },
        ]}
        initial={{ date: localDate() }}
        submitLabel={kind === "in" ? "Guardar" : "Resgatar"}
        onSubmit={async (v) => {
          const amount = Number(v.amount);
          if (kind === "out" && amount > st.bal) throw new Error(`O cofrinho tem só ${brl(st.bal)}.`);
          const txId = String(v.tx).startsWith("Lançar") ? await linkTx(p, kind, amount, String(v.date)) : undefined;
          await saveItem(mutate, "piggies", { moves: [...p.moves, { id: uid(), date: String(v.date), kind, amount, note: String(v.note || ""), ...(txId ? { txId } : {}) }] }, p.id, true);
          toast.success(kind === "in" ? "Guardado no cofrinho." : "Resgate registrado.");
        }}
        onClose={close}
      />,
    );
  };
  const sync = (p: Piggy) => {
    const st = piggyStats(p, data);
    setDialog(
      <ItemDialog
        title={`Atualizar saldo · ${p.name}`}
        description={`Saldo registrado: ${brl(st.bal)}. Informe o saldo que aparece no banco; a diferença entra como rendimento.`}
        fields={[
          { name: "now", label: "Saldo atual no banco (R$)", type: "money", zero: true, required: true, half: true },
          { name: "date", label: "Data", type: "date", required: true, half: true },
        ]}
        initial={{ now: st.bal, date: localDate() }}
        onSubmit={async (v) => {
          const diff = Number(v.now) - st.bal;
          if (!diff) return;
          await saveItem(mutate, "piggies", { moves: [...p.moves, { id: uid(), date: String(v.date), kind: "yield", amount: diff, note: diff < 0 ? "Ajuste de saldo" : "" }] }, p.id, true);
          toast.success(diff > 0 ? `Rendimento de ${brl(diff)} registrado.` : "Saldo ajustado.");
        }}
        onClose={close}
      />,
    );
  };
  const statement = (p: Piggy) => setDialog(<PiggyStatement piggy={p} data={data} mutate={mutate} linkTx={linkTx} onClose={close} />);

  return (
    <>
      <Section
        icon={Wallet}
        title="Cofrinhos"
        subtitle={piggies.length ? `Total guardado: ${brl(total)}` : "Dinheiro separado para objetivos, com rendimento"}
        className="monevo-piggies"
        aside={
          <Button className="add-button" onClick={() => editPiggy()}>
            <Plus size={17} /> Novo cofrinho
          </Button>
        }
      >
        {piggies.length ? (
          <div className="monevo-piggy-grid">
            {piggies.map((p) => {
              const st = piggyStats(p, data);
              return (
                <article key={p.id} className="monevo-piggy">
                  <header>
                    <span className="monevo-piggy-icon">
                      <Plant size={18} />
                    </span>
                    <div>
                      <strong>{p.name}</strong>
                      <small>{[p.bank, p.rate].filter(Boolean).join(" · ") || "Cofrinho"}</small>
                    </div>
                    <Button size="icon-sm" variant="ghost" aria-label="Editar cofrinho" onClick={() => editPiggy(p)}>
                      <PencilSimple size={15} />
                    </Button>
                  </header>
                  <Amount value={st.bal} className="monevo-piggy-value" />
                  {p.goal ? (
                    <>
                      <ProgressBar value={Math.min((st.bal / p.goal) * 100, 100)} tone="positive" size="sm" label={`Meta de ${p.name}`} />
                      <small className="muted">
                        {Math.round((st.bal / p.goal) * 100)}% da meta de {brl(p.goal)}
                      </small>
                    </>
                  ) : null}
                  <small className="muted">
                    Rendeu {brl(st.yld)}
                    {st.last ? ` · último movimento ${dateLabel(st.last.date)}` : ""}
                  </small>
                  <div className="monevo-piggy-actions">
                    <Button size="sm" onClick={() => move(p, "in")}>
                      <Plus size={14} /> Guardar
                    </Button>
                    <Button size="sm" variant="outline" disabled={st.bal <= 0} onClick={() => move(p, "out")}>
                      Resgatar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => sync(p)}>
                      <ArrowsClockwise size={14} /> Atualizar saldo
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => statement(p)}>
                      Extrato
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyNote
            title="Nenhum cofrinho"
            text="Crie um cofrinho para separar dinheiro. Ao guardar, o valor sai do seu saldo (sem contar como gasto) e volta quando você resgata."
          />
        )}
      </Section>
      {dialog}
    </>
  );
}

function PiggyStatement({
  piggy: p,
  data,
  mutate,
  linkTx,
  onClose,
}: {
  piggy: Piggy;
  data: FinanceData;
  mutate: Mutate;
  linkTx: (p: Piggy, kind: "in" | "out", amount: number, date: string) => Promise<string | undefined>;
  onClose: () => void;
}) {
  const st = piggyStats(p, data);
  const kindLabel = { in: "Guardado", out: "Resgate", yield: "Rendimento" };
  const remove = async (id: string) => {
    const m = p.moves.find((x) => x.id === id);
    if (m?.txId && data.transactions.some((t) => t.id === m.txId)) await mutate("transactions", { id: m.txId }, "DELETE", { silent: true });
    await saveItem(mutate, "piggies", { moves: p.moves.filter((x) => x.id !== id) }, p.id, true);
    toast.success("Movimento excluído.");
  };
  const link = async (id: string) => {
    const m = p.moves.find((x) => x.id === id);
    if (!m || m.kind === "yield") return;
    const txId = await linkTx(p, m.kind, m.amount, m.date);
    await saveItem(mutate, "piggies", { moves: p.moves.map((x) => (x.id === id ? { ...x, txId } : x)) }, p.id, true);
    toast.success("Lançado nas Transações.");
  };
  return (
    <ItemDialog
      title={`Extrato · ${p.name}`}
      description={`Saldo ${brl(st.bal)} · guardado ${brl(st.net)} · rendimento ${brl(st.yld)}`}
      fields={[]}
      submitLabel="Fechar"
      onSubmit={() => undefined}
      onClose={onClose}
      extra={
        st.moves.length ? (
          <ul className="monevo-moves">
            {[...st.moves].reverse().map((m) => (
              <li key={m.id}>
                <small>{dateLabel(m.date, { year: true })}</small>
                <span>
                  <strong>{kindLabel[m.kind]}</strong>
                  <small>{m.note || (m.txId ? "Ligado às Transações" : m.kind === "yield" ? "" : "Fora das Transações")}</small>
                </span>
                <span className={`monevo-num ${m.kind === "out" || m.amount < 0 ? "negative" : "positive"}`}>
                  {m.kind === "out" ? "−" : m.amount < 0 ? "" : "+"}
                  {brl(Math.abs(m.amount))}
                </span>
                <span className="monevo-actions">
                  {!m.txId && m.kind !== "yield" ? (
                    <Button size="xs" variant="ghost" onClick={() => link(m.id)}>
                      Lançar
                    </Button>
                  ) : null}
                  <Button size="icon-xs" variant="ghost" aria-label="Excluir movimento" onClick={() => remove(m.id)}>
                    <Trash size={13} />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="monevo-hint">Sem movimentos ainda.</p>
        )
      }
    />
  );
}

/* =====================================================================
   RELATÓRIOS
   ===================================================================== */
export function ReportsView({ data, period }: MonevoProps) {
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(monthKey(), i - 11));
  const by = (m: string, kind: string) =>
    data.transactions.filter((t) => t.currency === "BRL" && t.kind === kind && t.date.startsWith(m)).reduce((a, t) => a + t.amount, 0);
  const rows = months.map((m) => {
    const inc = by(m, "income"),
      exp = by(m, "expense");
    return { m, inc, exp, res: inc - exp, rate: inc ? ((inc - exp) / inc) * 100 : 0 };
  });
  const bounds = periodDateBounds(period);
  const inPeriod = data.transactions.filter((t) => t.currency === "BRL" && (!bounds || (t.date >= bounds.from && t.date <= bounds.to)));
  const cats = new Map<string, number>();
  for (const t of inPeriod) if (t.kind === "expense") cats.set(t.category, (cats.get(t.category) || 0) + t.amount);
  const catRows = [...cats.entries()].sort((a, b) => b[1] - a[1]);
  const catTotal = catRows.reduce((a, [, v]) => a + v, 0);
  const pInc = inPeriod.filter((t) => t.kind === "income").reduce((a, t) => a + t.amount, 0),
    pExp = inPeriod.filter((t) => t.kind === "expense").reduce((a, t) => a + t.amount, 0);
  const csv = () => {
    const esc = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = [
      ["Data", "Descrição", "Tipo", "Categoria", "Situação", "Valor"].map(esc).join(";"),
      ...inPeriod
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((t) =>
          [t.date, t.description, t.kind === "income" ? "Entrada" : t.kind === "expense" ? "Saída" : "Transferência", t.category, t.status === "paid" ? "Confirmado" : "Pendente", (t.amount / 100).toFixed(2).replace(".", ",")]
            .map(esc)
            .join(";"),
        ),
    ];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `monevo-lancamentos-${localDate()}.csv` });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <div className="summary-grid">
        <StatCard label={`Entradas · ${periodLabel(period)}`} value={<Amount value={pInc} />} icon={ArrowDownLeft} />
        <StatCard label="Saídas" value={<Amount value={pExp} />} icon={ArrowUpRight} />
        <StatCard label="Resultado" value={<Amount value={pInc - pExp} />} icon={Scales} tone={pInc - pExp < 0 ? "negative" : "positive"} hint={pInc ? `Guardou ${Math.round(((pInc - pExp) / pInc) * 100)}% do que entrou` : undefined} />
      </div>
      <ChartCard
        type="bar"
        title="Entradas e saídas"
        subtitle="Últimos 12 meses"
        data={{
          labels: rows.map((r) => monthLabel(r.m)),
          series: [
            { id: "inc", label: "Entradas", values: rows.map((r) => r.inc / 100), color: "var(--positive)" },
            { id: "exp", label: "Saídas", values: rows.map((r) => r.exp / 100), color: "var(--negative)" },
          ],
        }}
        format={(v) => money(Math.round(v * 100))}
        partialLast
        legend
        sensitive
      />
      <div className="monevo-two">
        <Section icon={ChartPieSlice} title="Gastos por categoria" subtitle={periodLabel(period)}>
          {catRows.length ? (
            <ul className="monevo-budget">
              {catRows.map(([c, v]) => (
                <li key={c}>
                  <div className="monevo-budget-row static">
                    <CatMark name={c} data={data} size={26} />
                    <span className="monevo-budget-name">{c}</span>
                    <span className="monevo-budget-values">
                      <Amount value={v} /> <small>{((v / catTotal) * 100).toFixed(1).replace(".", ",")}%</small>
                    </span>
                  </div>
                  <ProgressBar value={(v / catTotal) * 100} tone="neutral" size="sm" label={`Participação de ${c}`} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote title="Sem saídas no período" />
          )}
        </Section>
        <Section
          icon={ChartBar}
          title="Mês a mês"
          subtitle="Resultado e quanto sobrou"
          aside={
            <Button size="sm" variant="outline" onClick={csv}>
              <DownloadSimple size={14} /> Exportar CSV
            </Button>
          }
        >
          <div className="monevo-table-wrap">
            <table className="monevo-table">
              <thead>
                <tr>
                  <th>Mês</th>
                  <th className="num">Entradas</th>
                  <th className="num">Saídas</th>
                  <th className="num">Resultado</th>
                  <th className="num">Sobrou</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].reverse().map((r) => (
                  <tr key={r.m}>
                    <td>{monthLabel(r.m)}</td>
                    <td className="num">{brl(r.inc)}</td>
                    <td className="num">{brl(r.exp)}</td>
                    <td className={`num ${r.res < 0 ? "negative" : ""}`}>{brl(r.res)}</td>
                    <td className="num">{r.inc ? `${r.rate.toFixed(0)}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </div>
      <DataSection data={data} />
    </>
  );
}

/* ---------- Seus dados: backup, restauração e importação do Monevo 2 ---------- */
function DataSection({ data }: { data: FinanceData }) {
  const [busy, setBusy] = useState(false);
  const mode = data.mode;
  const download = async () => {
    const res = await fetch(`/api/backup?mode=${mode}`);
    if (!res.ok) return toast.error("Não foi possível gerar o backup.");
    const blob = await res.blob();
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `monevo-backup-${localDate()}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const upload = (kind: "restore" | "monevo2") => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json" });
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setBusy(true);
      try {
        const body = JSON.parse(await file.text());
        const res = await fetch(`/api/${kind === "restore" ? "backup" : "import/monevo"}?mode=${mode}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(kind === "restore" ? body : { file: body }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        toast.success(json.message || "Dados importados.");
        window.setTimeout(() => window.location.reload(), 700);
      } catch (err) {
        toast.error(err instanceof Error && err.message ? err.message : "Arquivo inválido.");
      } finally {
        setBusy(false);
      }
    };
    input.click();
  };
  return (
    <Section icon={DownloadSimple} title="Seus dados" subtitle={`Tudo fica neste computador (${mode === "demo" ? "dados fictícios" : "dados pessoais"}).`}>
      <div className="monevo-data-actions">
        <div>
          <strong>Backup completo</strong>
          <p>Lançamentos, categorias, metas, investimentos, tarefas, notas, dívidas e cofrinhos em um arquivo.</p>
          <Button variant="outline" onClick={download} disabled={busy}>
            <DownloadSimple size={14} /> Baixar backup
          </Button>
        </div>
        <div>
          <strong>Restaurar backup</strong>
          <p>Substitui os dados atuais pelos do arquivo.</p>
          <Button variant="outline" onClick={() => upload("restore")} disabled={busy}>
            Restaurar
          </Button>
        </div>
        <div>
          <strong>Importar do Monevo 2</strong>
          <p>Use o dados.json da pasta Documentos\Monevo ou um backup monevo-backup-*.json. Os dados são somados aos atuais.</p>
          <Button variant="outline" onClick={() => upload("monevo2")} disabled={busy}>
            Importar arquivo
          </Button>
        </div>
      </div>
    </Section>
  );
}

/* =====================================================================
   CONTAS MANUAIS (carteira com dinheiro em espécie etc.)
   ===================================================================== */
const ACCOUNT_KIND_OPTIONS = [
  { value: "cash", label: "Dinheiro em espécie" },
  { value: "bank", label: "Conta bancária" },
  { value: "savings", label: "Poupança" },
  { value: "other", label: "Outra" },
];
const kindOfType = (type: string) =>
  ({ CASH: "cash", BANK: "bank", SAVINGS: "savings" })[type] || "other";

export function BalancesView({ data, mutate }: MonevoProps) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const accounts = manualAccounts(data);
  const primary = primaryAccount(data);
  // Conta cujo extrato aparece embaixo. Vazio = banco principal (ou a Conta principal, sem banco).
  const [selectedId, setSelectedId] = useState("");
  const main = useMemo(() => mainBalance(data), [data]);
  const cash = cashOnHand(data);
  const balanceOf = (account: Account) => accountBalance(data, account);
  // Sem banco principal, os lançamentos sem conta aparecem na linha "Conta principal".
  const showUnassigned = !primary;
  const total = (showUnassigned ? main : 0) + accounts.reduce((sum, a) => sum + balanceOf(a), 0);
  const selected = accounts.find((a) => a.id === selectedId) ?? (showUnassigned ? null : primary);
  const statementId = selected?.id ?? null;
  const statement = accountStatement(data, statementId);
  const close = () => setDialog(null);
  const firstCash = accounts.find((a) => a.type === "CASH") ?? accounts[0];

  const edit = (account?: Account) =>
    setDialog(
      <ItemDialog
        title={account ? `Editar ${account.name}` : "Nova conta"}
        description={
          account
            ? "Informe quanto tem nesta conta hoje. O saldo segue mudando com os lançamentos pagos dela."
            : "Uma conta para acompanhar à parte: a carteira com dinheiro em espécie, um banco ou uma poupança."
        }
        fields={[
          { name: "name", label: "Nome", type: "text", required: true, placeholder: "Ex.: Carteira, Nubank, Poupança" },
          { name: "kind", label: "Tipo", type: "select", options: ACCOUNT_KIND_OPTIONS, half: true },
          { name: "balance", label: "Saldo de hoje (R$)", type: "money", zero: true, half: true },
          // O banco principal atual só deixa de ser quando outra conta é marcada.
          ...(account && account.id === primary?.id
            ? []
            : [
                {
                  name: "main",
                  label: "Banco principal",
                  type: "select" as const,
                  options: [
                    { value: "no", label: "Não" },
                    { value: "yes", label: "Sim: lançamentos sem conta entram aqui" },
                  ],
                },
              ]),
        ]}
        initial={
          account
            ? { name: account.name, kind: kindOfType(account.type), balance: balanceOf(account), main: primary?.id === account.id ? "yes" : "no" }
            : { name: accounts.some((a) => a.type === "CASH") ? "" : "Carteira", kind: accounts.some((a) => a.type === "CASH") ? "bank" : "cash", balance: 0, main: "no" }
        }
        submitLabel={account ? "Salvar" : "Criar conta"}
        onSubmit={async (v) => {
          const target = Number(v.balance || 0);
          // O saldo é o inicial mais os lançamentos pagos: ajusta o inicial para chegar no saldo de hoje.
          const wasPrimary = !!account && primary?.id === account.id;
          const willBePrimary = v.main === "yes";
          // O banco principal mostra também os lançamentos sem conta: o inicial compensa isso.
          // Sem banco principal, o primeiro banco criado vira o principal.
          const primaryAfter = wasPrimary || willBePrimary || (!account && !primary && v.kind !== "cash");
          const openingBalance =
            (account ? (account.openingBalance ?? 0) - account.balance : 0) + target - (primaryAfter ? main : 0);
          // Na troca, o banco principal anterior deixa de somar os lançamentos sem conta:
          // o inicial dele sobe o mesmo valor para o saldo dele não mudar.
          if (willBePrimary && primary && primary.id !== account?.id && main !== 0)
            await mutate(
              "accounts",
              {
                id: primary.id,
                name: primary.name,
                kind: kindOfType(primary.type),
                openingBalance: (primary.openingBalance ?? 0) + main,
              },
              "PATCH",
              { silent: true },
            );
          return mutate(
            "accounts",
            {
              ...(account ? { id: account.id } : {}),
              name: v.name,
              kind: v.kind,
              openingBalance,
              ...(willBePrimary ? { main: true } : {}),
            },
            account ? "PATCH" : "POST",
          );
        }}
        onDelete={account ? () => mutate("accounts", { id: account.id }, "DELETE") : undefined}
        deleteLabel="Excluir a conta? Os lançamentos dela ficam sem conta e passam para o banco principal."
        onClose={close}
      />,
    );

  const transfer = () => {
    const options = [
      ...(showUnassigned ? [{ value: "", label: "Conta principal" }] : []),
      ...accounts.map((a) => ({ value: a.id, label: a.name })),
    ];
    setDialog(
      <ItemDialog
        title="Transferir entre contas"
        description="Para saques, depósitos e dinheiro movido entre contas. Não conta como receita nem gasto."
        fields={[
          { name: "from", label: "De", type: "select", options, half: true },
          {
            name: "to",
            label: "Para",
            type: "select",
            options,
            half: true,
            check: (value, all) => (value === all.from ? "Escolha contas diferentes." : ""),
          },
          { name: "amount", label: "Valor (R$)", type: "money", required: true, half: true },
          { name: "date", label: "Data", type: "date", required: true, half: true },
          { name: "description", label: "Descrição (opcional)", type: "text", placeholder: "Ex.: Saque no caixa eletrônico" },
        ]}
        initial={{ from: primary?.id ?? "", to: (firstCash && firstCash.id !== primary?.id ? firstCash.id : accounts.find((a) => a.id !== primary?.id)?.id) ?? "", date: localDate() }}
        submitLabel="Transferir"
        onSubmit={(v) =>
          mutate(
            "accounts",
            {
              action: "transfer",
              from: v.from || null,
              to: v.to || null,
              amount: Number(v.amount),
              date: v.date,
              description: v.description || undefined,
            },
            "POST",
          )
        }
        onClose={close}
      />,
    );
  };

  const rowClass = (id: string) => `monevo-row monevo-account-row${(selected?.id ?? "") === id ? " is-selected" : ""}`;

  return (
    <>
      <div className="summary-grid monevo-three-stats">
        <StatCard label="Total" value={<Amount value={total} />} icon={Wallet} tone={total < 0 ? "negative" : undefined} hint="Soma de todas" />
        <StatCard label="Em espécie" value={<Amount value={cash} />} icon={Money} tone={cash < 0 ? "negative" : undefined} hint={accounts.some((a) => a.type === "CASH") ? "Dinheiro físico" : "Crie a Carteira"} />
        <StatCard label="Em contas" value={<Amount value={total - cash} />} icon={Bank} tone={total - cash < 0 ? "negative" : undefined} hint="Bancos e outras" />
      </div>
      <Section
        icon={Wallet}
        title="Contas"
        subtitle="Clique numa conta para ver o extrato"
        aside={
          <div className="monevo-actions">
            <Button variant="outline" onClick={transfer} disabled={accounts.length + (showUnassigned ? 1 : 0) < 2}>
              <ArrowsLeftRight size={15} /> Transferir
            </Button>
            <Button className="add-button" onClick={() => edit()}>
              <Plus size={17} /> Nova conta
            </Button>
          </div>
        }
      >
        <ul className="monevo-list">
          {showUnassigned && (
            <li className={rowClass("")}>
              <span className="monevo-piggy-icon monevo-account-icon">
                <Bank size={17} />
              </span>
              <button className="monevo-row-main" onClick={() => setSelectedId("")} aria-pressed={!selected}>
                <strong>Conta principal</strong>
                <small>Lançamentos sem conta. Crie um banco para usar no lugar.</small>
              </button>
              <Amount value={main} className={main < 0 ? "negative" : undefined} />
              <span className="monevo-account-spacer" aria-hidden="true" />
            </li>
          )}
          {accounts.map((account) => (
            <li className={rowClass(account.id)} key={account.id}>
              <span className="monevo-piggy-icon">
                {account.type === "CASH" ? <Money size={17} /> : <Wallet size={17} />}
              </span>
              <button className="monevo-row-main" onClick={() => setSelectedId(account.id)} aria-pressed={selected?.id === account.id}>
                <strong>{account.name}</strong>
                <small>{account.id === primary?.id ? `${account.institution} · Banco principal` : account.institution}</small>
              </button>
              <Amount value={balanceOf(account)} className={balanceOf(account) < 0 ? "negative" : undefined} />
              <Button size="icon-sm" variant="ghost" aria-label={`Editar ${account.name}`} onClick={() => edit(account)}>
                <PencilSimple size={15} />
              </Button>
            </li>
          ))}
        </ul>
        {accounts.length ? (
          <p className="monevo-hint">
            Lançamento sem conta escolhida entra no banco principal. Para trocar o banco principal ou corrigir um saldo, edite a conta. Para saque ou depósito, use Transferir.
          </p>
        ) : (
          <EmptyNote
            title="Só a Conta principal"
            text="Crie a Carteira com o dinheiro em espécie que você tem hoje, e uma conta para cada banco que quiser acompanhar à parte."
            action={
              <Button size="sm" onClick={() => edit()}>
                <Plus size={14} /> Criar Carteira
              </Button>
            }
          />
        )}
      </Section>
      <Section
        icon={ArrowsLeftRight}
        title={`Extrato: ${selected?.name ?? "Conta principal"}`}
        subtitle={statement.length ? `Últimas ${statement.length} movimentações` : undefined}
      >
        {statement.length ? (
          <ul className="monevo-list">
            {statement.map(({ transaction: t, value }) => {
              const pending = t.status !== "paid";
              return (
                <li className={`monevo-row${pending ? " is-pending" : ""}`} key={t.id}>
                  <div className="monevo-row-main">
                    <strong>{t.description}</strong>
                    <small>
                      {dateLabel(t.date)} · {t.kind === "transfer" ? "Transferência" : t.category}
                      {pending ? " · Não pago, fora do saldo" : ""}
                    </small>
                  </div>
                  <Amount value={value} prefix={value > 0 ? "+" : ""} className={value < 0 ? "negative" : "positive"} />
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyNote title="Nenhuma movimentação nesta conta" />
        )}
      </Section>
      {dialog}
    </>
  );
}

/** Saldo em conta para o Início (dinheiro já recebido menos o já pago e o guardado). */
export function useCashBalance(data: FinanceData) {
  return useMemo(() => cashBalance(data), [data]);
}
export type { FormValues };
