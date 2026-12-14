import { normalizeText } from "@/lib/categorize";
import {
  KEYWORD_CATEGORIES,
  WEEKDAYS,
  parseAmount,
  parseTargetDate,
  plusDays,
  spendRoom,
  upcomingMoves,
} from "@/lib/clara-quick-entry";
import { localDate, money } from "@/lib/format";
import type { FinanceData, Transaction } from "@/lib/types";

/**
 * Compreensão das mensagens da Clara, sem IA: corrige abreviações e erros de
 * digitação, entende períodos e datas soltos na frase e responde às perguntas
 * mais comuns sobre gastos, entradas, contas e "dá pra comprar?".
 */

/* ---------- Abreviações e erros de digitação ---------- */

const ABBREVIATIONS: Record<string, string> = {
  qto: "quanto",
  qnt: "quanto",
  qnto: "quanto",
  qt: "quanto",
  qts: "quantos",
  qnts: "quantos",
  vc: "você",
  voce: "você",
  vcs: "vocês",
  hj: "hoje",
  amnh: "amanhã",
  amanha: "amanhã",
  sab: "sábado",
  sabado: "sábado",
  dom: "domingo",
  td: "tudo",
  tb: "também",
  tbm: "também",
  pq: "porque",
  q: "que",
  oq: "o que",
  msm: "mesmo",
  mt: "muito",
  mto: "muito",
  dps: "depois",
  agr: "agora",
  mes: "mês",
  ja: "já",
  proximo: "próximo",
  proxima: "próxima",
  salario: "salário",
  terca: "terça",
  ate: "até",
  tô: "estou",
  to: "estou",
  tá: "está",
  ta: "está",
  dinheiros: "dinheiro",
  rs: "reais",
  conto: "reais",
  contos: "reais",
  pila: "reais",
  pilas: "reais",
};

/** Palavras que valem a pena corrigir quando chegam com um erro de digitação. */
const VOCABULARY = [
  "saldo",
  "quanto",
  "quantos",
  "gastei",
  "gastar",
  "gastos",
  "sobrar",
  "recebi",
  "paguei",
  "comprei",
  "comprar",
  "mercado",
  "salário",
  "sábado",
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "amanhã",
  "semana",
  "patrimônio",
  "investimentos",
  "dinheiro",
  "fatura",
  "categoria",
  "vencer",
  "vencem",
  "passado",
  "próximo",
  "dezembro",
  "janeiro",
  "fevereiro",
  "novembro",
  "outubro",
  "setembro",
];
/** Palavras reais próximas do vocabulário, que não podem ser "corrigidas". */
const KEEP = new Set(
  [
    "posto",
    "gosto",
    "gasto",
    "gasta",
    "gastou",
    "conto",
    "conta",
    "contas",
    "quarto",
    "quanta",
    "quantas",
    "semanas",
    "saldos",
    "sobra",
    "sobrou",
    "receber",
    "recebeu",
    "pagar",
    "pagou",
    "compra",
    "compras",
    "comprou",
    "mercados",
    "sexto",
    "quinto",
    "segundo",
    "faturas",
    "vence",
    "venceu",
    "passada",
    "passados",
    "proxima",
  ].map(normalizeText),
);

function distance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  // Troca de duas letras vizinhas ("qaunto") conta como um erro só.
  if (a.length === b.length) {
    const diff = [...a].map((ch, i) => (ch === b[i] ? -1 : i)).filter((i) => i >= 0);
    if (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]])
      return 1;
  }
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}

const VOCAB_KEYS = VOCABULARY.map((word) => ({ word, key: normalizeText(word) }));

function fixWord(word: string) {
  const key = normalizeText(word);
  if (ABBREVIATIONS[key] && word.length <= 8) return ABBREVIATIONS[key];
  if (key.length < 5 || KEEP.has(key) || /\d/.test(key)) return word;
  if (VOCAB_KEYS.some((v) => v.key === key)) return word;
  const limit = key.length >= 8 ? 2 : 1;
  const close = VOCAB_KEYS.filter((v) => distance(key, v.key) <= limit);
  return close.length === 1 ? close[0].word : word;
}

/** "qto vc acha q sobra hj" → "quanto você acha que sobra hoje". */
export function fixMessage(message: string) {
  return message.replace(/[\p{L}]+/gu, (word) => fixWord(word));
}

/* ---------- Períodos (passado) ---------- */

export type Period = { from: string; to: string; label: string };

const MONTHS = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const MONTH_LABELS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function monthBounds(year: number, monthIndex: number) {
  const from = `${year}-${String(monthIndex + 1).padStart(2, "0")}-01`;
  const last = new Date(year, monthIndex + 1, 0).getDate();
  return { from, to: `${from.slice(0, 8)}${String(last).padStart(2, "0")}` };
}

function weekStart(iso: string) {
  const day = new Date(`${iso}T12:00:00`).getDay();
  return plusDays(iso, -((day + 6) % 7)); // segunda-feira
}

/** Período citado: hoje, ontem, essa semana, semana passada, últimos 7 dias, novembro, esse ano... */
export function parsePeriod(message: string, today = localDate()): Period | null {
  const text = normalizeText(message);
  const [y, m] = today.split("-").map(Number);
  if (/\banteontem\b/.test(text)) {
    const d = plusDays(today, -2);
    return { from: d, to: d, label: "anteontem" };
  }
  if (/\bontem\b/.test(text)) {
    const d = plusDays(today, -1);
    return { from: d, to: d, label: "ontem" };
  }
  if (/\bhoje\b/.test(text)) return { from: today, to: today, label: "hoje" };
  const lastDays = text.match(/\b(?:ultimos|ultimas|nos ultimos)\s+(\d{1,3})\s+dias\b/);
  if (lastDays) {
    const n = Number(lastDays[1]);
    return { from: plusDays(today, -(n - 1)), to: today, label: `nos últimos ${n} dias` };
  }
  if (/\bsemana passada\b|\bultima semana\b/.test(text)) {
    const start = plusDays(weekStart(today), -7);
    return { from: start, to: plusDays(start, 6), label: "na semana passada" };
  }
  if (/\b(?:essa|esta|nessa|nesta)\s+semana\b/.test(text))
    return { from: weekStart(today), to: today, label: "nesta semana" };
  if (/\bfim de semana\b|\bfds\b/.test(text)) {
    const sunday = plusDays(weekStart(today), -1);
    return { from: plusDays(sunday, -1), to: sunday, label: "no fim de semana" };
  }
  if (/\b(?:mes passado|mes anterior|ultimo mes)\b/.test(text)) {
    const prev = new Date(y, m - 2, 1, 12);
    const b = monthBounds(prev.getFullYear(), prev.getMonth());
    return { ...b, label: `no mês passado (${MONTH_LABELS[prev.getMonth()]})` };
  }
  if (/\b(?:esse|este|neste|nesse)\s+ano\b/.test(text))
    return { from: `${y}-01-01`, to: today, label: `em ${y}` };
  if (/\bano passado\b/.test(text))
    return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: `em ${y - 1}` };
  const since = text.match(/\bdesde (?:o )?dia\s+(\d{1,2})\b/);
  if (since) {
    const d = `${today.slice(0, 8)}${since[1].padStart(2, "0")}`;
    if (d <= today) return { from: d, to: today, label: `desde o dia ${Number(since[1])}` };
  }
  for (let i = 0; i < MONTHS.length; i++) {
    if (!new RegExp(`\\b${MONTHS[i]}\\b`).test(text)) continue;
    const yearMatch = text.match(/\b(20\d{2})\b/);
    let year = yearMatch ? Number(yearMatch[1]) : y;
    if (!yearMatch && i + 1 > m) year -= 1;
    const b = monthBounds(year, i);
    return { ...b, to: b.to > today ? today : b.to, label: `em ${MONTH_LABELS[i]}` };
  }
  if (/\b(?:esse|este|neste|nesse|no)\s+mes\b|\bmes (?:atual|corrente)\b/.test(text))
    return { from: `${today.slice(0, 8)}01`, to: today, label: "neste mês" };
  const day = text.match(/\bdia\s+(\d{1,2})\b/);
  if (day) {
    const d = `${today.slice(0, 8)}${day[1].padStart(2, "0")}`;
    if (d <= today) return { from: d, to: d, label: `no dia ${Number(day[1])}` };
  }
  for (const [name, weekday] of Object.entries(WEEKDAYS)) {
    if (!new RegExp(`\\b(?:na|no|nessa|nesse|ultima|ultimo)\\s+${name}\\b`).test(text)) continue;
    const current = new Date(`${today}T12:00:00`).getDay();
    const back = (current - weekday + 7) % 7 || 7;
    const d = plusDays(today, -back);
    return { from: d, to: d, label: `${weekday === 6 || weekday === 0 ? "no" : "na"} ${name.replace("sabado", "sábado").replace("terca", "terça")}` };
  }
  return null;
}

/* ---------- Foco: categoria ou loja ---------- */

export type Focus = { category: string | null; term: string | null; label: string | null };

const STOP = new Set(
  "o a os as um uma de do da dos das no na nos nas em com pra para por que eu meu minha mes semana ano dia hoje ontem quanto quantos gastei gasto gastos paguei total foi esse este essa esta nesse neste passado passada ultimo ultima ultimos ultimas dias reais clara niko janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro segunda terca quarta quinta sexta sabado domingo semana mes ano fim".split(
    " ",
  ),
);

/** "com mercado" → categoria Alimentação; "no ifood" → lançamentos com "ifood". */
export function resolveFocus(message: string, data: FinanceData): Focus {
  const text = normalizeText(message);
  const categories = new Map<string, string>();
  for (const c of data.categories) categories.set(normalizeText(c.name), c.name);
  for (const t of data.transactions)
    if (t.category) categories.set(normalizeText(t.category), t.category);

  let best: string | null = null;
  for (const [key, name] of categories) {
    if (key.length < 3 || key === "sem categoria") continue;
    if (new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text))
      if (!best || key.length > normalizeText(best).length) best = name;
  }
  if (best) return { category: best, term: null, label: best };

  // Palavra depois de "com/no/na/em/de": loja ou descrição dos lançamentos.
  const after = text.match(/\b(?:com|no|na|nos|nas|em|de|do|da)\s+([a-z0-9][a-z0-9 ]{1,30})/g) ?? [];
  for (const chunk of after) {
    const words = chunk.split(/\s+/).slice(1).filter((w) => !STOP.has(w));
    if (!words.length) continue;
    const word = words[0];
    if (word.length < 3) continue;
    const hits = data.transactions.filter((t) =>
      normalizeText(t.description).includes(word),
    );
    if (hits.length) {
      const sample = hits[0].description.split(/\s+/)[0];
      return { category: null, term: word, label: sample };
    }
    for (const [pattern, candidates] of KEYWORD_CATEGORIES) {
      if (!pattern.test(word)) continue;
      for (const candidate of candidates) {
        const name = categories.get(normalizeText(candidate));
        if (name) return { category: name, term: null, label: name };
      }
    }
  }
  return { category: null, term: null, label: null };
}

function matchesFocus(t: Transaction, focus: Focus) {
  if (focus.category) return t.category === focus.category;
  if (focus.term) return normalizeText(t.description).includes(focus.term);
  return true;
}

/* ---------- Perguntas ---------- */

const SPENT_QUESTION =
  /\b(?:quanto|quantos|qual|quais|total|soma|o que|oque)\b[^?]*\b(?:gastei|gastamos|gasto|gastos|paguei|pagamos|saiu|sairam|despesas?|torrei)\b|\b(?:gastos?|despesas?)\s+(?:de|do|da|com|no|na)\b|\bgastei\s+quanto\b/;
const EARNED_QUESTION =
  /\b(?:quanto|qual|total|soma)\b[^?]*\b(?:recebi|ganhei|entrou|entraram|entradas?|caiu|recebemos)\b|\bentradas?\s+(?:de|do|da)\b|\brecebi\s+quanto\b/;
const BILLS_QUESTION =
  /\b(?:vence|vencem|vencer|vencendo|a pagar|pra pagar|para pagar|tenho que pagar|preciso pagar|contas?)\b/;
const AFFORD_QUESTION =
  /\b(?:posso|da pra|da para|consigo|cabe|tenho dinheiro|tenho grana|rola|compensa)\b/;

function sum(rows: { amount: number }[]) {
  return rows.reduce((total, row) => total + row.amount, 0);
}

function shortDate(iso: string) {
  return iso.split("-").reverse().slice(0, 2).join("/");
}

function topItems(rows: Transaction[], n = 3) {
  return [...rows]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n)
    .map((row) => `${row.description} (${money(row.amount)})`)
    .join(", ");
}

/** "quanto gastei com mercado semana passada", "gastos de ontem", "quanto paguei de uber em novembro". */
export function spentReply(message: string, data: FinanceData, today = localDate()) {
  const text = normalizeText(message);
  if (!SPENT_QUESTION.test(text) || /\bonde\b|\bmaior\b|\bmais caro\b|\bpor dia\b|\bmedia\b/.test(text)) return null;
  const period =
    parsePeriod(text, today) ?? { from: `${today.slice(0, 8)}01`, to: today, label: "neste mês" };
  const focus = resolveFocus(text, data);
  const rows = data.transactions.filter(
    (t) =>
      t.kind === "expense" &&
      t.currency === "BRL" &&
      t.date >= period.from &&
      t.date <= period.to &&
      matchesFocus(t, focus),
  );
  const what = focus.label ? ` com ${focus.label}` : "";
  if (!rows.length)
    return `Não achei gastos${what} ${period.label}, meu bem.`;
  const count = rows.length === 1 ? "1 lançamento" : `${rows.length} lançamentos`;
  const top = rows.length > 1 ? ` Os maiores: ${topItems(rows)}.` : "";
  return `${titleFirst(period.label)} você gastou ${money(sum(rows))}${what}, em ${count}.${top}`;
}

/** "quanto recebi esse mês", "quanto entrou de freela em novembro". */
export function earnedReply(message: string, data: FinanceData, today = localDate()) {
  const text = normalizeText(message);
  if (!EARNED_QUESTION.test(text)) return null;
  const period =
    parsePeriod(text, today) ?? { from: `${today.slice(0, 8)}01`, to: today, label: "neste mês" };
  const focus = resolveFocus(text, data);
  const rows = data.transactions.filter(
    (t) =>
      t.kind === "income" &&
      t.currency === "BRL" &&
      t.date >= period.from &&
      t.date <= period.to &&
      matchesFocus(t, focus),
  );
  const what = focus.label ? ` de ${focus.label}` : "";
  if (!rows.length) return `Não achei entradas${what} ${period.label}, meu bem.`;
  const top = rows.length > 1 ? ` As maiores: ${topItems(rows)}.` : "";
  return `${titleFirst(period.label)} entraram ${money(sum(rows))}${what}.${top}`;
}

function titleFirst(value: string) {
  return value.charAt(0).toLocaleUpperCase("pt-BR") + value.slice(1);
}

/** Período futuro para contas: hoje, amanhã, essa semana, semana que vem, esse mês, até sexta... */
function futurePeriod(text: string, today: string): Period | null {
  const [y, m] = today.split("-").map(Number);
  if (/\bhoje\b/.test(text)) return { from: today, to: today, label: "hoje" };
  const nextDays = text.match(/\bproximos\s+(\d{1,3})\s+dias\b/);
  if (nextDays)
    return { from: today, to: plusDays(today, Number(nextDays[1])), label: `nos próximos ${nextDays[1]} dias` };
  if (/\bsemana que vem\b|\bproxima semana\b/.test(text)) {
    const start = plusDays(weekStart(today), 7);
    return { from: start, to: plusDays(start, 6), label: "na semana que vem" };
  }
  if (/\b(?:essa|esta|nessa|nesta)\s+semana\b/.test(text))
    return { from: today, to: plusDays(weekStart(today), 6), label: "nesta semana" };
  if (/\bmes que vem\b|\bproximo mes\b/.test(text)) {
    const next = new Date(y, m, 1, 12);
    return { ...monthBounds(next.getFullYear(), next.getMonth()), label: `em ${MONTH_LABELS[next.getMonth()]}` };
  }
  if (/\b(?:esse|este|neste|nesse)\s+mes\b|\bate o fim do mes\b/.test(text))
    return { from: today, to: monthBounds(y, m - 1).to, label: "até o fim do mês" };
  const target = parseTargetDate(text, today);
  if (target) {
    const until = /\bate\b/.test(text);
    return {
      from: until ? today : target.date,
      to: target.date,
      label: until ? `até ${target.label}` : target.label.replace(/^o /, "no ").replace(/^a /, "na "),
    };
  }
  return null;
}

/** "o que vence essa semana", "tenho conta pra pagar amanhã?", "contas até sexta". */
export function billsReply(message: string, data: FinanceData, today = localDate()) {
  const text = normalizeText(message);
  if (!BILLS_QUESTION.test(text)) return null;
  if (/\bsaldo\b|\bgastar\b|\bgastei\b/.test(text)) return null;
  const period = futurePeriod(text, today);
  if (!period) return null;
  const moves = upcomingMoves(data, period.to, today, { from: period.from, includeLate: false })
    .filter((row) => row.kind === "expense");
  const late = upcomingMoves(data, today, today)
    .filter((row) => row.kind === "expense" && row.late);
  const lateNote = late.length
    ? ` E tem ${money(sum(late))} de contas atrasadas.`
    : "";
  if (!moves.length) return `Nada pra pagar ${period.label}, meu bem.${lateNote}`;
  const list = moves
    .slice(0, 5)
    .map((row) => `${row.description} ${money(row.amount)} (${shortDate(row.date)})`)
    .join(", ");
  const more = moves.length > 5 ? ` e mais ${moves.length - 5}` : "";
  const count = moves.length === 1 ? "vence 1 conta" : `vencem ${moves.length} contas`;
  return `${titleFirst(period.label)} ${count}, total de ${money(sum(moves))}: ${list}${more}.${lateNote}`;
}

/** "posso comprar um tênis de 300?", "dá pra gastar 200 no sábado?", "consigo pagar 500 dia 20?". */
export function affordReply(message: string, data: FinanceData, today = localDate()) {
  const text = normalizeText(message);
  if (!AFFORD_QUESTION.test(text)) return null;
  const amount = parseAmount(text.replace(/\bdia\s+\d{1,2}\b/g, " "));
  if (!amount) return null;
  const target = parseTargetDate(text, today) ?? { date: today, label: "hoje" };
  const room = spendRoom(data, target.date, today);
  const when = target.date === today ? "hoje" : `até ${target.label}`;
  const value = money(amount.cents);
  if (amount.cents <= room.free)
    return `Dá sim, meu bem. ${titleFirst(when)} cabem uns ${money(room.free)} sem estourar o mês; gastando ${value}, ainda sobram ${money(room.free - amount.cents)}.`;
  if (amount.cents <= room.afterBills) {
    const over = room.limitSet
      ? `passa do limite do mês em ${money(amount.cents - room.free)}`
      : "aperta";
    return `Dá, mas ${over}. ${titleFirst(when)}, depois das contas, sobram ${money(room.afterBills)} em conta, então você não fica no vermelho. Se puder esperar, melhor.`;
  }
  return `Melhor não, meu bem: ${when}, depois das contas, sobram só ${money(Math.max(0, room.afterBills))} em conta. Faltariam ${money(amount.cents - Math.max(0, room.afterBills))} pra ${value}.`;
}

/** "qual foi meu último gasto?", "o que eu lancei por último?". */
export function lastEntryReply(message: string, data: FinanceData, today = localDate()) {
  const text = normalizeText(message);
  if (!/\bultim[oa]s?\b|\bpor ultimo\b/.test(text)) return null;
  if (!/\b(gasto|gastei|compra|lancamento|lancei|despesa|entrada|recebi|paguei)\b/.test(text)) return null;
  const income = /\b(entrada|recebi)\b/.test(text);
  const rows = data.transactions
    .filter((t) => (income ? t.kind === "income" : t.kind === "expense") && t.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date));
  const last = rows[0];
  if (!last) return "Ainda não tem lançamento, meu bem.";
  return `${income ? "A última entrada" : "O último gasto"} foi ${last.description}, ${money(last.amount)} em ${shortDate(last.date)} (${last.category}).`;
}

/** "gastei mais que mês passado?", "comparado ao mês passado". */
export function compareReply(message: string, data: FinanceData, today = localDate()) {
  const text = normalizeText(message);
  if (!/\b(mais|menos)\s+(?:do\s+)?que\b|\bcompar|\bdiferenca\b/.test(text)) return null;
  if (!/\bmes passado\b|\bmes anterior\b|\bultimo mes\b/.test(text)) return null;
  const income = /\b(recebi|ganhei|entrou|entradas?)\b/.test(text);
  const kind = income ? "income" : "expense";
  const focus = resolveFocus(text, data);
  const [y, m] = today.split("-").map(Number);
  const prev = new Date(y, m - 2, 1, 12);
  const prevBounds = monthBounds(prev.getFullYear(), prev.getMonth());
  const day = Number(today.slice(8, 10));
  const prevTo = `${prevBounds.to.slice(0, 8)}${String(Math.min(day, Number(prevBounds.to.slice(8)))).padStart(2, "0")}`;
  const total = (from: string, to: string) =>
    sum(
      data.transactions.filter(
        (t) => t.kind === kind && t.currency === "BRL" && t.date >= from && t.date <= to && matchesFocus(t, focus),
      ),
    );
  const now = total(`${today.slice(0, 8)}01`, today);
  const before = total(prevBounds.from, prevTo);
  const verb = income ? "recebeu" : "gastou";
  const what = focus.label ? ` com ${focus.label}` : "";
  const diff = now - before;
  const trend =
    diff === 0
      ? "o mesmo"
      : `${money(Math.abs(diff))} a ${diff > 0 ? "mais" : "menos"}`;
  return `Até hoje você ${verb} ${money(now)}${what} neste mês. No mesmo ponto de ${MONTH_LABELS[prev.getMonth()]} foram ${money(before)}: ${trend}.`;
}

/* ---------- Continuações ---------- */

/** "qual valor?", "quanto?", "e aí, quanto dá?": pede o número da pergunta anterior. */
export const VAGUE_FOLLOW_UP =
  /^(?:e\s+)?(?:a[ií],?\s+)?(?:mas\s+)?(?:qual|quanto|quantos)(?:\s+(?:o|é|e|eh|seria|fica|dá|da))?(?:\s+(?:o\s+)?(?:valor|numero|número|total))?(?:\s+(?:então|entao|exato|certinho))?\s*\??$/i;

const DATE_PHRASE =
  /\b(?:(?:no|na|em|ate|pra|para)\s+)?(?:(?:o|a)\s+)?(?:dia\s+\d{1,2}(?:\/\d{1,2})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|depois de amanha|amanha|hoje|ontem|anteontem|fim do mes|final do mes|fim de semana|sabado|domingo|segunda|terca|quarta|quinta|sexta|(?:essa|esta|nessa|nesta)\s+semana|semana que vem|proxima semana|semana passada|mes passado|mes que vem|proximo mes|(?:esse|este|neste|nesse)\s+mes|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/g;

/**
 * "e no dia 25?" depois de "qual o saldo no dia 18" → "qual o saldo no dia 25".
 * Devolve null quando a mensagem não é uma continuação só com outra data.
 */
export function onlyDate(message: string) {
  const text = normalizeText(message).trim();
  if (!/^e\s/.test(text)) return null;
  const rest = text.replace(/^e\s+/, "").replace(/[?!.]+$/, "").trim();
  const leftover = rest.replace(DATE_PHRASE, " ").replace(/\s+/g, " ").trim();
  return rest && !leftover ? rest : null;
}

export function carryOverDate(message: string, history: string[]) {
  const rest = onlyDate(message);
  if (!rest) return null;
  // Só a pergunta imediatamente anterior, e só se ela tinha uma data.
  const previous = normalizeText(history[history.length - 1] ?? "");
  if (!new RegExp(DATE_PHRASE.source).test(previous)) return null;
  const base = previous.replace(DATE_PHRASE, " ").replace(/\s+/g, " ").trim();
  return `${base} ${rest}`;
}

/** "como estou esse mês?", "tô gastando muito?", "estou bem?". */
export function wantsHowAmI(message: string) {
  const text = normalizeText(message);
  return (
    /\bcomo\s+(?:eu\s+)?(?:estou|esta|tao|estao|vai|vao|anda|andam)\b(?!.*\b(?:metas?|objetivos?)\b)/.test(text) ||
    /\b(?:estou|to)\s+(?:gastando|indo)\s+(?:muito|bem|mal|demais)\b/.test(text) ||
    /\b(?:estou|to)\s+(?:bem|mal|no vermelho|apertad[oa])\b/.test(text)
  );
}

