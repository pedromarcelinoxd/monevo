import { categorizeTransaction, normalizeText } from "@/lib/categorize";
import { categoryFits, categoryKinds } from "@/lib/category-kind";
import { paceInsight } from "@/lib/clara-agent-insights";
import { localDate, money } from "@/lib/format";
import { cashBalance } from "@/lib/monevo";
import { recurringCycle } from "@/lib/recurring";
import type { FinanceData } from "@/lib/types";

/**
 * Entende frases curtas do chat da Clara, sem IA:
 * - "gastei 20 reais no mercado" / "recebi 500 de freela" → lançamento;
 * - "quanto posso gastar no sábado no shopping?" → quanto cabe até o dia.
 */

export type QuickEntry = {
  kind: "expense" | "income";
  amount: number; // centavos
  description: string;
  category: string;
  date: string;
  status: "paid" | "pending";
  /** Pago ou recebido em dinheiro (vai para a Carteira). */
  cash: boolean;
};

const EXPENSE_VERB =
  /\b(gastei|paguei|comprei|torrei|gastamos|pagamos|compramos|gasto de|saiu|saida de)\b/;
const INCOME_VERB =
  /\b(recebi|ganhei|entrou|caiu|recebemos|ganhamos|entrada de)\b/;
const QUESTION_START =
  /^(quanto|qual|quais|onde|quando|como|por que|porque|sera|será)\b/;

export const WEEKDAYS: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  "segunda-feira": 1,
  terca: 2,
  "terca-feira": 2,
  quarta: 3,
  "quarta-feira": 3,
  quinta: 4,
  "quinta-feira": 4,
  sexta: 5,
  "sexta-feira": 5,
  sabado: 6,
};

/** Palavra do texto → categorias candidatas, na ordem de preferência. */
export const KEYWORD_CATEGORIES: [RegExp, string[]][] = [
  [/\b(mercado|supermercado|feira|hortifruti|acougue|atacadao|assai|padaria|sacolao)\b/, ["Alimentação", "Mercado"]],
  [/\b(restaurante|lanche|lanchonete|almoco|janta|jantar|pizza|hamburguer|ifood|bar|cafe|cafeteria|sorvete|delivery)\b/, ["Restaurantes", "Alimentação"]],
  [/\b(uber|99|taxi|onibus|metro|gasolina|combustivel|posto|estacionamento|pedagio|passagem)\b/, ["Transporte"]],
  [/\b(farmacia|remedio|medico|consulta|exame|dentista|academia)\b/, ["Saúde"]],
  [/\b(barbeiro|cabelo|corte)\b/, ["Barbeiro"]],
  [/\b(pet|racao|veterinario|petshop)\b/, ["Pets"]],
  [/\b(luz|energia|agua|aluguel|condominio|internet|gas|iptu)\b/, ["Contas da casa", "Moradia"]],
  [/\b(netflix|spotify|assinatura|streaming)\b/, ["Assinaturas"]],
  [/\b(shopping|roupa|roupas|tenis|loja|presente|sapato|camiseta)\b/, ["Compras"]],
  [/\b(jogo|game|steam|playstation|xbox)\b/, ["Jogos"]],
  [/\b(curso|faculdade|livro|escola|mensalidade)\b/, ["Educação"]],
  [/\b(salario|pagamento do trabalho)\b/, ["Salário"]],
  [/\b(freela|freelance|bico|job)\b/, ["Freelance", "Freela"]],
  [/\b(reembolso|estorno|cashback)\b/, ["Reembolso", "Reembolsos"]],
];

const FILLER =
  /\b(clara|niko|eu|hoje|ontem|anteontem|agora|agorinha|la|aqui|um|uma|uns|umas|reais|real|conto|contos|pila|pilas|so|só|mais ou menos|tipo)\b/g;
const PAYMENT_WORDS =
  /\b(?:no|na|pelo|pela|com|em|via)\s+(?:pix|cartao|cartão|credito|crédito|debito|débito|dinheiro|especie|espécie|dinheiro vivo)\b/g;
const LEADING_PREP =
  /^(?:(?:no|na|nos|nas|em|com|de|do|da|dos|das|pro|pra|para|pela|pelo|o|a|os|as)\s+)+/;

export function plusDays(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDate(date);
}

/** Lê "20", "20,50", "R$ 1.200", "2 mil" e devolve centavos. */
export function parseAmount(text: string): { cents: number; raw: string } | null {
  const pattern =
    /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*mil\b)?(?:\s*(?:reais|real|conto|contos|pila|pilas)\b)?/g;
  const matches = [...text.matchAll(pattern)];
  if (!matches.length) return null;
  // Prefere o número com "R$" ou "reais"; senão o primeiro que não é "dia 12".
  const scored = matches
    .filter((m) => !/\bdia\s+$/.test(text.slice(0, m.index)))
    .map((m) => ({
      m,
      score: /r\$|reais|real|conto|pila|mil/.test(m[0]) ? 2 : 1,
    }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0]?.m;
  if (!best) return null;
  let number = best[1];
  if (/^\d{1,3}(\.\d{3})+/.test(number)) number = number.replace(/\./g, "");
  number = number.replace(",", ".");
  let value = Number(number);
  if (best[2]) value *= 1000;
  if (!Number.isFinite(value) || value <= 0) return null;
  return { cents: Math.round(value * 100), raw: best[0] };
}

/** "hoje", "ontem", "anteontem", "dia 12", "sexta" (a última que passou). */
function parsePastDate(text: string, today: string) {
  if (/\banteontem\b/.test(text)) return plusDays(today, -2);
  if (/\bontem\b/.test(text)) return plusDays(today, -1);
  const day = text.match(/\bdia\s+(\d{1,2})\b/);
  if (day) {
    const n = Number(day[1]);
    if (n >= 1 && n <= 31) {
      const [y, m] = today.split("-").map(Number);
      const thisMonth = `${y}-${String(m).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
      if (thisMonth <= today) return thisMonth;
      const prev = new Date(y, m - 2, n, 12);
      return localDate(prev);
    }
  }
  for (const [name, weekday] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b(?:na|no|nessa|nesse|essa|esse|ultima|ultimo)?\\s*${name}\\b`).test(text)) {
      const current = new Date(`${today}T12:00:00`).getDay();
      const back = (current - weekday + 7) % 7;
      return plusDays(today, -back);
    }
  }
  return today;
}

export function titleCase(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed.charAt(0).toLocaleUpperCase("pt-BR") + trimmed.slice(1) : trimmed;
}

/** Descrição: o que sobra depois de tirar verbo, valor, data e forma de pagamento. */
function describe(original: string, amountRaw: string, kind: QuickEntry["kind"]) {
  let text = original
    .replace(/^\s*(?:clara|niko)[,:!]?\s*/i, "")
    .replace(amountRaw, " ")
    .replace(/[?!.]+$/g, "");
  let plain = normalizeText(text);
  // Trabalha no texto normalizado, mas devolve com os acentos originais.
  const keep: boolean[] = [...text].map(() => true);
  const drop = (re: RegExp) => {
    plain.replace(re, (match, ...rest) => {
      const index = rest[rest.length - 2] as number;
      for (let i = index; i < index + match.length; i++) keep[i] = false;
      return match;
    });
  };
  drop(new RegExp(EXPENSE_VERB.source, "g"));
  drop(new RegExp(INCOME_VERB.source, "g"));
  drop(PAYMENT_WORDS);
  drop(/\bdia\s+\d{1,2}\b/g);
  drop(/\b(?:na|no|nessa|nesse)?\s*(?:segunda|terca|quarta|quinta|sexta)(?:-feira)?\b|\b(?:no|nesse)?\s*(?:sabado|domingo)\b/g);
  drop(FILLER);
  text = [...text].filter((_, i) => keep[i]).join("");
  plain = normalizeText(text).replace(/\s+/g, " ").trim();
  text = text.replace(/\s+/g, " ").trim();
  const lead = plain.match(LEADING_PREP);
  if (lead) text = text.slice(lead[0].length);
  text = text
    .replace(/\s(?:de|por)\s+(?=(?:no|na|nos|nas|em)\s)/i, " ")
    .replace(/\s+(?:de|do|da|no|na|em|com|por)$/i, "")
    .trim();
  if (!text) return kind === "income" ? "Entrada" : "Gasto";
  return titleCase(text.slice(0, 80));
}

function pickCategory(
  data: FinanceData,
  text: string,
  description: string,
  kind: QuickEntry["kind"],
) {
  const kinds = categoryKinds(data);
  const existing = data.categories.map((c) => c.name);
  const fits = (name: string) => categoryFits(kinds.get(name), kind, name);
  const byName = new Map(existing.map((name) => [normalizeText(name), name]));

  // 1. Regras do usuário ("contém mercado" → Alimentação).
  const ruled = categorizeTransaction(
    { description, kind },
    data.categoryRules,
    { category: "", transferCategory: "" },
  ).category;
  if (ruled && fits(ruled)) return ruled;

  // 2. Nome de categoria escrito na frase.
  const plain = normalizeText(text);
  for (const [normalized, name] of byName)
    if (normalized.length > 2 && new RegExp(`\\b${normalized}\\b`).test(plain) && fits(name))
      return name;

  // 3. Palavras conhecidas.
  for (const [pattern, candidates] of KEYWORD_CATEGORIES) {
    if (!pattern.test(plain)) continue;
    for (const candidate of candidates) {
      const name = byName.get(normalizeText(candidate));
      if (name && fits(name)) return name;
    }
  }
  return byName.get("sem categoria") ?? "Sem categoria";
}

/** "gastei 20 reais no mercado" → lançamento pronto; null se não for um registro. */
export function parseQuickEntry(
  message: string,
  data: FinanceData,
  today = localDate(),
): QuickEntry | null {
  const original = message.trim();
  const text = normalizeText(original).replace(/^\s*(?:clara|niko)[,:!]?\s*/, "");
  if (!text || text.includes("?") || QUESTION_START.test(text)) return null;
  const expense = EXPENSE_VERB.test(text);
  const income = !expense && INCOME_VERB.test(text);
  if (!expense && !income) return null;
  const amount = parseAmount(text);
  if (!amount) return null;
  const kind = income ? "income" : "expense";
  const rawInOriginal =
    original.match(new RegExp(amount.raw.replace(/[.*+?^${}()|[\]\\$]/g, "\\$&"), "i"))?.[0] ??
    amount.raw;
  const description = describe(original, rawInOriginal, kind);
  const date = parsePastDate(text, today);
  return {
    kind,
    amount: amount.cents,
    description,
    category: pickCategory(data, text, description, kind),
    date,
    status: date <= today ? "paid" : "pending",
    cash: /\b(?:em|no|com)\s+(?:dinheiro|especie)\b|\bdinheiro vivo\b|\bem especie\b/.test(text),
  };
}

export function quickEntryReply(entry: QuickEntry, today = localDate()) {
  const when =
    entry.date === today
      ? "hoje"
      : entry.date === plusDays(today, -1)
        ? "ontem"
        : entry.date.split("-").reverse().slice(0, 2).join("/");
  const what = entry.kind === "income" ? "Entrada" : "Saída";
  const where = entry.cash ? " na Carteira" : "";
  return `Anotado, meu bem: ${what.toLowerCase()} de ${money(entry.amount)} em “${entry.description}”, categoria ${entry.category}, ${when}${where}. Se algo ficou errado, é só dizer “desfazer”.`;
}

/* ---------- Quanto posso gastar até um dia ---------- */

export type SpendUntil = { date: string; label: string; place: string | null };

/** "quanto posso gastar no sábado no shopping?" → sábado. null sem dia. */
/** Data citada na frase: amanhã, fim de semana, fim do mês, dia 18, 18/12, sábado. */
export function parseTargetDate(
  text: string,
  today = localDate(),
): { date: string; label: string } | null {
  const [y, m] = today.split("-").map(Number);
  if (/\bdepois de amanha\b/.test(text))
    return { date: plusDays(today, 2), label: "depois de amanhã" };
  if (/\bamanha\b/.test(text)) return { date: plusDays(today, 1), label: "amanhã" };
  if (/\b(?:fim|final)\s+do\s+mes\b/.test(text))
    return { date: localDate(new Date(y, m, 0, 12)), label: "o fim do mês" };
  if (/\bfim de semana\b|\bfds\b/.test(text)) {
    const current = new Date(`${today}T12:00:00`).getDay();
    return { date: plusDays(today, (7 - current) % 7), label: "o fim de semana" };
  }
  const slash = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  const day = text.match(/\bdia\s+(\d{1,2})\b/);
  if (slash || day) {
    const n = Number((slash ?? day)![1]);
    if (n < 1 || n > 31) return null;
    let target: Date;
    if (slash) {
      const month = Number(slash[2]);
      const year = slash[3] ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]) : y;
      target = new Date(year, month - 1, n, 12);
      if (!slash[3] && localDate(target) < today) target = new Date(year + 1, month - 1, n, 12);
    } else {
      target = new Date(y, m - 1, n, 12);
      if (localDate(target) < today) target = new Date(y, m, n, 12);
    }
    const date = localDate(target);
    const label =
      date.slice(0, 7) === today.slice(0, 7)
        ? `o dia ${n}`
        : `o dia ${date.split("-").reverse().slice(0, 2).join("/")}`;
    return { date, label };
  }
  for (const [name, weekday] of Object.entries(WEEKDAYS)) {
    if (!new RegExp(`\\b${name}\\b`).test(text)) continue;
    const current = new Date(`${today}T12:00:00`).getDay();
    return {
      date: plusDays(today, (weekday - current + 7) % 7),
      label:
        weekday === 6 || weekday === 0
          ? `o ${name === "sabado" ? "sábado" : name}`
          : `a ${name.replace("terca", "terça")}`,
    };
  }
  return null;
}

export function parseSpendUntil(message: string, today = localDate()): SpendUntil | null {
  const text = normalizeText(message);
  if (!/\b(posso|da pra|da para|consigo|pode|devo)\s+(gastar|torrar|usar)\b|\bquanto\s+(?:eu\s+)?(?:posso|da|consigo)\b/.test(text))
    return null;
  const target = parseTargetDate(text, today);
  if (!target) return null;
  const placeMatch = text.match(/\b(?:no|na|em)\s+(shopping|mercado|feira|restaurante|bar|cinema|show|praia|viagem|loja|farmacia|posto|balada|parque|festa)\b/);
  return { ...target, place: placeMatch?.[1] ?? null };
}

/* ---------- Saldo previsto numa data ---------- */

/** "qual o saldo eu vou ter no dia 18", "quanto vai sobrar no fim do mês". */
export function parseBalanceOn(
  message: string,
  today = localDate(),
): { date: string; label: string } | null {
  const text = normalizeText(message);
  if (
    !/\bsaldo\b|\bquanto\s+(?:de\s+dinheiro\s+)?(?:eu\s+)?(?:vou|vai|irei|iria)\s+(?:ter|sobrar|ficar)|\bquanto\s+(?:vai\s+)?sobra(?:r)?\b|\bterei\b|\bvou\s+ter\s+quanto\b|\bvai\s+sobrar\b/.test(text)
  )
    return null;
  return parseTargetDate(text, today);
}

export function nextMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function dayDiff(a: string, b: string) {
  return Math.round(
    (new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86_400_000,
  );
}

/* ---------- Movimentos previstos e folga até uma data ---------- */

export type UpcomingMove = {
  description: string;
  amount: number;
  kind: "income" | "expense";
  date: string;
  late: boolean;
};

/**
 * Lançamentos pendentes (fora do cartão) e recorrentes que ainda não viraram
 * lançamento, até `to`. Com `includeLate`, entram também os atrasados.
 */
export function upcomingMoves(
  data: FinanceData,
  to: string,
  today = localDate(),
  { from = today, includeLate = true }: { from?: string; includeLate?: boolean } = {},
): UpcomingMove[] {
  const creditIds = new Set(
    data.accounts.filter((a) => a.type === "CREDIT").map((a) => a.id),
  );
  const moves: UpcomingMove[] = [];
  for (const t of data.transactions) {
    if (t.status !== "pending" || (t.kind !== "income" && t.kind !== "expense"))
      continue;
    if (t.accountId && creditIds.has(t.accountId)) continue;
    if (t.date > to) continue;
    const late = t.date < today;
    if (late ? !includeLate : t.date < from) continue;
    moves.push({ description: t.description, amount: t.amount, kind: t.kind, date: t.date, late });
  }
  // Recorrentes (salário, aluguel...) que ainda não viraram lançamento.
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
    for (const kind of ["income", "expense"] as const) {
      const cycle = recurringCycle(data, month, kind);
      for (const row of [...cycle.fixed, ...cycle.installments]) {
        if (
          row.transactionId ||
          row.status === "paid" ||
          row.date < from ||
          row.date < today ||
          row.date > to ||
          (row.accountId && creditIds.has(row.accountId))
        )
          continue;
        moves.push({ description: row.description, amount: row.amount, kind, date: row.date, late: false });
      }
    }
  }
  return moves.sort((a, b) => a.date.localeCompare(b.date));
}

export type SpendRoom = {
  /** Cabe gastar sem estourar o limite do mês nem ficar no vermelho. */
  free: number;
  /** Saldo em conta hoje. */
  inAccount: number;
  /** Contas (saídas pendentes) de hoje até a data. */
  bills: number;
  /** Entradas previstas de hoje até a data. */
  incoming: number;
  /** Saldo na data, depois das contas e entradas. */
  afterBills: number;
  days: number;
  sameMonth: boolean;
  limitSet: boolean;
  remaining: number;
  monthLabel: string;
};

export function spendRoom(data: FinanceData, date: string, today = localDate()): SpendRoom {
  const pace = paceInsight(data, today.slice(0, 7));
  const days = Math.max(1, dayDiff(today, date) + 1);
  const sameMonth = date.slice(0, 7) === today.slice(0, 7);
  // Contas atrasadas também saem da conta: entram na folga.
  const moves = upcomingMoves(data, date, today);
  const bills = moves.filter((m) => m.kind === "expense").reduce((s, m) => s + m.amount, 0);
  const incoming = moves.filter((m) => m.kind === "income").reduce((s, m) => s + m.amount, 0);
  const inAccount = cashBalance(data, today);
  const afterBills = inAccount + incoming - bills;
  let free = Math.max(0, afterBills);
  if (!pace.empty) {
    const budgetDays = sameMonth ? days : Math.max(1, pace.daysLeft);
    const byLimit = Math.max(
      0,
      Math.min(pace.remaining, pace.dailyAllowance * budgetDays) - bills,
    );
    free = Math.min(byLimit, free);
  }
  return {
    free,
    inAccount,
    bills,
    incoming,
    afterBills,
    days,
    sameMonth,
    limitSet: !pace.empty,
    remaining: pace.remaining,
    monthLabel: pace.monthLabel,
  };
}

export function spendUntilReply(
  data: FinanceData,
  target: SpendUntil,
  today = localDate(),
) {
  const room = spendRoom(data, target.date, today);
  const place = target.place ? ` no ${target.place}` : "";
  const billsNote =
    room.bills > 0
      ? `Até lá vencem ${money(room.bills)} de contas.`
      : "Não tem conta vencendo até lá.";
  const accountNote =
    room.afterBills > 0
      ? `Em conta você tem ${money(room.inAccount)}; tirando as contas, sobram ${money(room.afterBills)}. Esse é o máximo sem ficar no vermelho.`
      : `Em conta você tem ${money(room.inAccount)}, que não cobre as contas até lá: faltam ${money(-room.afterBills)}.`;

  if (!room.limitSet)
    return `Até ${target.label}: ${billsNote} ${accountNote} Defina o limite do mês na Visão geral pra eu te dizer quanto dá pra gastar sem apertar.`;

  const limitNote =
    room.remaining > 0
      ? `Do limite de ${room.monthLabel} ainda restam ${money(room.remaining)}.`
      : `O limite de ${room.monthLabel} já passou ${money(-room.remaining)}.`;
  const monthNote = room.sameMonth
    ? ""
    : " Contei só o que sobra deste mês, porque o limite do próximo ainda não começou.";

  if (room.free > 0) {
    const perDay =
      room.days > 1 ? ` Isso dá uns ${money(Math.round(room.free / room.days))} por dia.` : "";
    return `Até ${target.label} você pode gastar uns ${money(room.free)}${place} sem estourar o mês.${perDay} ${limitNote} ${billsNote}${monthNote}`;
  }
  return `Pelo limite do mês, até ${target.label} o ideal é gastar ${money(0)}${place}, meu bem. ${limitNote} ${billsNote} ${accountNote}`;
}

/** "o dia 18" → "No dia 18"; "a sexta" → "Na sexta"; "amanhã" → "Amanhã". */
export function whenLabel(label: string) {
  return /^o /.test(label)
    ? `No ${label.slice(2)}`
    : /^a /.test(label)
      ? `Na ${label.slice(2)}`
      : titleCase(label);
}

export function balanceOnReply(
  data: FinanceData,
  target: { date: string; label: string },
  today = localDate(),
) {
  const now = cashBalance(data, today);
  if (target.date <= today)
    return `Hoje você tem ${money(now)} em conta, meu bem.`;
  const pending = upcomingMoves(data, target.date, today);
  const incoming = pending
    .filter((t) => t.kind === "income")
    .reduce((sum, t) => sum + t.amount, 0);
  const bills = pending.filter((t) => t.kind === "expense");
  const outgoing = bills.reduce((sum, t) => sum + t.amount, 0);
  const late = bills.filter((t) => t.late).reduce((sum, t) => sum + t.amount, 0);
  const projected = now + incoming - outgoing;
  const biggest = [...bills].sort((a, b) => b.amount - a.amount)[0];

  const when = whenLabel(target.label);
  const head =
    projected >= 0
      ? `${when} você deve ter uns ${money(projected)} em conta, meu bem.`
      : `${when} a conta deve ficar negativa em ${money(-projected)}, meu bem.`;
  const parts = [`Hoje são ${money(now)}.`];
  if (incoming > 0) parts.push(`Até lá entram ${money(incoming)}.`);
  if (outgoing > 0) {
    const count = bills.length === 1 ? "1 conta" : `${bills.length} contas`;
    const biggestNote = biggest
      ? `, a maior é ${biggest.description} (${money(biggest.amount)})`
      : "";
    parts.push(`Saem ${money(outgoing)} de ${count}${biggestNote}.`);
  } else {
    parts.push("Não tem conta pra pagar até lá.");
  }
  if (late > 0) parts.push(`Contei ${money(late)} de contas atrasadas como pagas até lá.`);
  parts.push("Fora isso, só entra o que você lançar.");
  return `${head} ${parts.join(" ")}`;
}
