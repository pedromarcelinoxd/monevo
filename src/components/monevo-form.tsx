"use client";
/* Monevo: formulário genérico (mesmo visual dos formulários do Clara) usado
   pelos módulos portados: tarefas, agenda, notas, dívidas, cofrinhos... */
import { useState, type ReactNode } from "react";
import { Trash } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Field as FormField, FieldLabel } from "@/components/ui/field";
import { FieldSelect } from "@/components/ui/field-select";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/loader";
import { ScrollFade } from "@/components/ui/scroll-fade";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoneyInput, parseMoney } from "@/lib/format";

export type FieldSpec = {
  name: string;
  label: string;
  /** "days": dias da semana marcáveis; o valor é a lista "1,2,3" (0 = domingo). */
  /** "colors": bolinhas de cor; o valor é o hex escolhido ou vazio (opção sem cor, a primeira). */
  type: "text" | "textarea" | "money" | "date" | "time" | "select" | "number" | "days" | "colors";
  options?: (string | { value: string; label: string })[];
  required?: boolean;
  /** Dinheiro: aceita zero. */
  zero?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  /** Fica lado a lado com o próximo campo `half`. */
  half?: boolean;
  check?: (value: string, all: Record<string, string>) => string;
  /** Mostra o campo só quando a condição vale (lê os valores atuais das listas de seleção). */
  when?: (values: Record<string, string>) => boolean;
};
export type FormValues = Record<string, string | number>;

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAY_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Dias da semana como botões liga e desliga. Guarda a lista num campo escondido. */
function DaysField({ name, initial }: { name: string; initial: string }) {
  const [days, setDays] = useState<number[]>(() =>
    initial
      .split(",")
      .filter(Boolean)
      .map(Number)
      .filter((n) => n >= 0 && n <= 6),
  );
  const toggle = (n: number) =>
    setDays((current) => (current.includes(n) ? current.filter((d) => d !== n) : [...current, n].sort()));
  return (
    <div className="monevo-days" role="group" aria-label="Dias da semana">
      <input type="hidden" name={name} value={days.join(",")} />
      {WEEKDAY_SHORT.map((label, n) => (
        <button
          key={label}
          type="button"
          className={days.includes(n) ? "day-on" : ""}
          aria-pressed={days.includes(n)}
          aria-label={WEEKDAY_LONG[n]}
          onClick={() => toggle(n)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Paleta de cores como bolinhas. A primeira opção (valor vazio) é "sem cor" ou "cor do tipo". */
function ColorsField({ name, initial, options }: { name: string; initial: string; options: { value: string; label: string }[] }) {
  const [value, setValue] = useState(initial);
  return (
    <div className="monevo-colors" role="radiogroup" aria-label="Cor">
      <input type="hidden" name={name} value={value} />
      {options.map((o) => (
        <button
          key={o.value || "none"}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          aria-label={o.label}
          title={o.label}
          className={`${value === o.value ? "is-picked" : ""}${o.value ? "" : " none"}`}
          style={o.value ? ({ "--swatch": o.value } as React.CSSProperties) : undefined}
          onClick={() => setValue(o.value)}
        />
      ))}
    </div>
  );
}

export function ItemDialog({
  title,
  description,
  fields,
  initial = {},
  submitLabel = "Salvar",
  onSubmit,
  onDelete,
  deleteLabel = "Excluir este registro? Esta ação não pode ser desfeita.",
  onClose,
  extra,
}: {
  title: string;
  description?: ReactNode;
  fields: FieldSpec[];
  initial?: Record<string, unknown>;
  submitLabel?: string;
  onSubmit: (values: FormValues) => unknown;
  onDelete?: () => unknown;
  deleteLabel?: string;
  onClose: () => void;
  extra?: ReactNode;
}) {
  const [open, setOpen] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirmDelete, setConfirmDelete] = useState(false);
  // Valores atuais das listas de seleção, para mostrar ou esconder campos com `when`.
  const [live, setLive] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields
        .filter((f) => f.type === "select")
        .map((f) => [f.name, initial[f.name] == null || initial[f.name] === "" ? String(typeof f.options?.[0] === "string" ? f.options[0] : f.options?.[0]?.value ?? "") : String(initial[f.name])]),
    ),
  );
  const shown = (f: FieldSpec) => !f.when || f.when(live);
  const close = () => setOpen(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const values: FormValues = {};
    for (const f of fields) {
      const v = String(raw[f.name] ?? "").trim();
      if (!shown(f)) {
        // Campo escondido: guarda o valor como está, sem validar.
        values[f.name] = f.type === "number" ? Number(v.replace(",", ".")) || 0 : v;
        continue;
      }
      if (f.required && !v) return setError(`Preencha: ${f.label}.`);
      const msg = f.check?.(v, raw);
      if (msg) return setError(msg);
      if (f.type === "money") {
        const cents = v ? parseMoney(v) : 0;
        if (!Number.isSafeInteger(cents) || cents < 0)
          return setError("Use valores como 1.500,00.");
        if (f.required && !f.zero && cents <= 0) return setError(`Informe ${f.label.toLowerCase()}.`);
        values[f.name] = cents;
      } else if (f.type === "number") {
        const n = v === "" ? 0 : Number(v.replace(",", "."));
        if (!Number.isFinite(n)) return setError(`Número inválido em ${f.label}.`);
        if (f.min !== undefined && n < f.min) return setError(`${f.label}: mínimo ${f.min}.`);
        if (f.max !== undefined && n > f.max) return setError(`${f.label}: máximo ${f.max}.`);
        values[f.name] = n;
      } else values[f.name] = v;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit(values);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!onDelete) return;
    setBusy(true);
    try {
      await onDelete();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível excluir.");
    } finally {
      setBusy(false);
    }
  }

  const control = (f: FieldSpec) => {
    const value = initial[f.name];
    const text = value === undefined || value === null ? "" : String(value);
    if (f.type === "colors")
      return (
        <ColorsField
          name={f.name}
          initial={text}
          options={(f.options ?? []).map((o) => (typeof o === "string" ? { value: o, label: o } : o))}
        />
      );
    if (f.type === "days") return <DaysField name={f.name} initial={Array.isArray(value) ? value.join(",") : text} />;
    if (f.type === "money")
      return (
        <MoneyInput
          id={f.name}
          name={f.name}
          defaultValue={typeof value === "number" && value ? formatMoneyInput(value) : ""}
          placeholder={f.placeholder ?? "0,00"}
          required={f.required}
        />
      );
    if (f.type === "select")
      return (
        <FieldSelect
          id={f.name}
          name={f.name}
          defaultValue={text || String(typeof f.options?.[0] === "string" ? f.options[0] : f.options?.[0]?.value ?? "")}
          options={(f.options || []).map((o) => (typeof o === "string" ? { value: o, label: o } : o))}
          onValueChange={(next) => setLive((current) => ({ ...current, [f.name]: next }))}
        />
      );
    if (f.type === "textarea")
      return (
        <Textarea
          id={f.name}
          name={f.name}
          defaultValue={text}
          placeholder={f.placeholder}
          rows={6}
          className="monevo-textarea"
        />
      );
    return (
      <Input
        id={f.name}
        name={f.name}
        type={f.type === "number" ? "number" : f.type}
        defaultValue={text}
        placeholder={f.placeholder}
        required={f.required}
        min={f.min}
        max={f.max}
        step={f.step ?? (f.type === "number" ? "any" : undefined)}
        autoComplete="off"
      />
    );
  };
  const field = (f: FieldSpec) => (
    <FormField className="form-field" key={f.name} hidden={!shown(f)}>
      <div className="form-field-label-row">
        <FieldLabel htmlFor={f.name}>{f.label}</FieldLabel>
      </div>
      {control(f)}
    </FormField>
  );
  // Agrupa campos "half" consecutivos em linhas de dois
  const rows: ReactNode[] = [];
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (f.half && fields[i + 1]?.half) {
      rows.push(
        <div className="form-row" key={f.name + "-row"} hidden={!shown(f) && !shown(fields[i + 1])}>
          {field(f)}
          {field(fields[i + 1])}
        </div>,
      );
      i++;
    } else rows.push(field(f));
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) close();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent className="finance-dialog dialog-fixed-actions sm:max-w-[480px] p-7">
        <form onSubmit={submit} className="finance-form" noValidate>
          <ScrollFade
            className="dialog-scroll-fade"
            contentClassName="dialog-scroll-body"
            color="var(--popover)"
          >
            <DialogHeader>
              <DialogTitle className="text-[24px] font-semibold tracking-tight">{title}</DialogTitle>
              {description ? <DialogDescription>{description}</DialogDescription> : null}
            </DialogHeader>
            {rows}
            {extra}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </ScrollFade>
          {confirmDelete ? (
            <div className="delete-confirm">
              <p>{deleteLabel}</p>
              <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </Button>
              <Button type="button" variant="destructive" disabled={busy} onClick={remove}>
                Confirmar exclusão
              </Button>
            </div>
          ) : (
            <div className="form-actions">
              {onDelete && (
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
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                Cancelar
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <Spinner label="Salvando" />} {busy ? "Salvando…" : submitLabel}
              </Button>
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Caixa de confirmação simples (excluir, arquivar...). */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  destructive,
  onConfirm,
  onClose,
}: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => unknown;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true),
    [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && !busy && setOpen(false)}
      onOpenChangeComplete={(isOpen) => !isOpen && onClose()}
    >
      <DialogContent className="finance-dialog sm:max-w-[420px] p-7">
        <DialogHeader>
          <DialogTitle className="text-[20px] font-semibold tracking-tight">{title}</DialogTitle>
          <DialogDescription>{message}</DialogDescription>
        </DialogHeader>
        <div className="form-actions">
          <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                setOpen(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
