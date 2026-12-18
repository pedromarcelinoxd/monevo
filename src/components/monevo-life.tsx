"use client";
/* =====================================================================
   Monevo: organização pessoal portada do Monevo 2 para o visual do Clara.
   Início · Agenda · Tarefas · Projetos e áreas · Notas
   ===================================================================== */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowsClockwise,
  Briefcase,
  CalendarDots,
  CaretLeft,
  CaretRight,
  ChatText,
  Check,
  CheckCircle,
  Clock,
  Flag,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Receipt,
  Tag,
  Target,
  Wallet,
  Warning,
  X,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatCard } from "@/components/ui/stat-card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusPill } from "@/components/ui/status-pill";
import { FieldSelect } from "@/components/ui/field-select";
import { MotionSegmentedControl } from "./finance-motion";
import { Amount } from "./finance-views";
import { ConfirmDialog, ItemDialog } from "./monevo-form";
import { deleteItem, EmptyNote, saveItem, Section, useCashBalance, type MonevoProps } from "./monevo-finance";
import { dateLabel, localDate, money } from "@/lib/format";
import {
  billsOn,
  billState,
  eventEnd,
  eventsOn,
  eventTimeLabel,
  isBill,
  isoWeek,
  itemsOf,
  longDate,
  manualAccounts,
  minutesOf,
  monthTitle,
  plusDays,
  shortDate,
  tasksOn,
} from "@/lib/monevo";
import { allDebts } from "@/lib/debts";
import {
  currentHolidayRegion,
  DEFAULT_HOLIDAY_REGION,
  HOLIDAY_REGIONS,
  HOLIDAY_STORAGE_KEY,
  holidayOn,
  upcomingHolidays,
  type HolidayKind,
  type HolidayRegion,
} from "@/lib/holidays";
import type { CalendarEvent, EventTypeDef, EventTypeLook, FinanceData, Note, Project, Task } from "@/lib/types";
import type { Mutate } from "./finance-form";

type Dialog = ReactNode | null;
const QUOTES = [
  "Disciplina hoje, liberdade amanhã.",
  "Pequenos passos todos os dias levam longe.",
  "O que é medido melhora.",
  "Organize o dia e o dinheiro acompanha.",
  "Feito é melhor que perfeito.",
];
const PRIORITY_TONE = { Alta: "negative", Média: "warning", Baixa: "neutral" } as const;

/* ---------- Agenda: opções do compromisso ---------- */
/* Os tipos são do usuário (coleção eventTypes). "Evento" é o nome antigo de "Compromisso". */
const typeLabel = (type: string) => (type === "Evento" ? "Compromisso" : type);
const LOOK_OPTIONS: { value: EventTypeLook; label: string }[] = [
  { value: "destaque", label: "Destaque" },
  { value: "suave", label: "Suave" },
  { value: "tracejado", label: "Contorno tracejado" },
  { value: "expediente", label: "Faixa de fundo (expediente)" },
];
const lookLabel = (look: EventTypeLook) => LOOK_OPTIONS.find((o) => o.value === look)?.label ?? look;
/** Aparência de um tipo pelo nome. Sem cadastro, "Trabalho" continua como expediente. */
function lookOf(types: EventTypeDef[], type: string): EventTypeLook {
  const name = typeLabel(type);
  return types.find((t) => t.name === name)?.look ?? (name === "Trabalho" ? "expediente" : "destaque");
}
/** Cores para colorir compromissos e tipos. A primeira (vazia) é "sem cor" ou "cor do tipo". */
const EVENT_COLORS = [
  { value: "#E5484D", label: "Vermelho" },
  { value: "#F76B15", label: "Laranja" },
  { value: "#FFC53D", label: "Amarelo" },
  { value: "#30A46C", label: "Verde" },
  { value: "#12A594", label: "Verde-água" },
  { value: "#0090FF", label: "Azul" },
  { value: "#3E63DD", label: "Anil" },
  { value: "#8E4EC6", label: "Roxo" },
  { value: "#D6409F", label: "Rosa" },
  { value: "#A18072", label: "Marrom" },
  { value: "#8B8D98", label: "Cinza" },
];
/** Cor do compromisso: a própria ou, se não tiver, a do tipo. Vazio: sem cor. */
const colorOf = (types: EventTypeDef[], e: CalendarEvent) =>
  e.color || types.find((t) => t.name === typeLabel(e.type))?.color || "";
const colorVar = (color: string) => (color ? ({ "--ev": color } as React.CSSProperties) : undefined);
const workTypeOf = (types: EventTypeDef[]) => types.find((t) => t.look === "expediente")?.name ?? "Trabalho";
const REPEAT_OPTIONS = [
  { value: "Nenhuma", label: "Não repete" },
  { value: "Diária", label: "Todo dia" },
  { value: "Dias úteis", label: "Dias úteis (seg a sex)" },
  { value: "Semanal", label: "Toda semana" },
  { value: "Mensal", label: "Todo mês" },
  { value: "Anual", label: "Todo ano" },
  { value: "Personalizada", label: "Personalizada…" },
];
const UNIT_OPTIONS = [
  { value: "dia", label: "Dia(s)" },
  { value: "semana", label: "Semana(s)" },
  { value: "mes", label: "Mês(es)" },
  { value: "ano", label: "Ano(s)" },
];
const UNIT_WORDS: Record<string, [string, string]> = {
  dia: ["dia", "dias"],
  semana: ["semana", "semanas"],
  mes: ["mês", "meses"],
  ano: ["ano", "anos"],
};
const HOLIDAY_OPTIONS = [
  { value: "acontece", label: "Acontece normalmente" },
  { value: "pula", label: "Não acontece em feriado" },
];
const HOLIDAY_KIND_LABEL: Record<HolidayKind, string> = {
  nacional: "Nacional",
  estadual: "Estadual",
  municipal: "Municipal",
  facultativo: "Ponto facultativo",
};
const WEEKDAY_NAMES = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** Expediente comum: segunda a sexta, das 8h às 17h, sem feriados. Ajustável no formulário. */
const workPreset = (types: EventTypeDef[]): Partial<CalendarEvent> => ({
  title: "Trabalho",
  type: workTypeOf(types),
  repeat: "Semanal",
  days: [1, 2, 3, 4, 5],
  time: "08:00",
  endTime: "17:00",
  skipHolidays: true,
});
function repeatLabel(e: CalendarEvent) {
  const days = e.days?.length ? e.days : [new Date(e.date + "T12:00:00").getDay()];
  const dayText = days.join(",") === "1,2,3,4,5" ? "seg a sex" : days.map((d) => WEEKDAY_NAMES[d]).join(", ");
  let label: string;
  if (e.repeat === "Semanal") label = `Toda semana: ${dayText}`;
  else if (e.repeat === "Personalizada") {
    const every = Math.max(1, e.every || 1);
    const [one, many] = UNIT_WORDS[e.unit || "semana"];
    label = every === 1 ? `Todo(a) ${one}` : `A cada ${every} ${many}`;
    if ((e.unit || "semana") === "semana") label += `: ${dayText}`;
    if (e.unit === "mes") label += ` no dia ${Number(e.date.slice(8))}`;
  } else label = REPEAT_OPTIONS.find((o) => o.value === e.repeat)?.label ?? e.repeat;
  if (e.count) label += `, ${e.count} vez(es)`;
  return e.until ? `${label} até ${shortDate(e.until)}` : label;
}

/* ---------- Formulários compartilhados ---------- */
export function useLifeForms(data: FinanceData, mutate: Mutate) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const items = itemsOf(data);
  const close = () => setDialog(null);
  const editTask = (t?: Task, preset: Partial<Task> = {}) =>
    setDialog(
      <ItemDialog
        title={t ? "Editar tarefa" : "Nova tarefa"}
        fields={[
          { name: "title", label: "Tarefa", type: "text", required: true },
          { name: "due", label: "Prazo (opcional)", type: "date", half: true },
          { name: "priority", label: "Prioridade", type: "select", options: ["Alta", "Média", "Baixa"], half: true },
          { name: "project", label: "Projeto", type: "select", options: [{ value: "", label: "Sem projeto" }, ...items.projects.map((p) => ({ value: p.name, label: p.name }))], half: true },
          { name: "focus", label: "Foco do dia?", type: "select", options: [{ value: "nao", label: "Não" }, { value: "sim", label: "Sim" }], half: true },
        ]}
        initial={{ priority: "Média", ...preset, ...t, focus: (t?.focus ?? preset.focus) ? "sim" : "nao" }}
        onSubmit={(v) => saveItem(mutate, "tasks", { ...v, focus: v.focus === "sim", ...(t ? {} : { done: false, doneAt: "" }) }, t?.id)}
        onDelete={t ? () => deleteItem(mutate, "tasks", t.id) : undefined}
        onClose={close}
      />,
    );
  const typeNames = items.eventTypes.map((t) => t.name);
  const editEvent = (e?: CalendarEvent, preset: Partial<CalendarEvent> = {}) => {
    const current = e ? typeLabel(e.type) : "";
    const typeOptions = [...typeNames, ...(current && !typeNames.includes(current) ? [current] : [])];
    return setDialog(
      <ItemDialog
        title={e ? "Editar compromisso" : preset.title === "Trabalho" && preset.repeat === "Semanal" ? "Horário de trabalho" : "Novo compromisso"}
        description={e?.repeat && e.repeat !== "Nenhuma" ? "Mudanças valem para todas as repetições." : undefined}
        fields={[
          { name: "title", label: "Título", type: "text", required: true },
          { name: "type", label: "Tipo", type: "select", options: typeOptions.length ? typeOptions : ["Compromisso"], half: true },
          { name: "color", label: "Cor (vazio: a cor do tipo)", type: "colors", options: [{ value: "", label: "Cor do tipo" }, ...EVENT_COLORS] },
          { name: "date", label: "Data (ou início da repetição)", type: "date", required: true, half: true },
          { name: "time", label: "Começa (vazio: dia todo)", type: "time", half: true },
          {
            name: "endTime",
            label: "Termina",
            type: "time",
            half: true,
            check: (value, all) => (value && all.time && value <= all.time ? "O fim precisa ser depois do início." : value && !all.time ? "Informe também o início." : ""),
          },
          { name: "repeat", label: "Repetição", type: "select", options: REPEAT_OPTIONS },
          { name: "every", label: "Repetir a cada", type: "number", min: 1, max: 99, step: 1, half: true, when: (v) => v.repeat === "Personalizada" },
          { name: "unit", label: "Unidade", type: "select", options: UNIT_OPTIONS, half: true, when: (v) => v.repeat === "Personalizada" },
          {
            name: "days",
            label: "Dias da semana",
            type: "days",
            when: (v) => v.repeat === "Semanal" || (v.repeat === "Personalizada" && v.unit === "semana"),
          },
          { name: "until", label: "Termina em (opcional)", type: "date", half: true, when: (v) => v.repeat !== "Nenhuma" },
          {
            name: "count",
            label: "Ou após quantas vezes",
            type: "number",
            min: 0,
            max: 999,
            step: 1,
            placeholder: "Sem limite",
            half: true,
            when: (v) => v.repeat !== "Nenhuma",
          },
          { name: "skipHolidays", label: "Em feriados", type: "select", options: HOLIDAY_OPTIONS },
          { name: "notes", label: "Observações (opcional)", type: "text" },
        ]}
        initial={{
          repeat: "Nenhuma",
          date: localDate(),
          ...preset,
          ...e,
          every: e?.every || preset.every || 1,
          unit: e?.unit || preset.unit || "semana",
          count: e?.count || preset.count || "",
          type: current || preset.type || typeNames[0] || "Compromisso",
          skipHolidays: (e?.skipHolidays ?? preset.skipHolidays) ? "pula" : "acontece",
        }}
        onSubmit={(v) =>
          saveItem(
            mutate,
            "events",
            {
              ...v,
              days: String(v.days || "")
                .split(",")
                .filter(Boolean)
                .map(Number),
              skipHolidays: v.skipHolidays === "pula",
              every: Math.min(99, Math.max(1, Math.round(Number(v.every)) || 1)),
              count: v.repeat === "Nenhuma" ? 0 : Math.min(999, Math.max(0, Math.round(Number(v.count)) || 0)),
            },
            e?.id,
          )
        }
        onDelete={e ? () => deleteItem(mutate, "events", e.id) : undefined}
        deleteLabel="Excluir este compromisso (e todas as repetições)?"
        onClose={close}
      />,
    );
  };
  const editEventType = (t?: EventTypeDef) => {
    const fallback = items.eventTypes.find((x) => x.id !== t?.id)?.name;
    return setDialog(
      <ItemDialog
        title={t ? "Editar tipo" : "Novo tipo"}
        description={t ? "Os compromissos deste tipo acompanham a mudança de nome." : undefined}
        fields={[
          { name: "name", label: "Nome", type: "text", required: true, half: true },
          { name: "look", label: "Aparência na semana", type: "select", options: LOOK_OPTIONS, half: true },
          { name: "color", label: "Cor", type: "colors", options: [{ value: "", label: "Sem cor" }, ...EVENT_COLORS] },
        ]}
        initial={{ look: "destaque", color: "", ...t }}
        onSubmit={(v) => saveItem(mutate, "eventTypes", v, t?.id)}
        onDelete={t && fallback ? () => deleteItem(mutate, "eventTypes", t.id) : undefined}
        deleteLabel={`Excluir o tipo "${t?.name}"? Os compromissos dele passam para "${fallback}".`}
        onClose={close}
      />,
    );
  };
  const editNote = (n?: Note, preset: Partial<Note> = {}) =>
    setDialog(
      <ItemDialog
        title={n ? "Editar nota" : "Nova nota"}
        fields={[
          { name: "title", label: "Título", type: "text", required: true, half: true },
          { name: "tag", label: "Etiqueta (opcional)", type: "text", half: true },
          { name: "body", label: "Texto", type: "textarea" },
        ]}
        initial={{ ...preset, ...n }}
        onSubmit={(v) => saveItem(mutate, "notes", { ...v, updated: localDate(), ...(n ? {} : { created: localDate(), pinned: false }) }, n?.id)}
        onDelete={n ? () => deleteItem(mutate, "notes", n.id) : undefined}
        onClose={close}
      />,
    );
  const editProject = (p?: Project) =>
    setDialog(
      <ItemDialog
        title={p ? "Editar projeto" : "Novo projeto"}
        fields={[
          {
            name: "name",
            label: "Nome do projeto",
            type: "text",
            required: true,
            check: (v) => (items.projects.some((x) => x.id !== p?.id && x.name.toLowerCase() === v.toLowerCase()) ? "Já existe um projeto com esse nome." : ""),
          },
          { name: "area", label: "Área de foco", type: "select", options: [{ value: "", label: "Sem área" }, ...items.areas.map((a) => ({ value: a.name, label: a.name }))], half: true },
          { name: "status", label: "Situação", type: "select", options: ["Ativo", "Pausado", "Concluído"], half: true },
          { name: "deadline", label: "Prazo (opcional)", type: "date" },
        ]}
        initial={{ status: "Ativo", ...p }}
        onSubmit={async (v) => {
          await saveItem(mutate, "projects", v, p?.id);
          // Renomeou: as tarefas acompanham
          if (p && p.name !== v.name)
            for (const t of items.tasks.filter((x) => x.project === p.name)) await saveItem(mutate, "tasks", { project: v.name }, t.id, true);
        }}
        onDelete={
          p
            ? async () => {
                for (const t of items.tasks.filter((x) => x.project === p.name)) await saveItem(mutate, "tasks", { project: "" }, t.id, true);
                await deleteItem(mutate, "projects", p.id);
              }
            : undefined
        }
        deleteLabel="Excluir o projeto? As tarefas ficam, sem projeto."
        onClose={close}
      />,
    );
  const toggleTask = (t: Task) =>
    saveItem(mutate, "tasks", { done: !t.done, doneAt: t.done ? "" : localDate() }, t.id, true).then(() => {
      if (!t.done) toast.success("Tarefa concluída.");
    });
  return { dialog, setDialog, close, editTask, editEvent, editEventType, editNote, editProject, toggleTask };
}

function TaskCheck({ task, onToggle }: { task: Task; onToggle: (t: Task) => void }) {
  return (
    <button
      type="button"
      className={`monevo-check${task.done ? " is-done" : ""}`}
      role="checkbox"
      aria-checked={task.done}
      aria-label={task.done ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
      onClick={() => onToggle(task)}
    >
      {task.done ? <Check size={13} /> : null}
    </button>
  );
}
function dueLabel(t: Task, now: string) {
  if (t.done) return <StatusPill size="sm" tone="positive">Concluída</StatusPill>;
  if (!t.due) return null;
  if (t.due < now) return <StatusPill size="sm" tone="negative">Atrasada · {dateLabel(t.due)}</StatusPill>;
  if (t.due === now) return <StatusPill size="sm" tone="warning">Hoje</StatusPill>;
  return <StatusPill size="sm">{dateLabel(t.due)}</StatusPill>;
}

/* ---------- Calendário do mês ---------- */
function MonthGrid({
  data,
  y,
  m,
  sel,
  onPick,
  big,
  region = currentHolidayRegion(),
}: {
  data: FinanceData;
  y: number;
  m: number;
  sel: string;
  onPick: (d: string) => void;
  big?: boolean;
  region?: HolidayRegion;
}) {
  const items = itemsOf(data);
  const first = new Date(y, m, 1).getDay(),
    days = new Date(y, m + 1, 0).getDate(),
    now = localDate();
  const cells: ReactNode[] = ["D", "S", "T", "Q", "Q", "S", "S"].map((x, i) => (
    <b key={"h" + i} aria-hidden="true">
      {x}
    </b>
  ));
  for (let i = 0; i < first; i++) cells.push(<span key={"e" + i} />);
  for (let i = 1; i <= days; i++) {
    const d = `${y}-${String(m + 1).padStart(2, "0")}-${String(i).padStart(2, "0")}`;
    const dayEvents = eventsOn(items.events, d, region);
    const bills = billsOn(data, d),
      ev = dayEvents.length,
      evColor = dayEvents.map((e) => colorOf(items.eventTypes, e)).find(Boolean) || "",
      tk = tasksOn(items.tasks, d).some((t) => !t.done),
      holiday = holidayOn(d, region);
    cells.push(
      <button
        key={d}
        type="button"
        className={`${d === sel ? "sel" : ""}${d === now ? " now" : ""}${holiday && holiday.kind !== "facultativo" ? " holiday" : ""}`}
        aria-label={`${longDate(d)}${holiday ? `, ${holiday.name}` : ""}${ev ? `, ${ev} compromisso(s)` : ""}${bills.length ? `, ${bills.length} conta(s)` : ""}`}
        aria-pressed={d === sel}
        title={holiday?.name}
        onClick={() => onPick(d)}
      >
        <span>{i}</span>
        {big && holiday ? <em className="monevo-cal-holiday">{holiday.name}</em> : null}
        <i className="dots" aria-hidden="true">
          {ev ? <u className="ev" style={evColor ? { background: evColor } : undefined} /> : null}
          {tk ? <u className="tk" /> : null}
          {bills.some((b) => b.kind === "expense") ? <u className="bill" /> : null}
          {bills.some((b) => b.kind === "income") ? <u className="inc" /> : null}
        </i>
      </button>,
    );
  }
  return <div className={`monevo-cal${big ? " big" : ""}`}>{cells}</div>;
}
const Legend = () => (
  <p className="monevo-legend">
    <span><u className="ev" />compromisso</span>
    <span><u className="tk" />tarefa</span>
    <span><u className="bill" />conta a pagar</span>
    <span><u className="inc" />a receber</span>
  </p>
);

function DayList({
  data,
  day,
  forms,
  region = currentHolidayRegion(),
}: {
  data: FinanceData;
  day: string;
  forms: ReturnType<typeof useLifeForms>;
  region?: HolidayRegion;
}) {
  const items = itemsOf(data);
  const ev = eventsOn(items.events, day, region),
    tk = tasksOn(items.tasks, day),
    bills = billsOn(data, day),
    holiday = holidayOn(day, region);
  if (!holiday && !ev.length && !tk.length && !bills.length) return <p className="monevo-hint">Nada marcado para este dia.</p>;
  return (
    <ul className="monevo-agenda">
      {holiday && (
        <li>
          <Flag size={14} />
          <div className="monevo-row-main">
            <strong>{holiday.name}</strong>
            <small>{HOLIDAY_KIND_LABEL[holiday.kind]}</small>
          </div>
        </li>
      )}
      {ev.map((e) => (
        <li key={e.id}>
          <span className="dot ev" style={colorOf(items.eventTypes, e) ? { background: colorOf(items.eventTypes, e) } : undefined} />
          <button className="monevo-row-main" onClick={() => forms.editEvent(e)}>
            <strong>
              {e.time ? `${eventTimeLabel(e)} · ` : ""}
              {e.title}
            </strong>
            <small>
              {typeLabel(e.type)}
              {e.repeat !== "Nenhuma" ? ` · ${repeatLabel(e).toLowerCase()}` : ""}
              {e.notes ? ` · ${e.notes}` : ""}
            </small>
          </button>
        </li>
      ))}
      {tk.map((t) => (
        <li key={t.id}>
          <TaskCheck task={t} onToggle={forms.toggleTask} />
          <button className={`monevo-row-main${t.done ? " done" : ""}`} onClick={() => forms.editTask(t)}>
            <strong>{t.title}</strong>
            <small>Tarefa · prioridade {t.priority.toLowerCase()}</small>
          </button>
        </li>
      ))}
      {bills.map((b) => (
        <li key={b.id}>
          <span className={`dot ${b.kind === "expense" ? "bill" : "inc"}`} />
          <div className="monevo-row-main">
            <strong>
              {b.kind === "expense" ? "Pagar" : "Receber"}: {b.description}
            </strong>
            <small>
              <Amount value={b.amount} />
            </small>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* =====================================================================
   INÍCIO
   ===================================================================== */
export function TodayView({ data, mutate, navigate }: MonevoProps) {
  const forms = useLifeForms(data, mutate);
  const items = itemsOf(data);
  const now = localDate(),
    date = new Date(),
    h = date.getHours();
  const [tab, setTab] = useState("tasks");
  const [cal, setCal] = useState({ y: date.getFullYear(), m: date.getMonth(), sel: now });
  const [capture, setCapture] = useState("");
  const cash = useCashBalance(data);
  const open = items.tasks.filter((t) => !t.done);
  const late = open.filter((t) => t.due && t.due < now);
  const dueNow = open.filter((t) => t.due && t.due <= now);
  const bills = data.transactions.filter((t) => isBill(t) && t.kind === "expense" && billState(t, now) !== "aberta");
  const billsSum = bills.reduce((a, t) => a + t.amount, 0);
  const todayEvents = eventsOn(items.events, now);
  const prio = open.filter((t) => t.focus || (t.priority === "Alta" && t.due && t.due <= now));
  const agenda = [
    ...todayEvents.map((e) => ({ key: e.id, time: e.time || "dia todo", text: e.title })),
    ...billsOn(data, now).map((b) => ({ key: b.id, time: b.kind === "expense" ? "pagar" : "receber", text: `${b.description} · ${money(b.amount)}` })),
  ];
  const d7 = Array.from({ length: 7 }, (_, i) => plusDays(now, i));
  const upcoming =
    tab === "tasks"
      ? [
          ...late.map((t) => ({ key: t.id, d: t.due, text: t.title, extra: "atrasada" })),
          ...d7.flatMap((d) => tasksOn(items.tasks, d).filter((t) => !t.done).map((t) => ({ key: t.id, d, text: t.title, extra: t.priority }))),
        ]
      : tab === "events"
        ? d7.flatMap((d) => eventsOn(items.events, d).map((e) => ({ key: e.id + d, d, text: e.title, extra: e.time })))
        : [
            ...data.transactions.filter((t) => isBill(t) && t.date < now).map((t) => ({ key: t.id, d: t.date, text: t.description, extra: "vencida" })),
            ...d7.flatMap((d) => billsOn(data, d).map((b) => ({ key: b.id, d, text: b.description, extra: money(b.amount) }))),
          ];
  const projects = items.projects.filter((p) => p.status === "Ativo");
  const progress = (p: Project) => {
    const l = items.tasks.filter((t) => t.project === p.name);
    return l.length ? (l.filter((t) => t.done).length / l.length) * 100 : 0;
  };
  const debtsLate = allDebts(items.debts).filter((x) => x.st === "atrasada").length;
  const quick = async (kind: "task" | "note" | "event") => {
    const v = capture.trim();
    if (kind === "event") {
      setCapture("");
      return forms.editEvent(undefined, { title: v });
    }
    if (!v) return kind === "task" ? forms.editTask(undefined, { due: now }) : forms.editNote();
    if (kind === "task") await saveItem(mutate, "tasks", { title: v, due: now, priority: "Média", project: "", focus: false, done: false, doneAt: "" }, undefined, true);
    else await saveItem(mutate, "notes", { title: v, body: "", tag: "", pinned: false, created: now, updated: now }, undefined, true);
    setCapture("");
    toast.success(kind === "task" ? "Tarefa criada para hoje." : "Nota criada.");
  };
  const weekStart = plusDays(now, -date.getDay());
  const week = Array.from({ length: 7 }, (_, i) => plusDays(weekStart, i));
  const weekTasks = items.tasks.filter((t) => week.includes(t.due) || week.includes(t.doneAt));
  return (
    <>
      <div className="monevo-hero">
        <div>
          <h1>{h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"}</h1>
          <p>
            {longDate(now)} · semana {isoWeek(now)} · “{QUOTES[date.getDate() % QUOTES.length]}”
          </p>
        </div>
        <form
          className="monevo-capture"
          onSubmit={(e) => {
            e.preventDefault();
            void quick("task");
          }}
        >
          <Input value={capture} onChange={(e) => setCapture(e.target.value)} placeholder="Anote algo rápido…" aria-label="Captura rápida" />
          <Button type="submit" size="sm">
            <Plus size={14} /> Tarefa
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => quick("note")}>
            Nota
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => quick("event")}>
            Evento
          </Button>
        </form>
      </div>
      <div className="summary-grid monevo-four">
        <StatCard label="Saldo em conta" value={<Amount value={cash} />} icon={Wallet} tone={cash < 0 ? "negative" : undefined} hint={manualAccounts(data).length ? `${manualAccounts(data).some((a) => a.main) ? "" : "Conta principal + "}${manualAccounts(data).map((a) => a.name).join(" + ")}` : "Recebido − pago − guardado"} />
        <StatCard label="Contas a vencer" value={<Amount value={billsSum} />} icon={Receipt} tone={bills.some((b) => b.date < now) ? "negative" : undefined} hint={bills.length ? `${bills.length} em 7 dias ou vencidas` : "Nada vencendo em 7 dias"} />
        <StatCard label="Tarefas para hoje" value={String(dueNow.length)} icon={CheckCircle} hint={`${late.length ? `${late.length} atrasada(s) · ` : ""}${items.tasks.filter((t) => t.done && t.doneAt === now).length} concluída(s) hoje`} />
        <StatCard label="Compromissos hoje" value={String(todayEvents.length)} icon={CalendarDots} hint={`${projects.length} projeto(s) ativo(s)${debtsLate ? ` · ${debtsLate} dívida(s) atrasada(s)` : ""}`} />
      </div>
      <div className="monevo-two">
        <Section icon={Flag} title="Hoje em resumo" subtitle="Prioridades e agenda do dia">
          <h4 className="monevo-sub">Prioridades</h4>
          {prio.length ? (
            <ul className="monevo-agenda">
              {prio.map((t) => (
                <li key={t.id}>
                  <TaskCheck task={t} onToggle={forms.toggleTask} />
                  <button className="monevo-row-main" onClick={() => forms.editTask(t)}>
                    <strong>{t.title}</strong>
                    <small>{t.focus ? "Foco do dia" : "Alta prioridade"}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="monevo-hint">
              Nenhuma prioridade. Marque uma tarefa como foco do dia.{" "}
              <button className="text-link" onClick={() => forms.editTask(undefined, { focus: true, due: now })}>
                Adicionar prioridade
              </button>
            </p>
          )}
          <h4 className="monevo-sub">Agenda de hoje</h4>
          {agenda.length ? (
            <ul className="monevo-plain">
              {agenda.map((a) => (
                <li key={a.key}>
                  <small>{a.time}</small>
                  <span>{a.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="monevo-hint">Nada na agenda de hoje.</p>
          )}
        </Section>
        <Section
          icon={Clock}
          title="Próximos 7 dias"
          aside={
            <MotionSegmentedControl
              label="Mostrar"
              value={tab}
              onChange={setTab}
              options={[
                ["tasks", "Tarefas"],
                ["events", "Compromissos"],
                ["bills", "Contas"],
              ]}
            />
          }
        >
          {upcoming.length ? (
            <ul className="monevo-plain">
              {upcoming.map((u) => (
                <li key={u.key}>
                  <small>{shortDate(u.d)}</small>
                  <span>{u.text}</span>
                  {u.extra ? <small>{u.extra}</small> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="monevo-hint">Nada previsto para os próximos 7 dias.</p>
          )}
        </Section>
      </div>
      <div className="monevo-three">
        <Section
          icon={CalendarDots}
          title={monthTitle(cal.y, cal.m)}
          aside={
            <>
              <Button size="icon-sm" variant="ghost" aria-label="Mês anterior" onClick={() => setCal((c) => (c.m ? { ...c, m: c.m - 1 } : { ...c, y: c.y - 1, m: 11 }))}>
                <CaretLeft size={15} />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Próximo mês" onClick={() => setCal((c) => (c.m < 11 ? { ...c, m: c.m + 1 } : { ...c, y: c.y + 1, m: 0 }))}>
                <CaretRight size={15} />
              </Button>
            </>
          }
        >
          <MonthGrid data={data} y={cal.y} m={cal.m} sel={cal.sel} onPick={() => navigate("agenda")} />
          <Legend />
        </Section>
        <Section icon={Briefcase} title="Projetos ativos" aside={<Button size="sm" variant="ghost" onClick={() => navigate("projects")}>Ver todos</Button>}>
          {projects.length ? (
            <ul className="monevo-mini">
              {projects.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <span>
                    <strong>{p.name}</strong>
                    <small>{progress(p).toFixed(0)}%</small>
                  </span>
                  <ProgressBar value={progress(p)} size="sm" label={`Progresso de ${p.name}`} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="monevo-hint">Nenhum projeto ativo.</p>
          )}
        </Section>
        <Section icon={ChatText} title="Notas recentes" aside={<Button size="sm" variant="ghost" onClick={() => navigate("notes")}>Ver todas</Button>}>
          {items.notes.length ? (
            <ul className="monevo-mini">
              {[...items.notes]
                .sort((a, b) => b.updated.localeCompare(a.updated))
                .slice(0, 4)
                .map((n) => (
                  <li key={n.id}>
                    <button className="monevo-row-main" onClick={() => forms.editNote(n)}>
                      <strong>{n.title}</strong>
                      <small>{dateLabel(n.updated)}</small>
                    </button>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="monevo-hint">Nenhuma nota recente.</p>
          )}
          <div className="monevo-week">
            <div>
              <small>Tarefas da semana</small>
              <strong>
                {weekTasks.filter((t) => t.done).length}/{weekTasks.length}
              </strong>
            </div>
            <div>
              <small>Compromissos</small>
              <strong>{week.reduce((a, d) => a + eventsOn(items.events, d).length, 0)}</strong>
            </div>
            <div>
              <small>Notas novas</small>
              <strong>{items.notes.filter((n) => n.created >= week[0]).length}</strong>
            </div>
          </div>
        </Section>
      </div>
      {forms.dialog}
    </>
  );
}

/* =====================================================================
   AGENDA
   ===================================================================== */
export function AgendaView({ data, mutate }: MonevoProps) {
  const forms = useLifeForms(data, mutate);
  const items = itemsOf(data);
  const now = localDate();
  const [view, setView] = useState<"semana" | "mes">("semana");
  const [sel, setSel] = useState(now);
  const [region, setRegionState] = useState<HolidayRegion>(() => currentHolidayRegion());
  const setRegion = (next: string) => {
    const value = (HOLIDAY_REGIONS.find((r) => r.value === next)?.value ?? DEFAULT_HOLIDAY_REGION) as HolidayRegion;
    localStorage.setItem(HOLIDAY_STORAGE_KEY, value);
    setRegionState(value);
  };
  const y = Number(sel.slice(0, 4)),
    m = Number(sel.slice(5, 7)) - 1;
  const start = weekStart(sel);
  const move = (n: number) => {
    if (view === "semana") return setSel(plusDays(sel, 7 * n));
    const t = y * 12 + m + n;
    setSel(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-01`);
  };
  const title = view === "semana" ? weekTitle(start) : monthTitle(y, m);
  const repeating = items.events
    .filter((e) => e.repeat !== "Nenhuma" && (!e.until || e.until >= now))
    .sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  const holidays = upcomingHolidays(now, 365, region);
  const hasWork = items.events.some((e) => lookOf(items.eventTypes, e.type) === "expediente");
  const WORK_PRESET = workPreset(items.eventTypes);
  return (
    <>
      <Section
        icon={CalendarDots}
        title={title}
        subtitle={view === "semana" ? "Clique ou arraste nos horários vazios para marcar, de 30 em 30 minutos" : "Compromissos, tarefas, contas e feriados do mês"}
        aside={
          <div className="monevo-actions agenda-actions">
            <MotionSegmentedControl
              label="Visão"
              value={view}
              onChange={(next) => setView(next === "mes" ? "mes" : "semana")}
              options={[
                ["semana", "Semana"],
                ["mes", "Mês"],
              ]}
            />
            <Button size="sm" variant="ghost" onClick={() => setSel(now)}>
              Hoje
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label={view === "semana" ? "Semana anterior" : "Mês anterior"} onClick={() => move(-1)}>
              <CaretLeft size={15} />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label={view === "semana" ? "Próxima semana" : "Próximo mês"} onClick={() => move(1)}>
              <CaretRight size={15} />
            </Button>
            {!hasWork && (
              <Button size="sm" variant="outline" onClick={() => forms.editEvent(undefined, WORK_PRESET)}>
                <Briefcase size={14} /> Horário de trabalho
              </Button>
            )}
            <Button size="sm" className="add-button" onClick={() => forms.editEvent(undefined, { date: sel })}>
              <Plus size={14} /> Compromisso
            </Button>
          </div>
        }
      >
        {view === "semana" ? (
          <WeekGrid
            data={data}
            start={start}
            sel={sel}
            region={region}
            onPick={setSel}
            onEdit={(e) => forms.editEvent(e)}
            onNew={(date, time, endTime) => forms.editEvent(undefined, { date, time, endTime })}
          />
        ) : (
          <>
            <MonthGrid data={data} y={y} m={m} sel={sel} big region={region} onPick={setSel} />
            <Legend />
          </>
        )}
      </Section>
      <div className="monevo-agenda-layout">
        <Section
          icon={Clock}
          title={sel === now ? "Hoje" : longDate(sel)}
          aside={
            <Button size="sm" variant="outline" onClick={() => forms.editTask(undefined, { due: sel })}>
              <Plus size={14} /> Tarefa
            </Button>
          }
        >
          <DayList data={data} day={sel} region={region} forms={forms} />
        </Section>
        <div className="monevo-stack">
          <Section icon={ArrowsClockwise} title="Rotina" subtitle="Compromissos que se repetem">
            {repeating.length ? (
              <ul className="monevo-list">
                {repeating.map((e) => (
                  <li className="monevo-row" key={e.id}>
                    <button className="monevo-row-main" onClick={() => forms.editEvent(e)}>
                      <strong>{e.title}</strong>
                      <small>
                        {repeatLabel(e)} · {eventTimeLabel(e)}
                        {e.skipHolidays ? " · pula feriados" : ""}
                      </small>
                    </button>
                    <StatusPill size="sm">{typeLabel(e.type)}</StatusPill>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyNote
                title="Nenhum compromisso fixo"
                text="Cadastre o horário de trabalho, aulas ou qualquer compromisso que se repete."
                action={
                  <Button size="sm" onClick={() => forms.editEvent(undefined, WORK_PRESET)}>
                    <Briefcase size={14} /> Horário de trabalho
                  </Button>
                }
              />
            )}
          </Section>
          <Section
            icon={Tag}
            title="Tipos"
            subtitle="Usados para organizar os compromissos"
            aside={
              <Button size="sm" variant="outline" onClick={() => forms.editEventType()}>
                <Plus size={14} /> Tipo
              </Button>
            }
          >
            <ul className="monevo-list">
              {items.eventTypes.map((t) => (
                <li className="monevo-row" key={t.id}>
                  <button className="monevo-row-main" onClick={() => forms.editEventType(t)}>
                    <strong>{t.name}</strong>
                    <small>
                      {lookLabel(t.look)} · {items.events.filter((e) => typeLabel(e.type) === t.name).length} compromisso(s)
                    </small>
                  </button>
                  <span className={`monevo-type-swatch look-${t.look}${t.color ? " has-color" : ""}`} style={colorVar(t.color || "")} aria-hidden="true" />
                </li>
              ))}
            </ul>
          </Section>
          <Section
            icon={Flag}
            title="Feriados"
            subtitle="Próximos 12 meses"
            aside={
              <FieldSelect aria-label="Feriados considerados" value={region} onValueChange={setRegion} options={HOLIDAY_REGIONS} />
            }
          >
            <ul className="monevo-plain">
              {holidays.map((h) => (
                <li key={h.date + h.name}>
                  <small>{shortDate(h.date)}</small>
                  <span>{h.name}</span>
                  <small>{HOLIDAY_KIND_LABEL[h.kind]}</small>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
      {forms.dialog}
    </>
  );
}

/* ---------- Semana com grade de horários ---------- */
const HOUR_PX = 48;
/** Cada célula da grade vale 30 minutos. */
const SLOT_MIN = 30;
const SLOT_PX = HOUR_PX / 2;
const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const weekStart = (d: string) => plusDays(d, -new Date(d + "T12:00:00").getDay());
function weekTitle(start: string) {
  const end = plusDays(start, 6);
  const fmt = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d + "T12:00:00").toLocaleDateString("pt-BR", opts);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return sameMonth
    ? `${Number(start.slice(8))} a ${fmt(end, { day: "numeric", month: "long", year: "numeric" })}`
    : `${fmt(start, { day: "numeric", month: "short" })} a ${fmt(end, { day: "numeric", month: "short", year: "numeric" })}`;
}
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Lado a lado: compromissos que se sobrepõem dividem a largura da coluna. */
function layoutDay(events: CalendarEvent[]) {
  const timed = events
    .filter((e) => e.time)
    .map((e) => ({ e, start: minutesOf(e.time), end: eventEnd(e), lane: 0, lanes: 1 }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let cluster: typeof timed = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((x) => x.lane + 1));
    for (const x of cluster) x.lanes = lanes;
    cluster = [];
  };
  for (const item of timed) {
    if (item.start >= clusterEnd) {
      flush();
      clusterEnd = -1;
    }
    const used = new Set(cluster.filter((x) => x.end > item.start).map((x) => x.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    item.lane = lane;
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  flush();
  return timed;
}

function WeekGrid({
  data,
  start,
  sel,
  region,
  onPick,
  onEdit,
  onNew,
}: {
  data: FinanceData;
  start: string;
  sel: string;
  region: HolidayRegion;
  onPick: (d: string) => void;
  onEdit: (e: CalendarEvent) => void;
  onNew: (date: string, time: string, endTime: string) => void;
}) {
  const items = itemsOf(data);
  const now = localDate();
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = plusDays(start, i);
    const events = eventsOn(items.events, d, region);
    return {
      d,
      holiday: holidayOn(d, region),
      allDay: events.filter((e) => !e.time),
      // O expediente fica no fundo da coluna; os outros compromissos ficam por cima.
      bands: events
        .filter((e) => e.time && lookOf(items.eventTypes, e.type) === "expediente")
        .map((e) => ({ e, start: minutesOf(e.time), end: eventEnd(e) })),
      timed: layoutDay(events.filter((e) => !e.time || lookOf(items.eventTypes, e.type) !== "expediente")),
      tasks: tasksOn(items.tasks, d).filter((t) => !t.done).length,
      bills: billsOn(data, d).length,
    };
  });
  const all = days.flatMap((x) => [...x.timed, ...x.bands]);
  // O dia inteiro, de 00:00 a 24:00. A grade rola por dentro e abre perto do horário útil.
  const first = 0;
  const last = 24;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const hour = new Date().getHours();
    const target = hour >= 7 && hour < 18 ? 7 : Math.max(0, hour - 2);
    el.scrollTop = target * HOUR_PX;
  }, []);
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const nowMinutes = clock.getHours() * 60 + clock.getMinutes();
  const top = (minutes: number) => ((minutes - first * 60) / 60) * HOUR_PX;

  // Seleção como no Excel: aperta numa célula de 30 min, arrasta e solta.
  const slots = hours.length * 2;
  const [drag, setDrag] = useState<{ d: string; a: number; b: number } | null>(null);
  const [hover, setHover] = useState<{ d: string; s: number } | null>(null);
  const slotAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(slots - 1, Math.floor((event.clientY - rect.top) / SLOT_PX)));
  };
  const slotTime = (slot: number) => hhmm(Math.min(first * 60 + slot * SLOT_MIN, 24 * 60 - 1));
  const range = (sel: { a: number; b: number }) => [Math.min(sel.a, sel.b), Math.max(sel.a, sel.b) + 1] as const;
  const onDown = (event: React.PointerEvent<HTMLDivElement>, d: string) => {
    if (event.button !== 0 || event.target !== event.currentTarget) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const s = slotAt(event);
    setDrag({ d, a: s, b: s });
  };
  const onMove = (event: React.PointerEvent<HTMLDivElement>, d: string) => {
    const s = slotAt(event);
    if (drag) {
      if (drag.d === d && drag.b !== s) setDrag({ ...drag, b: s });
    } else if (event.target === event.currentTarget) {
      if (hover?.d !== d || hover.s !== s) setHover({ d, s });
    } else if (hover) setHover(null);
  };
  const onUp = () => {
    if (!drag) return;
    const [a, b] = range(drag);
    setDrag(null);
    setHover(null);
    onNew(drag.d, slotTime(a), b * SLOT_MIN + first * 60 >= 24 * 60 ? "23:59" : slotTime(b));
  };

  return (
    <div ref={scroller} className="wk" style={{ "--wk-hour": `${HOUR_PX}px` } as React.CSSProperties}>
      <div className="wk-inner">
        <div className="wk-top">
        <div className="wk-row wk-head">
          <span />
          {days.map(({ d, holiday }) => (
            <button
              key={d}
              type="button"
              className={`wk-day${d === now ? " now" : ""}${d === sel ? " sel" : ""}`}
              aria-pressed={d === sel}
              aria-label={longDate(d)}
              onClick={() => onPick(d)}
            >
              <small>{WEEKDAY_SHORT[new Date(d + "T12:00:00").getDay()]}</small>
              <strong>{Number(d.slice(8))}</strong>
            </button>
          ))}
        </div>
        <div className="wk-row wk-allday">
          <span className="wk-label">Dia todo</span>
          {days.map(({ d, holiday, allDay, tasks, bills }) => (
            <div key={d} className="wk-allday-cell">
              {holiday && (
                <span className={`wk-chip holiday${holiday.kind === "facultativo" ? " optional" : ""}`} title={holiday.name}>
                  {holiday.name}
                </span>
              )}
              {allDay.map((e) => (
                <button key={e.id} type="button" className={`wk-chip${colorOf(items.eventTypes, e) ? " has-color" : ""}`} style={colorVar(colorOf(items.eventTypes, e))} onClick={() => onEdit(e)} title={e.title}>
                  {e.title}
                </button>
              ))}
              {tasks + bills > 0 && (
                <button type="button" className="wk-chip quiet" onClick={() => onPick(d)}>
                  {[tasks ? `${tasks} tarefa${tasks > 1 ? "s" : ""}` : "", bills ? `${bills} conta${bills > 1 ? "s" : ""}` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </button>
              )}
            </div>
          ))}
        </div>
        </div>
        <div className="wk-row wk-body" style={{ height: hours.length * HOUR_PX }}>
          <div className="wk-hours" aria-hidden="true">
            {hours.map((h) => (
              <span key={h} style={{ top: (h - first) * HOUR_PX }}>
                {String(h).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {days.map(({ d, holiday, timed, bands }) => (
            <div
              key={d}
              className={`wk-col${d === now ? " now" : ""}${holiday && holiday.kind !== "facultativo" ? " off" : ""}`}
              onPointerDown={(event) => onDown(event, d)}
              onPointerMove={(event) => onMove(event, d)}
              onPointerUp={onUp}
              onPointerCancel={() => setDrag(null)}
              onPointerLeave={() => setHover(null)}
            >
              {bands.map(({ e, start: s, end }) => (
                <i
                  key={e.id}
                  className={`wk-band${colorOf(items.eventTypes, e) ? " has-color" : ""}`}
                  style={{ top: top(s), height: ((end - s) / 60) * HOUR_PX, ...colorVar(colorOf(items.eventTypes, e)) }}
                  aria-hidden="true"
                >
                  <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => onEdit(e)} title={`${e.title} · ${eventTimeLabel(e)}`}>
                    <strong>{e.title}</strong> <small>{eventTimeLabel(e)}</small>
                  </button>
                </i>
              ))}
              {!drag && hover?.d === d && (
                <i className="wk-hover" style={{ top: hover.s * SLOT_PX, height: SLOT_PX }} aria-hidden="true" />
              )}
              {drag?.d === d &&
                (() => {
                  const [a, b] = range(drag);
                  return (
                    <i className="wk-sel" style={{ top: a * SLOT_PX, height: (b - a) * SLOT_PX }} aria-hidden="true">
                      {slotTime(a)} às {slotTime(b)}
                    </i>
                  );
                })()}
              {timed.map(({ e, start: s, end, lane, lanes }) => (
                <button
                  key={e.id}
                  type="button"
                  className={`wk-ev type-${{ destaque: "event", suave: "personal", tracejado: "study", expediente: "event" }[lookOf(items.eventTypes, e.type)]}${end - s <= 45 ? " compact" : ""}${colorOf(items.eventTypes, e) ? " has-color" : ""}`}
                  style={{
                    ...colorVar(colorOf(items.eventTypes, e)),
                    top: top(s),
                    height: Math.max(((end - s) / 60) * HOUR_PX - 2, 20),
                    left: `calc(${(lane / lanes) * 100}% + 2px)`,
                    width: `calc(${100 / lanes}% - 4px)`,
                  }}
                  onClick={() => onEdit(e)}
                  title={`${e.title} · ${eventTimeLabel(e)}`}
                >
                  <strong>{e.title}</strong>
                  <small>{eventTimeLabel(e)}</small>
                </button>
              ))}
              {d === now && nowMinutes >= first * 60 && nowMinutes <= last * 60 && (
                <i className="wk-now" style={{ top: top(nowMinutes) }} aria-hidden="true" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
   TAREFAS
   ===================================================================== */
export function TasksView({ data, mutate }: MonevoProps) {
  const forms = useLifeForms(data, mutate);
  const items = itemsOf(data);
  const now = localDate();
  const [q, setQ] = useState(""),
    [status, setStatus] = useState("pendentes"),
    [project, setProject] = useState("");
  const list = items.tasks
    .filter(
      (t) =>
        t.title.toLowerCase().includes(q.toLowerCase()) &&
        (!project || t.project === project) &&
        (status === "todas" || (status === "pendentes" ? !t.done : status === "concluidas" ? t.done : !t.done && t.due && t.due < now)),
    )
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due || "9").localeCompare(b.due || "9"));
  const open = items.tasks.filter((t) => !t.done);
  return (
    <>
      <div className="summary-grid">
        <StatCard label="Pendentes" value={String(open.length)} icon={CheckCircle} />
        <StatCard label="Atrasadas" value={String(open.filter((t) => t.due && t.due < now).length)} icon={Warning} tone={open.some((t) => t.due && t.due < now) ? "negative" : undefined} />
        <StatCard label="Concluídas hoje" value={String(items.tasks.filter((t) => t.done && t.doneAt === now).length)} icon={Check} />
      </div>
      <Section
        icon={CheckCircle}
        title="Tarefas"
        aside={
          <Button className="add-button" onClick={() => forms.editTask()}>
            <Plus size={17} /> Nova tarefa
          </Button>
        }
      >
        <div className="monevo-toolbar">
          <div className="monevo-search">
            <MagnifyingGlass size={15} />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar tarefa" aria-label="Buscar tarefa" />
          </div>
          <MotionSegmentedControl
            label="Situação"
            value={status}
            onChange={setStatus}
            options={[
              ["pendentes", "Pendentes"],
              ["atrasadas", "Atrasadas"],
              ["concluidas", "Concluídas"],
              ["todas", "Todas"],
            ]}
          />
          {items.projects.length ? (
            <FieldSelect
              aria-label="Projeto"
              value={project}
              onValueChange={setProject}
              options={[{ value: "", label: "Todos os projetos" }, ...items.projects.map((p) => ({ value: p.name, label: p.name }))]}
            />
          ) : null}
        </div>
        {list.length ? (
          <ul className="monevo-list">
            {list.map((t) => (
              <li key={t.id} className={`monevo-row${t.done ? " is-done" : ""}`}>
                <TaskCheck task={t} onToggle={forms.toggleTask} />
                <button className="monevo-row-main" onClick={() => forms.editTask(t)}>
                  <strong>{t.title}</strong>
                  <small>{[t.project, t.focus ? "Foco do dia" : ""].filter(Boolean).join(" · ") || "Sem projeto"}</small>
                </button>
                {dueLabel(t, now)}
                <StatusPill size="sm" tone={PRIORITY_TONE[t.priority]}>
                  {t.priority}
                </StatusPill>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t.focus ? "Tirar do foco do dia" : "Marcar como foco do dia"}
                  aria-pressed={t.focus}
                  title={t.focus ? "Tirar do foco do dia" : "Foco do dia"}
                  className={t.focus ? "is-on" : ""}
                  onClick={() => saveItem(mutate, "tasks", { focus: !t.focus }, t.id, true)}
                >
                  <Flag size={15} />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote
            title={q || status !== "pendentes" || project ? "Nada encontrado" : "Nenhuma tarefa pendente"}
            text={q || status !== "pendentes" || project ? "Nenhuma tarefa combina com a busca ou o filtro." : "Crie uma tarefa ou use a captura rápida no Início."}
          />
        )}
      </Section>
      {forms.dialog}
    </>
  );
}

/* =====================================================================
   PROJETOS E ÁREAS
   ===================================================================== */
export function ProjectsView({ data, mutate }: MonevoProps) {
  const forms = useLifeForms(data, mutate);
  const items = itemsOf(data);
  const [areaName, setAreaName] = useState("");
  const tasksOf = (p: Project) => items.tasks.filter((t) => t.project === p.name);
  const addArea = async () => {
    const name = areaName.trim();
    if (!name) return;
    if (items.areas.some((a) => a.name.toLowerCase() === name.toLowerCase())) return toast.error("Essa área já existe.");
    await saveItem(mutate, "areas", { name }, undefined, true);
    setAreaName("");
  };
  return (
    <>
      <Section icon={Target} title="Áreas de foco" subtitle="Agrupe projetos por área da vida">
        <div className="monevo-chips">
          {items.areas.map((a) => (
            <span key={a.id} className="monevo-chip">
              {a.name}
              <small>{items.projects.filter((p) => p.area === a.name).length}</small>
              <button
                type="button"
                aria-label={`Remover área ${a.name}`}
                onClick={() =>
                  forms.setDialog(
                    <ConfirmDialog
                      title="Remover área?"
                      message={`Remover “${a.name}”? Os projetos ficam, sem área.`}
                      confirmLabel="Remover"
                      destructive
                      onConfirm={() => deleteItem(mutate, "areas", a.id)}
                      onClose={forms.close}
                    />,
                  )
                }
              >
                <X size={12} />
              </button>
            </span>
          ))}
          <form
            className="monevo-chip-add"
            onSubmit={(e) => {
              e.preventDefault();
              void addArea();
            }}
          >
            <Input value={areaName} onChange={(e) => setAreaName(e.target.value)} placeholder="Nova área" aria-label="Nova área" />
            <Button type="submit" size="sm" variant="outline">
              Adicionar
            </Button>
          </form>
        </div>
      </Section>
      <Section
        icon={Briefcase}
        title="Projetos"
        subtitle="O progresso vem das tarefas ligadas ao projeto"
        aside={
          <Button className="add-button" onClick={() => forms.editProject()}>
            <Plus size={17} /> Novo projeto
          </Button>
        }
      >
        {items.projects.length ? (
          <div className="monevo-piggy-grid">
            {items.projects.map((p) => {
              const l = tasksOf(p),
                done = l.filter((t) => t.done).length,
                pr = l.length ? (done / l.length) * 100 : 0;
              return (
                <article key={p.id} className="monevo-piggy monevo-project">
                  <header>
                    <div>
                      <strong>{p.name}</strong>
                      <small>
                        {p.area || "Sem área"}
                        {p.deadline ? ` · prazo ${dateLabel(p.deadline)}` : ""}
                      </small>
                    </div>
                    <StatusPill size="sm" tone={p.status === "Concluído" ? "positive" : p.status === "Pausado" ? "warning" : "brand"}>
                      {p.status}
                    </StatusPill>
                    <Button size="icon-sm" variant="ghost" aria-label="Editar projeto" onClick={() => forms.editProject(p)}>
                      <PencilSimple size={15} />
                    </Button>
                  </header>
                  <strong className="monevo-piggy-value">{pr.toFixed(0)}%</strong>
                  <ProgressBar value={pr} size="sm" tone={p.status === "Concluído" ? "positive" : "brand"} label={`Progresso de ${p.name}`} />
                  <small className="muted">
                    {done}/{l.length} tarefa(s)
                  </small>
                  <div className="monevo-piggy-actions">
                    <Button size="sm" variant="outline" onClick={() => forms.editTask(undefined, { project: p.name })}>
                      <Plus size={14} /> Tarefa
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyNote title="Nenhum projeto ainda" text="Projetos juntam tarefas com um objetivo. Crie um e ligue tarefas a ele para acompanhar o progresso." />
        )}
      </Section>
      {forms.dialog}
    </>
  );
}

/* =====================================================================
   NOTAS
   ===================================================================== */
export function NotesView({ data, mutate }: MonevoProps) {
  const forms = useLifeForms(data, mutate);
  const items = itemsOf(data);
  const [q, setQ] = useState(""),
    [tag, setTag] = useState("");
  const tags = useMemo(() => [...new Set(items.notes.map((n) => n.tag).filter(Boolean))].sort(), [items.notes]);
  const list = items.notes
    .filter((n) => `${n.title} ${n.body}`.toLowerCase().includes(q.toLowerCase()) && (!tag || n.tag === tag))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated.localeCompare(a.updated));
  return (
    <>
      <Section
        icon={ChatText}
        title="Notas"
        subtitle="Ideias, listas e lembretes"
        aside={
          <Button className="add-button" onClick={() => forms.editNote()}>
            <Plus size={17} /> Nova nota
          </Button>
        }
      >
        <div className="monevo-toolbar">
          <div className="monevo-search">
            <MagnifyingGlass size={15} />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nas notas" aria-label="Buscar nas notas" />
          </div>
          {tags.length ? (
            <FieldSelect aria-label="Etiqueta" value={tag} onValueChange={setTag} options={[{ value: "", label: "Todas as etiquetas" }, ...tags.map((t) => ({ value: t, label: `#${t}` }))]} />
          ) : null}
        </div>
        {list.length ? (
          <div className="monevo-notes">
            {list.map((n) => (
              <article key={n.id} className={`monevo-note${n.pinned ? " pinned" : ""}`}>
                <button className="monevo-note-body" onClick={() => forms.editNote(n)}>
                  <strong>{n.title}</strong>
                  {n.body ? <p>{n.body.length > 280 ? n.body.slice(0, 280) + "…" : n.body}</p> : null}
                </button>
                <footer>
                  <small>
                    {n.tag ? `#${n.tag} · ` : ""}
                    {dateLabel(n.updated)}
                  </small>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={n.pinned ? "Desafixar" : "Fixar no topo"}
                    aria-pressed={n.pinned}
                    className={n.pinned ? "is-on" : ""}
                    onClick={() => saveItem(mutate, "notes", { pinned: !n.pinned }, n.id, true)}
                  >
                    <Flag size={13} />
                  </Button>
                </footer>
              </article>
            ))}
          </div>
        ) : (
          <EmptyNote
            title={q || tag ? "Nenhuma nota encontrada" : "Nenhuma nota ainda"}
            text={q || tag ? undefined : "Anote ideias, listas e lembretes. Use etiquetas para agrupar e fixe as importantes no topo."}
          />
        )}
      </Section>
      {forms.dialog}
    </>
  );
}

