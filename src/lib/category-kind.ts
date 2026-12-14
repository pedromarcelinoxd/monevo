import type { Category, FinanceData } from "./types";

/**
 * Em que tipo de lançamento a categoria aparece.
 * Quando o usuário não escolheu (kind nulo), o tipo é deduzido pelo nome e
 * pelo uso nos lançamentos.
 */
export type CategoryKind = "expense" | "income" | "both";

export const CATEGORY_KIND_LABELS: Record<CategoryKind, string> = {
  expense: "Saídas",
  income: "Entradas",
  both: "Ambas",
};

const ALWAYS_BOTH = /^(sem categoria|outros)$/i;
/** Categorias de movimentação entre contas: só aparecem em transferências. */
const TRANSFER_NAME = /^(transfer[eê]ncias?|cofrinho)$/i;
const INCOME_NAME =
  /sal[aá]rio|renda\b|rendimento|receita|freela|reembolso|pr[oó][- ]?labore|dividendo|juros|b[oô]nus|f[eé]rias|cashback|estorno|venda|presente recebido|mesada/i;

export function inferCategoryKind(
  name: string,
  usage?: { income: number; expense: number },
): CategoryKind {
  if (ALWAYS_BOTH.test(name.trim())) return "both";
  if (INCOME_NAME.test(name)) return "income";
  if (usage && usage.income > usage.expense) return "income";
  return "expense";
}

/** Tipo efetivo de cada categoria (pelo nome), considerando a escolha do usuário. */
export function categoryKinds(data: Pick<FinanceData, "categories" | "transactions">) {
  const usage = new Map<string, { income: number; expense: number }>();
  for (const t of data.transactions) {
    if (t.kind !== "income" && t.kind !== "expense") continue;
    const u = usage.get(t.category) ?? { income: 0, expense: 0 };
    u[t.kind] += 1;
    usage.set(t.category, u);
  }
  const kinds = new Map<string, CategoryKind>();
  for (const c of data.categories)
    kinds.set(c.name, effectiveKind(c, usage.get(c.name)));
  // Nomes usados em lançamentos que não têm cadastro de categoria.
  for (const [name, u] of usage)
    if (!kinds.has(name)) kinds.set(name, inferCategoryKind(name, u));
  return kinds;
}

function effectiveKind(
  category: Pick<Category, "name" | "kind">,
  usage?: { income: number; expense: number },
): CategoryKind {
  return category.kind ?? inferCategoryKind(category.name, usage);
}

/** A categoria serve para este tipo de lançamento? Transferências aceitam todas. */
export function categoryFits(
  kind: CategoryKind | undefined,
  txKind: string,
  name = "",
) {
  if (txKind !== "income" && txKind !== "expense") return true;
  if (TRANSFER_NAME.test(name.trim())) return false;
  return !kind || kind === "both" || kind === txKind;
}
