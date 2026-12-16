"use client";
/* =====================================================================
   Monevo: organização pessoal portada do Monevo 2 para o visual do Clara.
   Início · Agenda · Tarefas · Projetos e áreas · Notas
   ===================================================================== */
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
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
  eventsOn,
  isBill,
  isoWeek,
  itemsOf,
  longDate,
  manualAccounts,
  monthTitle,
  plusDays,
  shortDate,
  tasksOn,
} from "@/lib/monevo";
import { allDebts } from "@/lib/debts";
import type { CalendarEvent, FinanceData, Note, Project, Task } from "@/lib/types";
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
  const editEvent = (e?: CalendarEvent, preset: Partial<CalendarEvent> = {}) =>
    setDialog(
      <ItemDialog
        title={e ? "Editar compromisso" : "Novo compromisso"}
        fields={[
          { name: "title", label: "Título", type: "text", required: true },
          { name: "date", label: "Data", type: "date", required: true, half: true },
          { name: "time", label: "Horário (opcional)", type: "time", half: true },
          { name: "type", label: "Tipo", type: "select", options: ["Evento", "Reunião"], half: true },
          { name: "repeat", label: "Repetição", type: "select", options: ["Nenhuma", "Diária", "Semanal", "Mensal"], half: true },
          { name: "notes", label: "Observações (opcional)", type: "text" },
        ]}
        initial={{ type: "Evento", repeat: "Nenhuma", date: localDate(), ...preset, ...e }}
        onSubmit={(v) => saveItem(mutate, "events", v, e?.id)}
        onDelete={e ? () => deleteItem(mutate, "events", e.id) : undefined}
        deleteLabel="Excluir este compromisso (e todas as repetições)?"
        onClose={close}
      />,
    );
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
  return { dialog, setDialog, close, editTask, editEvent, editNote, editProject, toggleTask };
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
}: {
  data: FinanceData;
  y: number;
  m: number;
  sel: string;
  onPick: (d: string) => void;
  big?: boolean;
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
    const bills = billsOn(data, d),
      ev = eventsOn(items.events, d).length,
      tk = tasksOn(items.tasks, d).some((t) => !t.done);
    cells.push(
      <button
        key={d}
        type="button"
        className={`${d === sel ? "sel" : ""}${d === now ? " now" : ""}`}
        aria-label={`${longDate(d)}${ev ? `, ${ev} compromisso(s)` : ""}${bills.length ? `, ${bills.length} conta(s)` : ""}`}
        aria-pressed={d === sel}
        onClick={() => onPick(d)}
      >
        <span>{i}</span>
        <i className="dots" aria-hidden="true">
          {ev ? <u className="ev" /> : null}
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
}: {
  data: FinanceData;
  day: string;
  forms: ReturnType<typeof useLifeForms>;
}) {
  const items = itemsOf(data);
  const ev = eventsOn(items.events, day),
    tk = tasksOn(items.tasks, day),
    bills = billsOn(data, day);
  if (!ev.length && !tk.length && !bills.length) return <p className="monevo-hint">Nada marcado para este dia.</p>;
  return (
    <ul className="monevo-agenda">
      {ev.map((e) => (
        <li key={e.id}>
          <span className="dot ev" />
          <button className="monevo-row-main" onClick={() => forms.editEvent(e)}>
            <strong>
              {e.time ? `${e.time} · ` : ""}
              {e.title}
            </strong>
            <small>
              {e.type}
              {e.repeat !== "Nenhuma" ? ` · repete ${e.repeat.toLowerCase()}` : ""}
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
  const now = localDate();
  const [cal, setCal] = useState({ y: Number(now.slice(0, 4)), m: Number(now.slice(5, 7)) - 1, sel: now });
  const move = (n: number) =>
    setCal((c) => {
      const t = c.y * 12 + c.m + n;
      return { ...c, y: Math.floor(t / 12), m: t % 12 };
    });
  return (
    <div className="monevo-agenda-layout">
      <Section
        icon={CalendarDots}
        title={monthTitle(cal.y, cal.m)}
        subtitle="Compromissos, tarefas com prazo e contas do mês"
        aside={
          <>
            <Button size="sm" variant="ghost" onClick={() => setCal({ y: Number(now.slice(0, 4)), m: Number(now.slice(5, 7)) - 1, sel: now })}>
              Hoje
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="Mês anterior" onClick={() => move(-1)}>
              <CaretLeft size={15} />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="Próximo mês" onClick={() => move(1)}>
              <CaretRight size={15} />
            </Button>
          </>
        }
      >
        <MonthGrid data={data} y={cal.y} m={cal.m} sel={cal.sel} big onPick={(d) => setCal((c) => ({ ...c, sel: d }))} />
        <Legend />
      </Section>
      <Section
        icon={Clock}
        title={cal.sel === now ? "Hoje" : longDate(cal.sel)}
        aside={
          <>
            <Button size="sm" variant="outline" onClick={() => forms.editEvent(undefined, { date: cal.sel })}>
              <Plus size={14} /> Evento
            </Button>
            <Button size="sm" variant="outline" onClick={() => forms.editTask(undefined, { due: cal.sel })}>
              <Plus size={14} /> Tarefa
            </Button>
          </>
        }
      >
        <DayList data={data} day={cal.sel} forms={forms} />
      </Section>
      {forms.dialog}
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

