"use client";
import { InstallAppButton } from "./install-app-button";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowsClockwise,
  ArrowsLeftRight,
  Bank,
  Wallet,
  Briefcase,
  CalendarDots,
  ChartBar,
  ChartPieSlice,
  ChatText,
  CheckCircle,
  House,
  Receipt,
  Scales,
  CaretDown,
  ChatCircle,
  Eye,
  EyeSlash,
  Moon,
  Plant,
  Plus,
  GithubLogo,
  SquaresFour,
  Sun,
  Tag,
  Target,
} from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ScrollFade } from "@/components/ui/scroll-fade";
import { categoryFieldOptions } from "@/components/category-mark";
import { FieldSelect } from "@/components/ui/field-select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MonevoMark } from "./monevo-mark";
import { PixelWordmark } from "@/components/pixel-wordmark";
import { ClaraAgentFloat } from "./clara-agent-float";
import { ClaraAgentView } from "./clara-agent-view";
import { ClaraAgentVoiceOverlay } from "./clara-agent-voice-overlay";
import {
  claraAgentHasStarted,
  dockClaraAgentToFloat,
  restoreClaraAgentInline,
} from "@/lib/clara-chat-session";
import dynamic from "next/dynamic";
import type { FormState, Mutate, MutateResult } from "./finance-form";
const FinanceForm = dynamic(() =>
  import("./finance-form").then((module) => module.FinanceForm),
);
import type { CategoryViewState } from "./category-rules-editor";
import { MerchantAssetsContext } from "./merchant-logo";
import { SkulletProvider } from "skullet/react";
import { ClaraViewSkeleton } from "@/components/clara-view-skeleton";
import { claraSkulletTheme } from "@/lib/skullet-theme";
import {
  applyClaraTheme,
  readClaraTheme,
  subscribeClaraTheme,
  THEME_STORAGE_KEY,
  type ClaraTheme,
} from "@/lib/theme";
import { PrivacyContext } from "./finance-privacy";
import {
  AnimatedLabel,
  IconSwap,
  MotionSegmentedControl,
  NavigationIndicator,
  NavAccordion,
  PageEnter,
} from "./finance-motion";
import { PeriodPicker } from "./period-picker";
import {
  DashboardView,
  TransactionsView,
  InvestmentsView,
  GoalsView,
  CategoriesView,
  AccountsView,
  AccountsHeader,
  CategoriesHeader,
} from "./finance-views";
import { RecurringView } from "./finance-recurring";
import {
  BillsView,
  BudgetView,
  DebtsView,
  BalancesView,
  PiggiesSection,
  ReportsView,
} from "./monevo-finance";
import {
  AgendaView,
  NotesView,
  ProjectsView,
  TasksView,
  TodayView,
} from "./monevo-life";
import { CommandTrigger } from "./finance-command-trigger";
const FinanceCommandBar = dynamic(() =>
  import("./finance-command").then((module) => module.FinanceCommandBar),
);
import {
  type AppPeriod,
  currentAppPeriod,
  periodAnchor,
  periodDateBounds,
  periodLabel,
  shiftAppPeriod,
} from "@/lib/analytics";
import { mountClaraAgentTools } from "@/lib/clara-agent-bridge";
import type { ClaraView } from "@/lib/clara-mock-agent";
import type { FinanceData } from "@/lib/types";
import { cn } from "@/lib/utils";
export type View =
  | "today"
  | "agenda"
  | "tasks"
  | "projects"
  | "notes"
  | "bills"
  | "budget"
  | "debts"
  | "reports"
  | "dashboard"
  | "transactions"
  | "recurring"
  | "investments"
  | "goals"
  | "categories"
  | "accounts"
  | "balances"
  | "clara";
const navigationSections = [
  {
    id: "principal",
    label: "Principal",
    items: [
      { id: "today", label: "Início", icon: House },
      { id: "dashboard", label: "Visão geral", icon: SquaresFour },
      { id: "clara", label: "Conversar", icon: ChatCircle },
    ],
  },
  {
    id: "financas",
    label: "Finanças",
    items: [
      { id: "balances", label: "Saldos", icon: Wallet },
      { id: "transactions", label: "Lançamentos", icon: ArrowsLeftRight },
      { id: "bills", label: "Contas a pagar", icon: Receipt },
      { id: "recurring", label: "Recorrentes", icon: CalendarDots },
      { id: "budget", label: "Orçamento", icon: ChartPieSlice },
      { id: "debts", label: "Dívidas", icon: Scales },
      { id: "investments", label: "Investimentos", icon: Plant },
      { id: "goals", label: "Metas", icon: Target },
      { id: "reports", label: "Relatórios", icon: ChartBar },
    ],
  },
  {
    id: "pessoal",
    label: "Organização pessoal",
    items: [
      { id: "agenda", label: "Agenda", icon: CalendarDots },
      { id: "tasks", label: "Tarefas", icon: CheckCircle },
      { id: "projects", label: "Projetos e áreas", icon: Briefcase },
      { id: "notes", label: "Notas", icon: ChatText },
    ],
  },
  {
    id: "organizacao",
    label: "Configurações",
    items: [
      { id: "accounts", label: "Bancos conectados", icon: Bank },
      { id: "categories", label: "Categorias", icon: Tag },
    ],
  },
] as const;
/** Telas portadas do Monevo 2 (têm os próprios botões de ação). */
const MONEVO_VIEWS: View[] = ["today", "agenda", "tasks", "projects", "notes", "bills", "budget", "debts", "reports", "balances"];
const VIEW_TITLES: Partial<Record<View, string>> = {
  agenda: "Agenda",
  tasks: "Tarefas",
  projects: "Projetos e áreas",
  notes: "Notas",
  bills: "Contas a pagar e a receber",
  budget: "Orçamento",
  debts: "Dívidas",
  reports: "Relatórios",
  balances: "Saldos",
};
const subscribePreferences = (callback: () => void) => {
  window.addEventListener("storage", callback);
  window.addEventListener("clara-preferences", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("clara-preferences", callback);
  };
};
function DemoStatusTag({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="demo-status-tag"
      onClick={onClick}
      aria-label="Dados fictícios ativos"
    >
      <span className="sidebar-demo-dot" aria-hidden="true" />
      <span>Dados fictícios</span>
    </button>
  );
}

function usePreference(key: string, fallback: string) {
  const value = useSyncExternalStore(
    subscribePreferences,
    () => localStorage.getItem(key) || fallback,
    () => fallback,
  );
  const save = (next: string) => {
    localStorage.setItem(key, next);
    window.dispatchEvent(new Event("clara-preferences"));
  };
  return [value, save] as const;
}

function useClaraTheme() {
  const theme = useSyncExternalStore(
    subscribeClaraTheme,
    readClaraTheme,
    () => "light" as ClaraTheme,
  );
  const saveTheme = (next: ClaraTheme) => {
    localStorage.setItem(THEME_STORAGE_KEY, next);
    applyClaraTheme(next);
    window.dispatchEvent(new Event("clara-preferences"));
  };
  return [theme, saveTheme] as const;
}

export function FinanceApp() {
  const [view, setView] = useState<View>("today"),
    [data, setData] = useState<FinanceData | null>(null);
  const [theme, saveTheme] = useClaraTheme();
  const [demoEnabled, saveDemoEnabled] = usePreference(
    "clara-demo-enabled",
    process.env.NEXT_PUBLIC_DEMO_DEFAULT === "true" ? "true" : "false",
  );
  const mode = demoEnabled === "true" ? "demo" : "personal";
  const dark = theme === "dark";
  const setDark = (update: (value: boolean) => boolean) =>
    saveTheme(update(dark) ? "dark" : "light");
  // Ocultar valores fica salvo no navegador e vale depois de recarregar.
  const [hiddenPref, saveHiddenPref] = usePreference("monevo-hide-values", "false");
  const hidden = hiddenPref === "true";
  // Lê o valor salvo na hora: o atalho de teclado guarda uma versão antiga desta função.
  const setHidden = (update: (value: boolean) => boolean) =>
    saveHiddenPref(
      update(localStorage.getItem("monevo-hide-values") === "true") ? "true" : "false",
    );
  const [period, setPeriod] = useState<AppPeriod>(() => currentAppPeriod()),
    [monthDirection, setMonthDirection] = useState<1 | -1>(1),
    [category, setCategory] = useState("all"),
    [query, setQuery] = useState(""),
    [txType, setTxType] = useState("all");
  const month = periodAnchor(period);
  const [form, setForm] = useState<FormState | null>(null),
    [refresh, setRefresh] = useState(0),
    [error, setError] = useState("");
  const [categoryView, setCategoryView] = useState<CategoryViewState>({
    view: "categories",
    categoryId: "all",
  });
  const [categoryRuleCreateKey, setCategoryRuleCreateKey] = useState(0);
  const [sidebar, setSidebar] = useState(false),
    [syncing, setSyncing] = useState(false),
    [commandOpen, setCommandOpen] = useState(false);
  const [commandMounted, setCommandMounted] = useState(false);
  if (commandOpen && !commandMounted) setCommandMounted(true);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(
    () =>
      Object.fromEntries(
        navigationSections.map((section) => [section.id, true]),
      ),
  );
  useEffect(() => mountClaraAgentTools(), []);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 700px)");
    const navigation = document.getElementById("main-navigation");
    const main = document.querySelector<HTMLElement>(".app-main");
    const update = () => {
      if (navigation) navigation.inert = media.matches && !sidebar;
      if (main) main.inert = media.matches && sidebar;
    };
    const onKey = (event: KeyboardEvent) => {
      if (media.matches && sidebar && event.key === "Escape") {
        setSidebar(false);
        document
          .querySelector<HTMLButtonElement>(".mobile-navigation-menu")
          ?.focus();
      }
    };
    update();
    media.addEventListener("change", update);
    window.addEventListener("keydown", onKey);
    return () => {
      if (navigation) navigation.inert = false;
      if (main) main.inert = false;
      media.removeEventListener("change", update);
      window.removeEventListener("keydown", onKey);
    };
  }, [sidebar]);
  useEffect(() => {
    // Sempre lê storage/sistema: o snapshot SSR "light" não pode apagar o dark do boot.
    applyClaraTheme(readClaraTheme());
  }, [theme]);
  useEffect(() => {
    let pending: "g" | "c" | null = null;
    let timer = 0;
    const clearPending = () => {
      pending = null;
      window.clearTimeout(timer);
      timer = 0;
    };
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.isContentEditable) return true;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        clearPending();
        setCommandOpen((open) => !open);
        return;
      }
      if (commandOpen || form) return;
      if ((event.metaKey || event.ctrlKey) && event.key === ".") {
        event.preventDefault();
        if (!syncing) void sync();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) {
        clearPending();
        return;
      }
      if (event.key === "Escape") {
        clearPending();
        return;
      }
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (pending) {
        const prefix = pending;
        clearPending();
        event.preventDefault();
        if (prefix === "g") {
          if (key === "v") navigate("dashboard");
          else if (key === "h") navigate("today");
          else if (key === "t") navigate("tasks");
          else if (key === "n") navigate("notes");
          else if (key === "p") navigate("bills");
          else if (key === "o") navigate("budget");
          else if (key === "d") navigate("debts");
          else if (key === "e") navigate("reports");
          else if (key === "s") navigate("agenda");
          else if (key === "l") navigate("transactions");
          else if (key === "r") navigate("recurring");
          else if (key === "i") navigate("investments");
          else if (key === "m") navigate("goals");
          else if (key === "c") navigate("accounts");
          else if (key === "a") navigate("categories");
        } else if (prefix === "c") {
          if (key === "e")
            setForm({ resource: "transactions", kind: "income" });
          else if (key === "s")
            setForm({ resource: "transactions", kind: "expense" });
          else if (key === "i") setForm({ resource: "investments" });
          else if (key === "m") setForm({ resource: "goals" });
          else if (key === "r")
            setForm({ resource: "recurrings", kind: "expense" });
          else if (key === "c") setForm({ resource: "connections" });
        }
        return;
      }
      if (key === "g" || key === "c") {
        event.preventDefault();
        pending = key;
        timer = window.setTimeout(clearPending, 1000);
        return;
      }
      if (key === "t") {
        event.preventDefault();
        setDark((value) => !value);
        return;
      }
      if (key === "h") {
        event.preventDefault();
        setHidden((value) => !value);
        return;
      }
      if (key === "[") {
        event.preventDefault();
        changeMonth(-1);
        return;
      }
      if (key === "]") {
        event.preventDefault();
        changeMonth(1);
        return;
      }
      if (key === "/") {
        event.preventDefault();
        navigate("transactions");
        window.setTimeout(
          () => document.getElementById("transaction-search")?.focus(),
          0,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearPending();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [commandOpen, form, syncing, mode]);
  // Primeira abertura com dados pessoais: traz os dados do Monevo 2 (Documentos\Monevo\dados.json)
  const autoImportTried = useRef(false);
  useEffect(() => {
    if (mode !== "personal" || autoImportTried.current) return;
    autoImportTried.current = true;
    fetch("/api/import/monevo?mode=personal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auto: true }),
    })
      .then((response) => response.json())
      .then((result) => {
        if (result && result.skipped === false) {
          toast.success(result.message || "Dados do Monevo 2 importados.");
          setRefresh((v) => v + 1);
        }
      })
      .catch(() => undefined);
  }, [mode]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/data?mode=${mode}`, { signal: controller.signal })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error);
        setData(json);
        setError("");
      })
      .catch((err) => {
        if (err.name !== "AbortError")
          setError("Não foi possível abrir seus dados. Tente novamente.");
      });
    return () => controller.abort();
  }, [mode, refresh]);
  const openSectionForView = (next: View) => {
    const section = navigationSections.find((entry) =>
      entry.items.some((item) => item.id === next),
    );
    if (!section) return;
    setOpenSections((current) =>
      current[section.id] ? current : { ...current, [section.id]: true },
    );
  };
  const navigate = (next: View) => {
    if (view === "clara" && next !== "clara" && claraAgentHasStarted()) {
      dockClaraAgentToFloat();
    }
    if (next === "clara") {
      restoreClaraAgentInline();
    }
    openSectionForView(next);
    setView(next);
    setSidebar(false);
  };
  const openTransactions = (filters?: { category?: string; type?: string }) => {
    setCategory(filters?.category ?? "all");
    setTxType(filters?.type ?? "all");
    setQuery("");
    navigate("transactions");
  };
  const mutate: Mutate = useCallback(
    async (resource, body, method = "POST", options) => {
      const endpoint =
        resource === "items"
          ? "/api/items"
          : resource === "accounts"
            ? "/api/accounts"
            : `/api/manage/${resource}`;
      const response = await fetch(`${endpoint}?mode=${mode}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setRefresh((v) => v + 1);
      if (!options?.silent)
        toast.success(method === "DELETE" ? "Registro excluído." : "Salvo.");
      return result as MutateResult;
    },
    [mode],
  );
  function changeMode(next: string) {
    if (syncing || (next !== "personal" && next !== "demo")) return;
    setForm(null);
    setData(null);
    setError("");
    setCategory("all");
    setQuery("");
    setCategoryView({ view: "categories", categoryId: "all" });
    saveDemoEnabled(next === "demo" ? "true" : "false");
  }
  async function sync() {
    if (mode === "demo") {
      toast.info("Use seus dados para sincronizar com a Pluggy.");
      return;
    }
    setSyncing(true);
    try {
      const response = await fetch("/api/pluggy/sync?mode=personal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const result = await response.json();
      if (result.results) {
        const failed = result.results.filter((r: { ok: boolean }) => !r.ok);
        if (failed.length) toast.error(failed[0].error);
        if (result.results.some((r: { ok: boolean }) => r.ok))
          toast.success("Seus dados locais foram atualizados.");
        const warning = result.results.find(
          (r: { warning?: string }) => r.warning,
        )?.warning;
        if (warning) toast.warning(warning);
        setRefresh((v) => v + 1);
      } else if (!response.ok) throw new Error(result.error);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Não foi possível sincronizar.",
      );
    } finally {
      setSyncing(false);
    }
  }
  function changeMonth(delta: number) {
    setMonthDirection(delta >= 0 ? 1 : -1);
    setPeriod((current) => shiftAppPeriod(current, delta));
  }
  function goToCurrentMonth() {
    const next = currentAppPeriod();
    setMonthDirection(periodLabel(next) > periodLabel(period) ? 1 : -1);
    setPeriod(next);
  }
  function handlePeriodChange(next: AppPeriod, direction: 1 | -1) {
    setMonthDirection(direction);
    setPeriod(next);
  }
  const periodBounds = periodDateBounds(period);
  const categoryOptions = data
    ? [
        ...new Set([
          ...(view === "goals"
            ? [
                ...data.categories.map((item) => item.name),
                ...data.goals.map((goal) => goal.category),
              ]
            : []),
          ...data.transactions
            .filter(
              (row) =>
                row.currency === "BRL" &&
                (!periodBounds ||
                  (row.date >= periodBounds.from &&
                    row.date <= periodBounds.to)),
            )
            .map((row) => row.category || "Sem categoria"),
          ...(category !== "all" ? [category] : []),
        ]),
      ].sort((a, b) => a.localeCompare(b, "pt-BR"))
    : [];
  const props =
    data?.mode === mode
      ? {
          data,
          month,
          period,
          category,
          setCategory,
          query,
          setQuery,
          txType,
          setTxType,
          openForm: setForm,
          mutate,
          navigate,
          openTransactions,
        }
      : null;
  // Primeiro paint após o skeleton: sem fade (opacity 0). Anima só troca de view.
  const contentReadyRef = useRef(false);
  const viewModeKey = `${view}-${mode}`;
  const viewKeyRef = useRef(viewModeKey);
  const viewChanged = viewKeyRef.current !== viewModeKey;
  viewKeyRef.current = viewModeKey;
  if (!props) contentReadyRef.current = false;
  const firstContentPaint = Boolean(props) && !contentReadyRef.current;
  if (props) contentReadyRef.current = true;
  const animateEnter = Boolean(props) && !firstContentPaint && viewChanged;
  const monevoView = MONEVO_VIEWS.includes(view);
  // A Clara (assistente) conhece as telas do Clara; nas do Monevo ela age como na Visão geral
  const claraView: ClaraView = monevoView ? "dashboard" : (view as ClaraView);
  const mainContent = props ? (
    view === "today" ? (
      <TodayView {...props} />
    ) : view === "agenda" ? (
      <AgendaView {...props} />
    ) : view === "tasks" ? (
      <TasksView {...props} />
    ) : view === "projects" ? (
      <ProjectsView {...props} />
    ) : view === "notes" ? (
      <NotesView {...props} />
    ) : view === "bills" ? (
      <BillsView {...props} />
    ) : view === "budget" ? (
      <BudgetView {...props} />
    ) : view === "debts" ? (
      <DebtsView {...props} />
    ) : view === "reports" ? (
      <ReportsView {...props} />
    ) : view === "balances" ? (
      <BalancesView {...props} />
    ) : view === "dashboard" ? (
      <DashboardView {...props} />
    ) : view === "transactions" ? (
      <TransactionsView {...props} />
    ) : view === "recurring" ? (
      <RecurringView {...props} />
    ) : view === "investments" ? (
      <>
        <InvestmentsView {...props} />
        <PiggiesSection {...props} />
      </>
    ) : view === "goals" ? (
      <GoalsView {...props} />
    ) : view === "categories" ? (
      <CategoriesView
        {...props}
        categoryView={categoryView}
        onCategoryViewChange={setCategoryView}
        createRuleKey={categoryRuleCreateKey}
      />
    ) : view === "clara" ? (
      <ClaraAgentView
        data={props.data}
        currentView={view}
        onNavigate={navigate}
        mutate={mutate}
      />
    ) : (
      <AccountsView {...props} syncing={syncing} sync={sync} />
    )
  ) : null;
  return (
    <SkulletProvider mode="system" theme={claraSkulletTheme} reveal="together">
    <PrivacyContext value={hidden}>
      <MerchantAssetsContext value={data?.merchantAssets ?? []}>
        <div className={`app-shell ${hidden ? "values-hidden" : ""}`}>
          <button
            className={`sidebar-backdrop${sidebar ? " is-open" : ""}`}
            aria-label="Fechar menu"
            aria-hidden={!sidebar}
            tabIndex={sidebar ? 0 : -1}
            onClick={() => setSidebar(false)}
          />
          <aside
            id="main-navigation"
            className={`sidebar ${sidebar ? "is-open" : ""}`}
          >
            <span className="mobile-sheet-handle" aria-hidden="true" />
            <div className="sidebar-top">
              <div className="brand-row">
                <button
                  className="brand"
                  onClick={() => navigate("today")}
                  aria-label="Monevo, página inicial"
                >
                  <MonevoMark className="brand-mark" />
                  <PixelWordmark word="monevo" className="brand-type monevo-wordmark" decorative />
                </button>
                <button
                  className="icon-button privacy-toggle"
                  aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}
                  onClick={() => setHidden((v) => !v)}
                >
                  <IconSwap
                    active={hidden}
                    first={<Eye size={18} />}
                    second={<EyeSlash size={18} />}
                  />
                </button>
              </div>
              <CommandTrigger onOpen={() => setCommandOpen(true)} />
            </div>
            <ScrollFade
              className="sidebar-nav-scroll"
              contentClassName="sidebar-nav"
              color="var(--background)"
            >
              {navigationSections.map((section) => {
                const open = openSections[section.id] ?? true;
                return (
                  <NavAccordion
                    key={section.id}
                    id={`nav-section-${section.id}`}
                    label={section.label}
                    open={open}
                    onToggle={() =>
                      setOpenSections((current) => ({
                        ...current,
                        [section.id]: !open,
                      }))
                    }
                  >
                    {section.items.map(({ id, label, icon: Icon }) => (
                      <Button
                        key={id}
                        type="button"
                        variant="quiet"
                        onClick={() => navigate(id)}
                        className={cn(
                          "nav-item h-9 w-full justify-start rounded-[12px] px-3 text-xs font-normal shadow-none",
                          view === id && "active",
                        )}
                        aria-label={`Abrir ${label}`}
                        aria-current={view === id ? "page" : undefined}
                      >
                        {view === id && <NavigationIndicator />}
                        <Icon size={16} aria-hidden="true" />
                        <span>{label}</span>
                        {id === "goals" && !!data?.goals.length && (
                          <small>{data.goals.length}</small>
                        )}
                        {id === "categories" && !!data?.categories.length && (
                          <small>{data.categories.length}</small>
                        )}
                      </Button>
                    ))}
                  </NavAccordion>
                );
              })}
            </ScrollFade>
            <InstallAppButton />
            <div className="sidebar-bottom">
              <MotionSegmentedControl
                className="theme-switch"
                label="Tema"
                value={dark ? "dark" : "light"}
                onChange={(next) => saveTheme(next === "dark" ? "dark" : "light")}
                options={[
                  [
                    "light",
                    <Sun key="light" size={14} aria-hidden="true" />,
                    "Claro",
                  ],
                  [
                    "dark",
                    <Moon key="dark" size={14} aria-hidden="true" />,
                    "Escuro",
                  ],
                ]}
              />
              <a
                className="icon-button sidebar-help"
                href="https://github.com/pedromarcelinoxd/monevo"
                target="_blank"
                rel="noreferrer"
                aria-label="Abrir projeto no GitHub"
              >
                <GithubLogo size={16} />
              </a>
            </div>
          </aside>
          <ScrollFade
            className="app-main"
            contentClassName="app-main-viewport"
            color="var(--background)"
          >
            <main
              className={cn(
                "main-content",
                view === "clara" && "main-content-agent",
              )}
            >
              {view !== "clara" ? (
              <div
                className={`page-heading${view === "accounts" || view === "categories" ? " page-heading-organization" : ""}`}
              >
                <div
                  className={`page-heading-start${view === "accounts" || view === "categories" ? " organization-menu" : ""}`}
                >
                  {monevoView && VIEW_TITLES[view] ? (
                    <h1 className="monevo-title">{VIEW_TITLES[view]}</h1>
                  ) : null}
                  {["dashboard", "transactions", "recurring", "budget", "reports"].includes(view) ? (
                    <PeriodPicker
                      period={period}
                      direction={monthDirection}
                      onPeriodChange={handlePeriodChange}
                      onShift={changeMonth}
                    />
                  ) : null}
                  {view !== "accounts" && view !== "categories" && !monevoView && (
                    <div className="category-filter">
                      <FieldSelect
                        aria-label="Filtrar por categoria"
                        value={category}
                        onValueChange={setCategory}
                        triggerClassName="category-filter-select"
                        options={categoryFieldOptions(categoryOptions, {
                          categories: data?.categories,
                        })}
                      />
                    </div>
                  )}
                </div>
                {props && view === "categories" && (
                  <CategoriesHeader
                    categoryView={categoryView}
                    onCategoryViewChange={setCategoryView}
                    openForm={setForm}
                    canAddRule={props.data.categories.length > 0}
                    onAddRule={() =>
                      setCategoryRuleCreateKey((key) => key + 1)
                    }
                    leadingAction={
                      mode === "demo" ? (
                        <DemoStatusTag onClick={() => navigate("accounts")} />
                      ) : null
                    }
                  />
                )}
                {props && view === "accounts" && (
                  <AccountsHeader
                    data={props.data}
                    openForm={setForm}
                    syncing={syncing}
                    onDemoChange={(enabled) =>
                      changeMode(enabled ? "demo" : "personal")
                    }
                  />
                )}
                {view === "goals" && (
                  <div className="page-heading-actions">
                    {mode === "demo" && (
                      <DemoStatusTag onClick={() => navigate("accounts")} />
                    )}
                    <Button
                      className="add-button"
                      onClick={() => setForm({ resource: "goals" })}
                    >
                      <Plus size={17} /> Nova meta
                    </Button>
                  </div>
                )}
                {monevoView && mode === "demo" ? (
                  <div className="page-heading-actions">
                    <DemoStatusTag onClick={() => navigate("accounts")} />
                  </div>
                ) : null}
                {view !== "accounts" &&
                  view !== "categories" &&
                  view !== "goals" &&
                  !monevoView && (
                    <div className="page-heading-actions">
                      {mode === "demo" ? (
                        <DemoStatusTag onClick={() => navigate("accounts")} />
                      ) : (
                        <button
                          className="sync-button"
                          onClick={sync}
                          disabled={syncing}
                          aria-label={
                            syncing ? "Sincronizando…" : "Sincronizar"
                          }
                          aria-busy={syncing}
                        >
                          <ArrowsClockwise
                            size={14}
                            className={syncing ? "animate-spin" : ""}
                          />
                          <AnimatedLabel
                            value={syncing ? "Sincronizando…" : "Sincronizar"}
                          />
                        </button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={<Button className="add-button" />}
                        >
                          <Plus size={17} /> Adicionar <CaretDown size={15} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem
                            onSelect={() =>
                              setForm({
                                resource: "transactions",
                                kind: "income",
                              })
                            }
                          >
                            <ArrowDownLeft />
                            Nova entrada
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() =>
                              setForm({
                                resource: "transactions",
                                kind: "expense",
                              })
                            }
                          >
                            <ArrowUpRight />
                            Nova saída
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() =>
                              setForm({ resource: "investments" })
                            }
                          >
                            <Plant />
                            Investimento
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => setForm({ resource: "goals" })}
                          >
                            <Target />
                            Meta
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => setForm({ resource: "categories" })}
                          >
                            <Tag />
                            Categoria
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() =>
                              setForm({
                                resource: "recurrings",
                                kind: "expense",
                              })
                            }
                          >
                            <CalendarDots />
                            Recorrência
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  )}
              </div>
              ) : null}
              {error ? (
                <div className="error-state" role="alert">
                  <h2>Erro ao carregar</h2>
                  <p>{error}</p>
                  <Button onClick={() => setRefresh((v) => v + 1)}>
                    Recarregar
                  </Button>
                </div>
              ) : !props ? (
                <ClaraViewSkeleton view={view} />
              ) : (
                <div
                  className={cn(
                    animateEnter && "view-content",
                    view === "clara" && "view-content-agent",
                  )}
                  key={viewModeKey}
                >
                  {animateEnter ? (
                    <PageEnter>{mainContent}</PageEnter>
                  ) : (
                    mainContent
                  )}
                </div>
              )}
            </main>
          </ScrollFade>
          <nav
            className="mobile-navigation"
            aria-label="Navegação rápida"
            hidden={commandOpen || !!form}
          >
            <button
              type="button"
              className="mobile-navigation-tab"
              aria-current={view === "today" && !sidebar ? "page" : undefined}
              onClick={() => {
                setSidebar(false);
                navigate("today");
              }}
            >
              <House size={21} />
              <span>Início</span>
            </button>
            <button
              type="button"
              className="mobile-navigation-tab"
              aria-current={view === "transactions" && !sidebar ? "page" : undefined}
              onClick={() => {
                setSidebar(false);
                navigate("transactions");
              }}
            >
              <ArrowsLeftRight size={21} />
              <span>Extrato</span>
            </button>
            <button
              type="button"
              className="mobile-navigation-add"
              aria-label="Novo lançamento"
              onClick={() => {
                setSidebar(false);
                setForm({ resource: "transactions", kind: "expense" });
              }}
            >
              <Plus size={22} />
            </button>
            <button
              type="button"
              className="mobile-navigation-tab"
              aria-current={view === "bills" && !sidebar ? "page" : undefined}
              onClick={() => {
                setSidebar(false);
                navigate("bills");
              }}
            >
              <Receipt size={21} />
              <span>Contas</span>
            </button>
            <button
              type="button"
              className="mobile-navigation-tab mobile-navigation-menu"
              aria-label={sidebar ? "Fechar menu" : "Abrir menu"}
              aria-controls="main-navigation"
              aria-expanded={sidebar}
              onClick={() => setSidebar((open) => !open)}
              data-open={sidebar}
            >
              <span className="mobile-menu-glyph" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>Mais</span>
            </button>
          </nav>
          {form && data && (
            <FinanceForm
              key={`${form.resource}-${String(form.record?.id || "new")}-${!!form.contribute}`}
              form={form}
              data={data}
              onClose={() => setForm(null)}
              mutate={mutate}
              onOpenCategoryConfiguration={(categoryId) => {
                setCategoryView({ view: "configuration", categoryId });
                navigate("categories");
              }}
            />
          )}
          {commandMounted && (
            <FinanceCommandBar
              data={data?.mode === mode ? data : null}
              open={commandOpen}
              onOpenChange={setCommandOpen}
              dark={dark}
              hidden={hidden}
              syncing={syncing}
              navigate={navigate}
              openForm={setForm}
              sync={sync}
              setDark={setDark}
              setHidden={setHidden}
              changeMonth={changeMonth}
              goToCurrentMonth={goToCurrentMonth}
            />
          )}
          {data ? (
            <>
              <ClaraAgentFloat
                data={data}
                currentView={claraView}
                onNavigate={navigate}
                mutate={mutate}
              />
              <ClaraAgentVoiceOverlay
                data={data}
                currentView={claraView}
                onNavigate={navigate}
                mutate={mutate}
              />
            </>
          ) : null}
        </div>
      </MerchantAssetsContext>
    </PrivacyContext>
    </SkulletProvider>
  );
}
