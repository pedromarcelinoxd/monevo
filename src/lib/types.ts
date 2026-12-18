export type Mode = "demo" | "personal";
export type TransactionKind = "income" | "expense" | "transfer";
export type Transaction = {
  id: string;
  description: string;
  amount: number;
  kind: TransactionKind;
  date: string;
  status: "paid" | "pending";

  category: string;
  accountId: string | null;
  source: "manual" | "pluggy";
  currency: string;
  installmentNumber: number | null;
  installmentTotal: number | null;
  /** Só em transferências entre contas: entrada ou saída desta conta. */
  flow?: "in" | "out" | null;
  /** Liga os dois lados de uma transferência entre contas. */
  transferGroup?: string | null;
};
export type RecurringKind = "income" | "expense";
export type RecurringType = "fixed" | "installment";
export type Recurring = {
  id: string;
  kind: RecurringKind;
  type: RecurringType;
  description: string;
  amount: number;
  dayOfMonth: number;
  frequency: "monthly";
  category: string;

  accountId: string | null;
  installmentCurrent: number | null;
  installmentTotal: number | null;
  startDate: string | null;
  endDate: string | null;
  source: "detected" | "manual";
  matchKey: string;
  ignored: boolean;
  active: boolean;
  userEdited: boolean;
  currency: string;
};
export type Category = {
  id: string;
  name: string;
  color: string;
  imageSlug: string | null;
  sortOrder: number;
  taxonomyKey?: string | null;
  /** Saídas, entradas ou ambas. Nulo: o app deduz pelo nome e pelo uso. */
  kind?: "expense" | "income" | "both" | null;
};
export type CategoryRule = {
  id: string;
  categoryId: string;
  category: string;
  match: string;
  operator: "contains" | "equals";

  priority: number;
  active: boolean;
};
export type Account = {
  id: string;
  name: string;
  institution: string;
  type: string;
  balance: number;
  availableCreditLimit: number | null;
  creditLimit: number | null;
  color: string;
  currency: string;
  itemId: string | null;
  /** Conta criada à mão (ex.: carteira com dinheiro em espécie). */
  manual?: boolean;
  openingBalance?: number;
  /** Banco principal: recebe os lançamentos sem conta escolhida. */
  main?: boolean;
};
export type Investment = {
  id: string;
  name: string;
  institution: string;
  type: string;
  balance: number;
  invested: number | null;

  currency: string;
  source: string;
};
export type Goal = {
  createdAt: string | null;
  completedAt: string | null;
  category: string;
  description: string;
  imageSlug: string | null;
  completed: boolean;
  id: string;
  name: string;
  target: number;
  current: number;
  deadline: string;
  icon: string;
  color: string;
};
export type Connection = {
  id: string;
  name: string;
  status: string;
  lastSync: string | null;
  error: string | null;
  consentExpiresAt: string | null;
};
export type PlanSettings = {
  monthlyLimit: number;
  fixedCost: number;
  monthlySavings: number;
  expectedSalary: number;
  expectedFreelance: number;
};
export type FinanceData = {
  merchantAssets?: { match: string; src: string }[];
  mode: Mode;
  transactions: Transaction[];

  categories: Category[];
  categoryRules: CategoryRule[];
  accounts: Account[];
  investments: Investment[];
  goals: Goal[];
  connections: Connection[];
  recurrings: Recurring[];
  /** Plano resolvido do mês civil atual (legado / fallback). */
  plan: PlanSettings;
  /** Planejamentos salvos por mês `YYYY-MM`. */
  plans: Record<string, PlanSettings>;
  pluggyConfigured: boolean;
  updatedAt: string;
  /** Módulos do Monevo (tarefas, notas, dívidas, cofrinhos...). */
  items?: MonevoItems;
};

/* ===== Monevo: organização pessoal e módulos financeiros extras =====
   Guardados na tabela `items` (um JSON por registro). Valores em centavos. */
export type TaskPriority = "Alta" | "Média" | "Baixa";
export type Task = {
  id: string;
  title: string;
  due: string;
  priority: TaskPriority;
  project: string;
  focus: boolean;
  done: boolean;
  doneAt: string;
};
export type EventRepeat = "Nenhuma" | "Diária" | "Dias úteis" | "Semanal" | "Mensal" | "Anual" | "Personalizada";
/** Unidade da repetição personalizada ("a cada N ..."). */
export type RepeatUnit = "dia" | "semana" | "mes" | "ano";
/** Nome de um tipo de compromisso criado pelo usuário (ver EventTypeDef). */
export type EventType = string;
/** Aparência na semana: destaque, suave, tracejado ou faixa de fundo (expediente). */
export type EventTypeLook = "destaque" | "suave" | "tracejado" | "expediente";
/** color: hex (#RRGGBB) ou vazio, sem cor. */
export type EventTypeDef = { id: string; name: string; look: EventTypeLook; color?: string };
export type CalendarEvent = {
  id: string;
  title: string;
  type: EventType;
  /** Cor própria (#RRGGBB). Vazio: usa a cor do tipo. */
  color?: string;
  date: string;
  /** Início (HH:MM). Vazio: o dia todo. */
  time: string;
  /** Fim (HH:MM), opcional. */
  endTime?: string;
  repeat: EventRepeat;
  /** Na repetição semanal, os dias (0 = domingo). Vazio: o dia da semana da data. */
  days?: number[];
  /** Última data da repetição, opcional. */
  until?: string;
  /** Repetição personalizada: a cada `every` `unit` (ex.: a cada 2 semanas). */
  every?: number;
  unit?: RepeatUnit;
  /** Termina depois de tantas vezes. 0 ou vazio: sem limite. */
  count?: number;
  /** Não acontece em feriados (pontos facultativos não contam). */
  skipHolidays?: boolean;
  notes: string;
};
export type Area = { id: string; name: string };
export type ProjectStatus = "Ativo" | "Pausado" | "Concluído";
export type Project = {
  id: string;
  name: string;
  area: string;
  status: ProjectStatus;
  deadline: string;
};
export type Note = {
  id: string;
  title: string;
  body: string;
  tag: string;
  pinned: boolean;
  created: string;
  updated: string;
};
/** Teto mensal de gastos por categoria. */
export type Budget = { id: string; category: string; amount: number };
export type DebtPayment = {
  id: string;
  date: string;
  amount: number;
  method: string;
  note: string;
  voided?: boolean;
  voidedAt?: string;
};
export type DebtCharge = {
  id: string;
  date: string;
  amount: number;
  kind: "Juros" | "Multa/encargos";
  note: string;
  voided?: boolean;
};
export type Debt = {
  id: string;
  institution: string;
  name: string;
  type: string;
  original: number;
  start: string;
  due: string;
  installments: number;
  instValue: number;
  rate: number;
  ratePeriod: "Mensal" | "Diária";
  interestType: "Simples" | "Composto";
  fine: number;
  lateRate: number;
  priority: number;
  archived?: boolean;
  payments: DebtPayment[];
  charges: DebtCharge[];
  audit: { date: string; text: string }[];
};
export type DebtPlan = {
  id: string;
  monthly: number;
  strategy: "Avalanche" | "Bola de neve" | "Prioridade";
};
export type PiggyMove = {
  id: string;
  date: string;
  kind: "in" | "out" | "yield";
  amount: number;
  note: string;
  /** Lançamento de transferência ligado (guardar/resgatar). */
  txId?: string;
};
export type Piggy = {
  id: string;
  name: string;
  bank: string;
  rate: string;
  goal: number;
  created: string;
  moves: PiggyMove[];
};
export type MonevoItems = {
  tasks: Task[];
  events: CalendarEvent[];
  areas: Area[];
  projects: Project[];
  notes: Note[];
  budgets: Budget[];
  debts: Debt[];
  debtPlan: DebtPlan[];
  piggies: Piggy[];
  eventTypes: EventTypeDef[];
};
export type ItemCollection = keyof MonevoItems;
