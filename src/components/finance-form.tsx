"use client";
import { DateField } from "./date-field";
import {
  CATEGORY_KIND_LABELS,
  categoryFits,
  categoryKinds,
  type CategoryKind,
} from "@/lib/category-kind";
import { Field as FormField, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/loader";
import { NumberInput } from "@/components/ui/number-input";
import { MoneyInput } from "@/components/ui/money-input";
import { type ReactNode, useState } from "react";
import { prepareGoalCelebration } from "@/lib/goal-celebration";
import { ArrowRight, Trash } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { categoryFieldOptions } from "@/components/category-mark";
import { FieldSelect } from "@/components/ui/field-select";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Input, inputClassName } from "@/components/ui/input";
import { ColorPicker } from "@/components/ui/color-picker";
import { GoalDeadlinePicker } from "./goal-deadline-picker";
import { CategoryImagePicker } from "./category-image-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollFade } from "@/components/ui/scroll-fade";
import { formatAccountLabel } from "@/lib/accounts";
import { formatMoneyInput, localDate, monthLabel, parseMoney } from "@/lib/format";
import { AnimatedLabel, MotionSegmentedControl } from "./finance-motion";
import type { FinanceData } from "@/lib/types";

export type FormState = {
  resource:
    | "transactions"
    | "categories"
    | "goals"
    | "investments"
    | "connections"
    | "plan"
    | "recurrings";
  record?: Record<string, unknown>;
  contribute?: boolean;
  kind?: string;
  month?: string;
};
export type MutateOptions = {
  /** Skip the success toast (e.g. goal celebration already confirms the save). */
  silent?: boolean;
};
export type Mutate = (
  resource: string,
  body: Record<string, unknown>,
  method?: string,
  options?: MutateOptions,
) => Promise<MutateResult>;
/** Resposta da API (o id do registro criado, por exemplo). */
export type MutateResult = { ok?: boolean; id?: string } | void;
export function FinanceForm({
  form,
  data,
  onClose,
  mutate,
  onOpenCategoryConfiguration,
}: {
  form: FormState;
  data: FinanceData;
  onClose: () => void;
  mutate: Mutate;
  onOpenCategoryConfiguration: (categoryId: string) => void;
}) {
  const row = form.record;
  // Um registro pré-preenchido sem id (ex.: nova conta a pagar) é criação, não edição.
  const editing = typeof row?.id === "string" && row.id !== "";
  const planMonth =
    form.month ||
    (typeof row?.month === "string" ? row.month : "") ||
    localDate().slice(0, 7);
  const [open, setOpen] = useState(true);
  const close = () => setOpen(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirmDelete, setConfirmDelete] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [configurationTarget, setConfigurationTarget] = useState<string | null>(
    null,
  );
  const [kind, setKind] = useState(String(row?.kind || form.kind || "expense"));
  // Dinheiro em espécie: a primeira conta manual do tipo dinheiro (a Carteira).
  const cashAccount = data.accounts.find((a) => a.manual && a.type === "CASH");
  const [payWith, setPayWith] = useState(
    cashAccount && row?.accountId === cashAccount.id ? "cash" : "account",
  );
  const otherAccounts = data.accounts.filter(
    (a) => a.currency === "BRL" && a.id !== cashAccount?.id,
  );
  // Sem conta escolhida, o lançamento entra no banco principal: a opção vazia leva o nome dele.
  const primary = data.accounts.find((a) => a.manual && a.main);
  const unassignedLabel = primary ? `${primary.name} (principal)` : "Conta principal";
  const [recurringType, setRecurringType] = useState(
    String(row?.type || "fixed"),
  );
  const titles = {
    transactions: editing ? "Editar lançamento" : "Novo lançamento",
    categories: row ? "Editar categoria" : "Nova categoria",
    goals: form.contribute
      ? "Atualizar progresso"
      : row
        ? "Editar meta"
        : "Nova meta",
    investments: row ? "Editar investimento" : "Novo investimento",
    connections: "Conectar Meu Pluggy",
    plan: `Planejamento · ${monthLabel(planMonth)}`,
    recurrings: row ? "Editar recorrência" : "Nova recorrência",
  };
  const isImported = row?.source === "pluggy";
  const moneyValue = (value: unknown) =>
    typeof value === "number" ? formatMoneyInput(value) : "";
  const kindsByCategory = categoryKinds(data);
  const filterByKind =
    form.resource === "transactions" || form.resource === "recurrings";
  const categorySuggestions = [
    ...new Set([
      ...data.categories.map((item) => item.name),
      ...data.transactions.map((item) => item.category).filter(Boolean),
    ]),
  ]
    .filter(
      (name) =>
        !filterByKind ||
        categoryFits(kindsByCategory.get(name), kind, name),
    )
    .concat(
      row?.category && kind === row?.kind ? [String(row.category)] : [],
    )
    .filter((name, index, all) => Boolean(name) && all.indexOf(name) === index)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  const categoryField = (
    <Field title="Categoria" name="category">
      <FieldSelect
        key={filterByKind ? kind : "all"}
        id="category"
        name="category"
        defaultValue={String(row?.category || "Sem categoria")}
        required
        options={categoryFieldOptions(categorySuggestions, {
          includeAll: false,
          categories: data.categories,
        })}
      />
    </Field>
  );
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (imageBusy) return;
    setBusy(true);
    setError("");
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const body: Record<string, unknown> = {
      ...fields,
      ...(editing ? { id: row?.id } : {}),
    };
    if (form.resource === "goals" && !form.contribute)
      body.completed = fields.completed === "true";
    const moneyFields = form.contribute
      ? ["contribution"]
      : form.resource === "transactions" || form.resource === "recurrings"
        ? ["amount"]
        : form.resource === "goals"
          ? ["target", "current"]
          : form.resource === "investments"
            ? ["balance", "invested"]
            : form.resource === "plan"
              ? [
                  "monthlyLimit",
                  "fixedCost",
                  "monthlySavings",
                  "expectedSalary",
                  "expectedFreelance",
                ]
              : [];
    for (const key of moneyFields) {
      const raw = String(fields[key] ?? "").trim();
      if (key === "invested" && !raw) {
        body[key] = null;
        continue;
      }
      body[key] = parseMoney(raw || "0");
      if (!Number.isSafeInteger(body[key])) {
        setError("Use valores como 1.500,00.");
        setBusy(false);
        return;
      }
    }
    if (form.resource === "transactions") {
      body.kind = kind;
      body.accountId = fields.accountId || null;
      if (!isImported && kind !== "transfer" && payWith === "cash") {
        let cashId = cashAccount?.id;
        if (!cashId) {
          // Primeiro lançamento em dinheiro: cria a Carteira com saldo inicial zero.
          try {
            const created = await mutate(
              "accounts",
              { name: "Carteira", kind: "cash", openingBalance: 0 },
              "POST",
              { silent: true },
            );
            cashId =
              created && typeof created === "object" && "id" in created
                ? String(created.id)
                : undefined;
          } catch {
            cashId = undefined;
          }
          if (!cashId) {
            setError("Não foi possível criar a Carteira.");
            setBusy(false);
            return;
          }
        }
        body.accountId = cashId;
      }
    }
    if (form.resource === "recurrings") {
      body.kind = kind;
      body.type = recurringType;
      body.accountId = fields.accountId || null;
      body.dayOfMonth = Number(fields.dayOfMonth);
      body.installmentCurrent = fields.installmentCurrent
        ? Number(fields.installmentCurrent)
        : null;
      body.installmentTotal = fields.installmentTotal
        ? Number(fields.installmentTotal)
        : null;
      body.startDate = fields.startDate || null;
      body.endDate = fields.endDate || null;
    }

    if (form.resource === "plan") body.month = planMonth;
    const celebrate =
      form.resource === "goals" &&
      !form.contribute &&
      body.completed === true &&
      !row?.completed
        ? prepareGoalCelebration({
            goalId: typeof row?.id === "string" ? row.id : undefined,
            goalName:
              typeof body.name === "string"
                ? body.name
                : typeof row?.name === "string"
                  ? row.name
                  : undefined,
            imageSlug:
              typeof body.imageSlug === "string"
                ? body.imageSlug
                : typeof row?.imageSlug === "string"
                  ? row.imageSlug
                  : null,
            icon:
              typeof body.icon === "string"
                ? body.icon
                : typeof row?.icon === "string"
                  ? row.icon
                  : undefined,
          })
        : undefined;
    try {
      await mutate(
        form.resource,
        body,
        form.resource === "plan" || editing ? "PATCH" : "POST",
        celebrate ? { silent: true } : undefined,
      );
      celebrate?.(true);
      close();
    } catch (err) {
      celebrate?.(false);
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await mutate(form.resource, { id: row?.id }, "DELETE");
      close();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível excluir.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) {
          onClose();
          if (configurationTarget)
            onOpenCategoryConfiguration(configurationTarget);
        }
      }}
    >
      <DialogContent className="finance-dialog dialog-fixed-actions sm:max-w-[480px] p-7">
        <form onSubmit={submit} className="finance-form">
          <ScrollFade
            className="dialog-scroll-fade"
            contentClassName="dialog-scroll-body"
            color="var(--popover)"
          >
            <DialogHeader>
              <DialogTitle className="text-[24px] font-semibold tracking-tight">
                {titles[form.resource]}
              </DialogTitle>
              {(form.contribute || isImported || form.resource === "plan") && (
                <DialogDescription>
                  {form.contribute
                    ? "O valor será somado ao progresso. Não movimenta contas."
                    : form.resource === "plan"
                      ? `Válido para ${monthLabel(planMonth)}. O limite do mês é a renda prevista ou recebida, menos o quanto guardar. Sem renda, vale o teto de gastos.`
                      : "Valores importados. Edite a categoria ou o tipo."}
                </DialogDescription>
              )}
            </DialogHeader>
            {form.contribute ? (
              <>
                <Field title="Valor reservado (R$)" name="contribution">
                  <MoneyInput
                    id="contribution"
                    name="contribution"
                    required
                    placeholder="0,00"
                    autoFocus
                  />
                </Field>
              </>
            ) : (
              <>
                {form.resource === "transactions" && (
                  <>
                    <MotionSegmentedControl
                      label="Tipo do lançamento"
                      value={kind}
                      onChange={setKind}
                      options={[
                        ["expense", "Saída"],
                        ["income", "Entrada"],
                        ["transfer", "Transferência"],
                      ]}
                    />
                    <Field title="Descrição" name="description">
                      <Input
                        id="description"
                        name="description"
                        defaultValue={String(row?.description || "")}
                        required
                        maxLength={160}
                        placeholder="Ex.: Mercado da semana"
                        readOnly={isImported}
                      />
                    </Field>
                    <div className="form-row">
                      <Field
                        title={`Valor (${row?.currency && row.currency !== "BRL" ? row.currency : "R$"})`}
                        name="amount"
                      >
                        <MoneyInput
                          id="amount"
                          name="amount"
                          defaultValue={moneyValue(row?.amount)}
                          required
                          placeholder="0,00"
                          readOnly={isImported}
                        />
                      </Field>
                      <Field title="Data" name="date">
                        <DateField
                          id="date"
                          name="date"
                          defaultValue={String(row?.date || localDate())}
                          disabled={isImported}
                        />
                      </Field>
                    </div>
                    {!isImported && kind !== "transfer" && (
                      <Field
                        title={kind === "income" ? "Recebido em" : "Pago com"}
                        name="payWith"
                      >
                        <MotionSegmentedControl
                          label={kind === "income" ? "Recebido em" : "Pago com"}
                          value={payWith}
                          onChange={setPayWith}
                          options={[
                            ["account", "Conta"],
                            ["cash", "Dinheiro em espécie"],
                          ]}
                        />
                      </Field>
                    )}
                    {categoryField}
                    <div className="form-row">
                      <Field title="Situação" name="status">
                        <FieldSelect
                          id="status"
                          name={isImported ? undefined : "status"}
                          defaultValue={String(row?.status || "paid")}
                          disabled={isImported}
                          options={[
                            { value: "paid", label: "Confirmado" },
                            { value: "pending", label: "Pendente" },
                          ]}
                        />
                        {isImported && (
                          <input
                            type="hidden"
                            name="status"
                            value={String(row?.status)}
                          />
                        )}
                      </Field>
                      {(isImported || kind === "transfer" || (payWith === "account" && otherAccounts.length > 0)) && (
                      <Field title="Conta" name="accountId">
                        <FieldSelect
                          id="accountId"
                          name={isImported ? undefined : "accountId"}
                          defaultValue={String(
                            (row?.accountId !== cashAccount?.id || kind === "transfer") &&
                              row?.accountId &&
                              row.accountId !== primary?.id
                              ? row.accountId
                              : "",
                          )}
                          disabled={isImported}
                          options={[
                            { value: "", label: unassignedLabel },
                            ...(kind === "transfer" ? data.accounts.filter((a) => a.currency === "BRL") : otherAccounts)
                              .filter((account) => account.id !== primary?.id)
                              .map((account) => ({
                                value: account.id,
                                label: account.manual
                                  ? account.name
                                  : formatAccountLabel(
                                      account,
                                      data.connections,
                                    ),
                              })),
                          ]}
                        />
                        {isImported && (
                          <input
                            type="hidden"
                            name="accountId"
                            value={String(row?.accountId || "")}
                          />
                        )}
                      </Field>
                      )}
                    </div>
                    {kind === "transfer" && !isImported && (
                      <p className="category-rules-help">
                        Para sacar ou depositar dinheiro da Carteira, use Transferir em Contas.
                      </p>
                    )}
                  </>
                )}
                {form.resource === "categories" && (
                  <>
                    {row && (
                      <p className="category-rules-help">
                        {row.taxonomyKey
                          ? "Categoria padrão"
                          : "Categoria personalizada"}
                        {row.name === "Sem categoria"
                          ? " · Nome e exclusão protegidos"
                          : ""}
                      </p>
                    )}
                    <Field title="Nome" name="name">
                      <Input
                        id="name"
                        name="name"
                        defaultValue={String(row?.name || "")}
                        placeholder="Ex.: Educação"
                        required
                        maxLength={80}
                        readOnly={row?.name === "Sem categoria"}
                      />
                    </Field>
                    <Field title="Aparece em" name="kind">
                      <FieldSelect
                        id="kind"
                        name="kind"
                        defaultValue={String(
                          row?.kind ||
                            kindsByCategory.get(String(row?.name || "")) ||
                            "expense",
                        )}
                        options={(
                          Object.keys(CATEGORY_KIND_LABELS) as CategoryKind[]
                        ).map((value) => ({
                          value,
                          label: CATEGORY_KIND_LABELS[value],
                        }))}
                      />
                    </Field>
                    <Field title="Cor" name="color">
                      <ColorPicker
                        id="color"
                        name="color"
                        defaultValue={String(row?.color || "#737373")}
                      />
                    </Field>
                    <Field title="Ilustração" name="imageSlug">
                      <CategoryImagePicker
                        defaultValue={String(row?.imageSlug || "")}
                        onBusyChange={setImageBusy}
                        disabled={busy}
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!row || busy || imageBusy}
                      title={
                        row
                          ? undefined
                          : "Salve a categoria para configurar regras."
                      }
                      onClick={() => {
                        if (!row) return;
                        setConfigurationTarget(String(row.id));
                        close();
                      }}
                    >
                      Ver configurações <ArrowRight size={15} />
                    </Button>
                  </>
                )}
                {form.resource === "goals" && (
                  <>
                    <Field title="Nome da meta" name="name">
                      <Input
                        id="name"
                        name="name"
                        defaultValue={String(row?.name || "")}
                        placeholder="Ex.: Minha próxima viagem"
                        required
                        maxLength={80}
                      />
                    </Field>
                    <Field title="Descrição" name="description">
                      <Textarea
                        id="description"
                        name="description"
                        className={`${inputClassName} goal-description-input`}
                        defaultValue={String(row?.description || "")}
                        placeholder="Adicione detalhes e links"
                        rows={4}
                        maxLength={5000}
                      />
                    </Field>
                    <div className="form-row">
                      <Field title="Valor da meta (R$)" name="target">
                        <MoneyInput
                          id="target"
                          name="target"
                          defaultValue={moneyValue(row?.target)}
                          required
                          placeholder="0,00"
                        />
                      </Field>
                      <Field title="Valor reservado (R$)" name="current">
                        <MoneyInput
                          id="current"
                          name="current"
                          defaultValue={moneyValue(row?.current) || "0,00"}
                          required
                        />
                      </Field>
                    </div>
                    {categoryField}
                    <Field title="Prazo" name="deadline">
                      <GoalDeadlinePicker
                        defaultValue={String(row?.deadline || "")}
                        disabled={busy}
                      />
                    </Field>
                    <input
                      type="hidden"
                      name="icon"
                      value={String(row?.icon || "target")}
                    />
                    <Field title="Cor" name="color">
                      <ColorPicker
                        id="color"
                        name="color"
                        defaultValue={String(row?.color || "#737373")}
                      />
                    </Field>
                    <Field title="Imagem" name="imageSlug">
                      <CategoryImagePicker
                        defaultValue={String(row?.imageSlug || "")}
                        subject="meta"
                        uploadOnly
                        onBusyChange={setImageBusy}
                        disabled={busy}
                      />
                    </Field>
                    <Field title="Situação" name="completed">
                      <FieldSelect
                        id="completed"
                        name="completed"
                        defaultValue={row?.completed ? "true" : "false"}
                        options={[
                          { value: "false", label: "Em andamento" },
                          { value: "true", label: "Concluída" },
                        ]}
                      />
                    </Field>
                  </>
                )}
                {form.resource === "investments" && (
                  <>
                    <Field title="Nome do investimento" name="name">
                      <Input
                        id="name"
                        name="name"
                        defaultValue={String(row?.name || "")}
                        placeholder="Ex.: Tesouro Selic"
                        readOnly={isImported}
                        required
                        maxLength={120}
                      />
                    </Field>
                    <div className="form-row">
                      <Field title="Instituição" name="institution">
                        <Input
                          id="institution"
                          name="institution"
                          defaultValue={String(row?.institution || "")}
                          placeholder="Ex.: Nubank"
                          readOnly={isImported}
                          required
                          maxLength={80}
                        />
                      </Field>
                      <Field title="Tipo" name="type">
                        <FieldSelect
                          id="type"
                          name={isImported ? undefined : "type"}
                          defaultValue={String(row?.type || "FIXED_INCOME")}
                          disabled={isImported}
                          options={[
                            { value: "FIXED_INCOME", label: "Renda fixa" },
                            { value: "EQUITY", label: "Ações" },
                            { value: "ETF", label: "ETFs" },
                            { value: "MUTUAL_FUND", label: "Fundos" },
                            { value: "SECURITY", label: "Previdência" },
                            { value: "COE", label: "COE" },
                            { value: "OTHER", label: "Outros" },
                          ]}
                        />
                        {isImported && (
                          <input
                            type="hidden"
                            name="type"
                            value={String(row?.type)}
                          />
                        )}
                      </Field>
                    </div>
                    <div className="form-row">
                      <Field
                        title={`Saldo atual (${row?.currency && row.currency !== "BRL" ? row.currency : "R$"})`}
                        name="balance"
                      >
                        <MoneyInput
                          id="balance"
                          name="balance"
                          defaultValue={moneyValue(row?.balance)}
                          readOnly={isImported}
                          required
                        />
                      </Field>
                      <Field title="Custo de aquisição (R$)" name="invested">
                        <MoneyInput
                          id="invested"
                          name="invested"
                          defaultValue={
                            row?.invested == null
                              ? ""
                              : moneyValue(row.invested)
                          }
                          placeholder="Ex.: 450,00"
                          autoFocus={isImported}
                        />
                        <span className="muted text-xs">
                          {isImported
                            ? "A Pluggy não envia o preço de compra. Informe aqui para ver a valorização. A sync não apaga esse valor."
                            : "Quanto você pagou no total. Vazio = sem valorização."}
                        </span>
                      </Field>
                    </div>
                  </>
                )}
                {form.resource === "plan" && (
                  <>
                    <Field
                      title="Sua renda fixa (R$)"
                      name="expectedSalary"
                      tooltip={
                        <div className="dashboard-info-copy">
                          <p>
                            Valor fixo que entra todo mês, como pró-labore ou
                            salário CNPJ.
                          </p>
                          <p>Ex.: R$ 8.800,00 todo mês.</p>
                        </div>
                      }
                    >
                      <MoneyInput
                        id="expectedSalary"
                        name="expectedSalary"
                        defaultValue={moneyValue(row?.expectedSalary) || "0,00"}
                        required
                        autoFocus
                      />
                    </Field>
                    <Field
                      title="Sua renda variável prevista (R$)"
                      name="expectedFreelance"
                      tooltip={
                        <div className="dashboard-info-copy">
                          <p>
                            Quanto você espera receber além da renda fixa neste
                            mês.
                          </p>
                          <p>
                            Ex.: freelas, bônus ou comissões previstas de
                            R$ 2.000,00.
                          </p>
                        </div>
                      }
                    >
                      <MoneyInput
                        id="expectedFreelance"
                        name="expectedFreelance"
                        defaultValue={
                          moneyValue(row?.expectedFreelance) || "0,00"
                        }
                        required
                      />
                    </Field>
                    <Field
                      title="Seu teto de gastos (R$)"
                      name="monthlyLimit"
                      tooltip={
                        <div className="dashboard-info-copy">
                          <p>
                            Limite do mês quando a renda ainda não está
                            definida. Com renda prevista, o limite vira renda
                            menos o valor a guardar.
                          </p>
                          <p>Ex.: teto de R$ 5.000,00 para não estourar.</p>
                        </div>
                      }
                    >
                      <MoneyInput
                        id="monthlyLimit"
                        name="monthlyLimit"
                        defaultValue={moneyValue(row?.monthlyLimit) || "0,00"}
                        required
                      />
                    </Field>
                    <Field
                      title="Reserva de gastos variáveis (R$)"
                      name="fixedCost"
                      tooltip={
                        <div className="dashboard-info-copy">
                          <p>
                            Valor separado para despesas que mudam no mês, como
                            alimentação, farmácia ou transporte.
                          </p>
                          <p>
                            Ex.: R$ 1.500,00. Esse valor reduz o disponível,
                            sem contar como gasto.
                          </p>
                        </div>
                      }
                    >
                      <MoneyInput
                        id="fixedCost"
                        name="fixedCost"
                        defaultValue={moneyValue(row?.fixedCost) || "0,00"}
                        required
                      />
                    </Field>
                    <Field
                      title="Quanto guardar por mês (R$)"
                      name="monthlySavings"
                      tooltip={
                        <div className="dashboard-info-copy">
                          <p>
                            Meta de poupança do mês. Sai da renda prevista antes
                            de calcular o teto de gastos.
                          </p>
                          <p>
                            Ex.: guardar R$ 1.000,00. Com renda de R$ 10.800,00,
                            o teto fica em R$ 9.800,00.
                          </p>
                        </div>
                      }
                    >
                      <MoneyInput
                        id="monthlySavings"
                        name="monthlySavings"
                        defaultValue={moneyValue(row?.monthlySavings) || "0,00"}
                        required
                      />
                    </Field>
                  </>
                )}
                {form.resource === "recurrings" && (
                  <>
                    <MotionSegmentedControl
                      label="Tipo"
                      value={kind}
                      onChange={setKind}
                      options={[
                        ["expense", "Despesa"],
                        ["income", "Receita"],
                      ]}
                    />
                    <MotionSegmentedControl
                      label="Forma"
                      value={recurringType}
                      onChange={setRecurringType}
                      options={[
                        ["fixed", "Conta fixa"],
                        ["installment", "Parcela"],
                      ]}
                    />
                    <Field title="Descrição" name="description">
                      <Input
                        id="description"
                        name="description"
                        defaultValue={String(row?.description || "")}
                        required
                        maxLength={160}
                        placeholder="Ex.: Aluguel"
                        autoFocus
                      />
                    </Field>
                    <div className="form-row">
                      <Field title="Valor (R$)" name="amount">
                        <MoneyInput
                          id="amount"
                          name="amount"
                          defaultValue={moneyValue(row?.amount)}
                          required
                          placeholder="0,00"
                        />
                      </Field>
                      <Field title="Dia do mês" name="dayOfMonth">
                        <NumberInput
                          id="dayOfMonth"
                          name="dayOfMonth"
                          min={1}
                          max={31}
                          defaultValue={String(row?.dayOfMonth || 1)}
                          required
                        />
                      </Field>
                    </div>
                    {categoryField}
                    <Field title="Conta" name="accountId">
                      <FieldSelect
                        id="accountId"
                        name="accountId"
                        defaultValue={String(row?.accountId || "")}
                        options={[
                          { value: "", label: "Sem conta" },
                          ...data.accounts
                            .filter((account) => account.currency === "BRL")
                            .map((account) => ({
                              value: account.id,
                              label: formatAccountLabel(
                                account,
                                data.connections,
                              ),
                            })),
                        ]}
                      />
                    </Field>
                    {recurringType === "installment" && (
                      <div className="form-row">
                        <Field title="Parcela atual" name="installmentCurrent">
                          <NumberInput
                            id="installmentCurrent"
                            name="installmentCurrent"
                            min={1}
                            max={360}
                            defaultValue={String(row?.installmentCurrent || 1)}
                            required
                          />
                        </Field>
                        <Field
                          title="Total de parcelas"
                          name="installmentTotal"
                        >
                          <NumberInput
                            id="installmentTotal"
                            name="installmentTotal"
                            min={2}
                            max={360}
                            defaultValue={String(row?.installmentTotal || 2)}
                            required
                          />
                        </Field>
                      </div>
                    )}
                  </>
                )}
                {form.resource === "connections" && (
                  <>
                    <div className="connection-note">
                      Conecte os bancos no{" "}
                      <a
                        href="https://meu.pluggy.ai"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Meu Pluggy
                      </a>
                      . No Dashboard, em Demo, escolha o conector{" "}
                      <strong>MeuPluggy</strong> e copie o itemId em Itens
                      conectados. O passo a passo fica em Contas, no botão
                      Pluggy.
                    </div>
                    <Field title="Nome da conexão" name="name">
                      <Input
                        id="name"
                        name="name"
                        placeholder="Ex.: Meu Nubank"
                        maxLength={80}
                        required
                      />
                    </Field>
                    <Field title="itemId" name="itemId">
                      <Input
                        id="itemId"
                        name="itemId"
                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        required
                        autoComplete="off"
                      />
                    </Field>
                    <p className="muted text-xs">
                      O Client ID e o Client Secret ficam neste computador. O
                      itemId não é senha: é o identificador da conexão.
                    </p>
                  </>
                )}
              </>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </ScrollFade>
          {confirmDelete ? (
            <div className="delete-confirm">
              <p>Excluir este registro? Esta ação não pode ser desfeita.</p>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setConfirmDelete(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={remove}
              >
                Confirmar exclusão
              </Button>
            </div>
          ) : (
            <div className="form-actions">
              {editing &&
                !isImported &&
                !form.contribute &&
                form.resource !== "plan" &&
                !(
                  form.resource === "categories" && row.name === "Sem categoria"
                ) && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="delete-btn"
                    aria-label="Excluir registro"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash size={16} />
                  </Button>
                )}
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={close}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={busy || imageBusy}>
                {busy && <Spinner label="Salvando" />}{" "}
                <AnimatedLabel
                  value={
                    busy
                      ? "Salvando…"
                      : form.contribute
                        ? "Registrar progresso"
                        : form.resource === "plan"
                          ? "Salvar planejamento"
                          : editing
                            ? "Salvar alterações"
                            : form.resource === "connections"
                              ? "Adicionar conexão"
                              : "Salvar"
                  }
                />
              </Button>
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
function Field({
  title,
  name,
  tooltip,
  children,
}: {
  title: string;
  name: string;
  tooltip?: ReactNode;
  children: ReactNode;
}) {
  return (
    <FormField className="form-field">
      <div className="form-field-label-row">
        <FieldLabel htmlFor={name}>{title}</FieldLabel>
        {tooltip ? (
          <InfoTooltip label={`Sobre ${title}`} content={tooltip} />
        ) : null}
      </div>
      {children}
    </FormField>
  );
}
