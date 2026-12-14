import { localDate, money } from "@/lib/format";
import { cashBalance } from "@/lib/monevo";
import { plusDays, upcomingMoves } from "@/lib/clara-quick-entry";
import type { FinanceData } from "@/lib/types";

/** Mensagem do chat mandada para a IA (só texto). */
export type ClaraAiTurn = { role: "user" | "assistant"; text: string };

const MAX_RECENT = 40;

/**
 * Resumo em texto dos dados do usuário para a IA responder com números reais.
 * Fica curto de propósito: saldos, mês atual por categoria, contas a vencer,
 * últimos lançamentos, metas e plano do mês.
 */
export function buildClaraAiContext(data: FinanceData, today = localDate()) {
  const month = today.slice(0, 7);
  const lines: string[] = [`Hoje: ${today}.`];

  lines.push(`Saldo em conta (entradas menos saídas pagas, mais contas manuais): ${money(cashBalance(data, today))}.`);
  if (data.accounts.length) {
    lines.push("Contas:");
    for (const a of data.accounts.slice(0, 15)) {
      const credit = a.creditLimit != null ? ` (cartão, limite ${money(a.creditLimit, a.currency)})` : "";
      lines.push(`- ${a.name} [${a.type}]: ${money(a.balance, a.currency)}${credit}`);
    }
  }

  const monthRows = data.transactions.filter(
    (t) => t.currency === "BRL" && t.date.startsWith(month) && t.date <= today,
  );
  const spent = monthRows.filter((t) => t.kind === "expense");
  const earned = monthRows.filter((t) => t.kind === "income");
  const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + Math.abs(r.amount), 0);
  lines.push(`Mês ${month} até hoje: gastos ${money(sum(spent))}, entradas ${money(sum(earned))}.`);
  const byCategory = new Map<string, number>();
  for (const t of spent) byCategory.set(t.category || "Sem categoria", (byCategory.get(t.category || "Sem categoria") ?? 0) + Math.abs(t.amount));
  if (byCategory.size) {
    lines.push("Gastos do mês por categoria:");
    for (const [name, value] of [...byCategory].sort((a, b) => b[1] - a[1]))
      lines.push(`- ${name}: ${money(value)}`);
  }

  const plan = data.plans?.[month] ?? data.plan;
  if (plan?.monthlyLimit)
    lines.push(`Limite de gastos do mês: ${money(plan.monthlyLimit)}. Meta de guardar: ${money(plan.monthlySavings)}.`);

  const moves = upcomingMoves(data, plusDays(today, 30), today);
  if (moves.length) {
    lines.push("Contas e entradas previstas (próximos 30 dias e atrasadas):");
    for (const m of moves.slice(0, 25))
      lines.push(`- ${m.date} ${m.kind === "income" ? "entrada" : "saída"} ${m.description}: ${money(m.amount)}${m.late ? " (atrasada)" : ""}`);
  }

  const recent = [...data.transactions]
    .filter((t) => t.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_RECENT);
  if (recent.length) {
    lines.push(`Últimos ${recent.length} lançamentos:`);
    for (const t of recent) {
      const kind = t.kind === "income" ? "entrada" : t.kind === "expense" ? "saída" : "transferência";
      lines.push(`- ${t.date} ${kind} ${t.description} [${t.category}]: ${money(Math.abs(t.amount), t.currency)}${t.status === "pending" ? " (pendente)" : ""}`);
    }
  }

  if (data.goals.length) {
    lines.push("Metas:");
    for (const g of data.goals.slice(0, 15))
      lines.push(`- ${g.name}: ${money(g.current)} de ${money(g.target)}${g.deadline ? ` até ${g.deadline}` : ""}${g.completed ? " (concluída)" : ""}`);
  }
  return lines.join("\n");
}

/**
 * Pergunta à IA no servidor. A resposta chega aos pedaços: `onText` recebe o
 * texto acumulado a cada pedaço. Sem chave ou com falha, devolve null.
 */
export async function askClaraAi(
  message: string,
  context: string,
  history: ClaraAiTurn[],
  onText?: (text: string) => void,
): Promise<string | null> {
  try {
    const res = await fetch("/api/clara/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, context, history }),
    });
    if (!res.ok || !res.body) return null;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.trim()) onText?.(text.trimStart());
    }
    text = (text + decoder.decode()).trim();
    return text || null;
  } catch {
    return null;
  }
}
