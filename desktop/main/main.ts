import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  screen,
  shell,
  type Session,
} from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isAppUrl, shouldOpenExternally } from "./navigation-policy";
import { verifyPluggyCredentials } from "./pluggy-auth";
import { startPluggyBroker, type PluggyBroker } from "./pluggy-broker";
import { createPluggyStore, type PluggyStore } from "./pluggy-store";
import { startFinanceServer, type FinanceServer } from "./server";
import { pickLatestDesktopRelease } from "./updater";
import {
  pickDisplay,
  sanitizeWindowBounds,
  type WindowBounds,
} from "./window-state";
import {
  TITLEBAR_HEIGHT,
  browserWindowChrome,
  chromePalette,
  isWindowChromeSource,
  isWindowChromeTheme,
  usesWindowControlsOverlay,
  type WindowChromeSource,
  type WindowChromeTheme,
} from "./window-chrome";

const WINDOW_DEFAULTS = {
  width: 1280,
  height: 840,
  minWidth: 960,
  minHeight: 640,
};

const smoke = process.env.CLARA_DESKTOP_SMOKE === "1";
const preferredPort = Number(process.env.CLARA_DESKTOP_PORT) || 3210;

let mainWindow: BrowserWindow | null = null;
let financeServer: FinanceServer | null = null;
let pluggyStore: PluggyStore | null = null;
let pluggyBroker: PluggyBroker | null = null;
let bootStarted = false;
let ipcReady = false;
let windowTheme: WindowChromeTheme = "light";
let windowThemeSource: WindowChromeSource = "system";
let systemThemeWatchReady = false;

app.setName("Monevo");
if (process.platform === "win32") app.setAppUserModelId("app.clara.finance");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => focusMainWindow());
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) void boot().catch(fail);
  });
  app.on("before-quit", () => {
    void financeServer?.stop();
    void pluggyBroker?.close();
  });
  app
    .whenReady()
    .then(() => boot())
    .catch(fail);
}

async function boot(): Promise<void> {
  if (bootStarted) return;
  bootStarted = true;

  if (smoke) {
    pluggyStore = createPluggyStore(path.join(app.getPath("userData"), "pluggy-credentials.bin"));
    const win = createWindow();
    attachNavigation(win, null);
    registerIpc();
    await win.loadFile(asset("smoke.html"));
    const result: unknown = await win.webContents
      .executeJavaScript(`(async () => {
      const bridge = window.claraDesktop;
      const isolated = typeof window.require === "undefined" && typeof window.process === "undefined";
      if (
        !bridge ||
        typeof bridge.openExternal !== "function" ||
        typeof bridge.setWindowTheme !== "function" ||
        typeof bridge.pluggyStatus !== "function" ||
        typeof bridge.savePluggyCredentials !== "function" ||
        typeof bridge.clearPluggyCredentials !== "function" ||
        !isolated
      ) {
        return false;
      }
      const rejected = await bridge.setWindowTheme("blue", "saved");
      const applied = await bridge.setWindowTheme("dark", "saved");
      return rejected.ok === false && applied.ok === true;
    })()`);
    app.exit(result === true && win.isResizable() ? 0 : 1);
    return;
  }

  const packaged = app.isPackaged;
  const prod = packaged || process.env.CLARA_DESKTOP_PROD === "1";
  const repoRoot = path.resolve(__dirname, "..", "..");
  const userData = app.getPath("userData");
  pluggyStore = createPluggyStore(path.join(userData, "pluggy-credentials.bin"));
  pluggyBroker = await startPluggyBroker(() => pluggyStore?.readSecrets() ?? null);
  const serverEntry = packaged
    ? path.join(process.resourcesPath, "standalone", "server.js")
    : path.join(__dirname, "..", "resources", "standalone", "server.js");

  if (prod && !fs.existsSync(serverEntry)) {
    throw new Error(
      "Servidor de produção não encontrado. No Windows: npm run desktop:dist:win. No Linux: npm run desktop:dist:linux.",
    );
  }

  financeServer = await startFinanceServer({
    mode: prod ? "prod" : "dev",
    repoRoot,
    serverEntry: prod ? serverEntry : undefined,
    preferredPort,
    databasePath: defaultDatabasePath(prod, packaged, repoRoot, userData),
    envFiles: envFiles(prod, packaged, repoRoot, userData),
    logFile: path.join(userData, "logs", "server.log"),
    nodeBinary: process.env.npm_node_execpath || "node",
    electronBinary: process.execPath,
    pluggyBroker: { url: pluggyBroker.url, token: pluggyBroker.token },
  });

  const win = createWindow();
  attachNavigation(win, financeServer.port);
  registerIpc();
  installPermissions(win.webContents.session);
  await win.loadFile(asset("loading.html"));
  await win.loadURL(financeServer.url);
  if (packaged) void offerUpdate(win);
}

function defaultDatabasePath(
  prod: boolean,
  packaged: boolean,
  repoRoot: string,
  userData: string,
): string | undefined {
  if (!prod) return undefined;
  // Os dados ficam em Documentos\Monevo, junto do dados.json do Monevo 2
  if (packaged) return path.join(app.getPath("documents"), "Monevo", "monevo.sqlite");
  return path.join(repoRoot, "data", "finances.sqlite");
}

function envFiles(
  prod: boolean,
  packaged: boolean,
  repoRoot: string,
  userData: string,
): string[] {
  if (!prod) return [];
  if (packaged) {
    return [
      path.join(path.dirname(app.getPath("exe")), ".env.local"),
      path.join(userData, ".env.local"),
    ];
  }
  return [
    path.join(repoRoot, ".env"),
    path.join(repoRoot, ".env.local"),
    path.join(userData, ".env.local"),
  ];
}

function createWindow(): BrowserWindow {
  const stateFile = path.join(app.getPath("userData"), "window-state.json");
  const saved = readWindowState(stateFile);
  const displays = screen.getAllDisplays().map((display) => display.workArea);
  const primary = screen.getPrimaryDisplay().workArea;
  const bounds = sanitizeWindowBounds(
    saved,
    pickDisplay(saved, displays, primary),
    WINDOW_DEFAULTS,
  );
  const icon = asset("icon.png");
  windowTheme = nativeTheme.shouldUseDarkColors ? "dark" : "light";
  windowThemeSource = "system";
  watchSystemTheme();

  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: WINDOW_DEFAULTS.minWidth,
    minHeight: WINDOW_DEFAULTS.minHeight,
    show: false,
    title: "Clara",
    autoHideMenuBar: true,
    ...browserWindowChrome(process.platform, windowTheme),
    ...(fs.existsSync(icon) ? { icon } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  if (bounds.maximized) win.maximize();
  const paint = () => {
    if (!win.isDestroyed()) paintWindowChrome(win);
  };
  win.on("focus", paint);
  win.on("blur", paint);
  win.once("ready-to-show", () => {
    if (win.isDestroyed()) return;
    paintWindowChrome(win);
    win.show();
  });
  rememberWindow(win, stateFile);
  if (!app.isPackaged) {
    win.webContents.on("before-input-event", (_event, input) => {
      if (input.type === "keyDown" && input.key === "F12") {
        win.webContents.toggleDevTools();
      }
    });
  }
  mainWindow = win;
  return win;
}

function attachNavigation(win: BrowserWindow, port: number | null): void {
  const trustedFiles = new Set(
    [asset("loading.html"), asset("smoke.html")].map((file) =>
      path.resolve(file),
    ),
  );

  const inApp = (url: string) => {
    if (url === "about:blank") return true;
    if (port !== null && isAppUrl(url, port)) return true;
    if (!url.startsWith("file:")) return false;
    try {
      const filePath = path.resolve(fileURLToPath(url));
      return trustedFiles.has(filePath);
    } catch {
      return false;
    }
  };

  win.webContents.on("will-navigate", (event, url) => {
    if (inApp(url)) return;
    event.preventDefault();
    if (shouldOpenExternally(url, port)) void shell.openExternal(url);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (shouldOpenExternally(url, port)) void shell.openExternal(url);
    return { action: "deny" };
  });

  win.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });
}

function registerIpc(): void {
  if (ipcReady) return;
  ipcReady = true;
  ipcMain.handle("clara:open-external", async (_event, url: unknown) => {
    if (
      typeof url !== "string" ||
      !shouldOpenExternally(url, financeServer?.port ?? null)
    ) {
      return { ok: false };
    }
    await shell.openExternal(url);
    return { ok: true };
  });
  ipcMain.handle("clara:pluggy-status", () => {
    return pluggyStore?.status() ?? { configured: false, storage: "none" as const };
  });
  ipcMain.handle("clara:pluggy-save", async (_event, input: unknown) => {
    if (!pluggyStore) {
      return { ok: false as const, error: "Não foi possível salvar neste computador." };
    }
    const record =
      input && typeof input === "object"
        ? (input as { clientId?: unknown; clientSecret?: unknown })
        : {};
    const verified = await verifyPluggyCredentials(record.clientId, record.clientSecret);
    if (!verified.ok) return { ok: false as const, error: verified.error };
    try {
      return pluggyStore.save(verified);
    } catch {
      return {
        ok: false as const,
        error: "Não foi possível guardar as credenciais neste computador.",
      };
    }
  });
  ipcMain.handle("clara:pluggy-clear", () => {
    pluggyStore?.clear();
    return { ok: true as const };
  });
  ipcMain.handle(
    "clara:set-window-theme",
    (event, theme: unknown, source: unknown) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || win.isDestroyed()) return { ok: false };
      if (!isWindowChromeTheme(theme) || !isWindowChromeSource(source))
        return { ok: false };
      windowTheme = theme;
      windowThemeSource = source;
      nativeTheme.themeSource = source === "saved" ? theme : "system";
      return paintWindowChrome(win);
    },
  );
}

function paintWindowChrome(win: BrowserWindow): { ok: boolean } {
  try {
    const palette = chromePalette(windowTheme, win.isFocused());
    win.setBackgroundColor(palette.background);
    if (usesWindowControlsOverlay(process.platform)) {
      win.setTitleBarOverlay({
        color: palette.background,
        symbolColor: palette.symbol,
        height: TITLEBAR_HEIGHT,
      });
    }
    return { ok: true };
  } catch (error) {
    console.error(
      "Falha ao pintar a barra da janela",
      error instanceof Error ? error.name : "erro",
    );
    return { ok: false };
  }
}

function watchSystemTheme(): void {
  if (systemThemeWatchReady) return;
  systemThemeWatchReady = true;
  nativeTheme.on("updated", () => {
    if (
      windowThemeSource !== "system" ||
      !mainWindow ||
      mainWindow.isDestroyed()
    )
      return;
    const next: WindowChromeTheme = nativeTheme.shouldUseDarkColors
      ? "dark"
      : "light";
    if (next === windowTheme) return;
    windowTheme = next;
    paintWindowChrome(mainWindow);
  });
}

function installPermissions(session: Session): void {
  const allowed = new Set([
    "media",
    "clipboard-sanitized-write",
    "fullscreen",
    "notifications",
  ]);
  session.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(allowed.has(permission));
  });
  session.setPermissionCheckHandler((_contents, permission) =>
    allowed.has(permission),
  );
}

function rememberWindow(win: BrowserWindow, stateFile: string): void {
  let timer: NodeJS.Timeout | null = null;
  const save = () => {
    if (win.isDestroyed()) return;
    const normal = win.getNormalBounds();
    const payload: WindowBounds = { ...normal, maximized: win.isMaximized() };
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(payload));
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, 300);
  };
  win.on("resize", schedule);
  win.on("move", schedule);
  win.on("close", save);
}

function readWindowState(stateFile: string): Partial<WindowBounds> | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as Partial<WindowBounds>;
  } catch {
    return null;
  }
}

async function offerUpdate(win: BrowserWindow): Promise<void> {
  try {
    const current = app.getVersion();
    const response = await fetch(
      "https://api.github.com/repos/pedromarcelinoxd/monevo/releases?per_page=100",
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `ClaraFinance/${current}`,
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) return;
    const body: unknown = await response.json();
    if (!Array.isArray(body)) return;
    const latest = pickLatestDesktopRelease(
      body.map((release) => {
        const row = release as {
          tag_name?: string;
          draft?: boolean;
          prerelease?: boolean;
          html_url?: string;
        };
        return {
          tagName: row.tag_name,
          draft: row.draft,
          prerelease: row.prerelease,
          htmlUrl: row.html_url,
        };
      }),
      current,
    );
    if (!latest || win.isDestroyed()) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: "info",
      buttons: ["Abrir download", "Agora não"],
      defaultId: 0,
      cancelId: 1,
      title: "Atualização",
      message: `A versão ${latest.version} está disponível.`,
      detail:
        "A página da versão abre no navegador, no Windows e no macOS. A instalação fica manual.",
    });
    if (choice === 0 && shouldOpenExternally(latest.url, null)) {
      await shell.openExternal(latest.url);
    }
  } catch (error) {
    console.error(
      "Falha ao consultar atualizações",
      error instanceof Error ? error.name : "erro",
    );
  }
}

function focusMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function asset(name: string): string {
  return path.join(app.getAppPath(), "build", name);
}

function fail(error: unknown): void {
  const message =
    error instanceof Error ? error.message : "Falha ao abrir a Clara.";
  console.error(message);
  if (!smoke) dialog.showErrorBox("Clara", message);
  app.exit(1);
}
