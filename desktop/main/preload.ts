import { contextBridge, ipcRenderer } from "electron";

export type ClaraPluggyStatus = {
  configured: boolean;
  storage: "safe" | "file" | "none";
};

export type ClaraPluggySaveResult =
  | { ok: true; storage: "safe" | "file" }
  | { ok: false; error: string };

export type ClaraDesktopTheme = "light" | "dark";
export type ClaraDesktopThemeSource = "saved" | "system";

export type ClaraDesktopBridge = {
  platform: string;
  versions: { electron: string; chrome: string };
  openExternal(url: string): Promise<{ ok: boolean }>;
  pluggyStatus(): Promise<ClaraPluggyStatus>;
  savePluggyCredentials(input: {
    clientId: string;
    clientSecret: string;
  }): Promise<ClaraPluggySaveResult>;
  clearPluggyCredentials(): Promise<{ ok: true }>;
  setWindowTheme(
    theme: ClaraDesktopTheme,
    source: ClaraDesktopThemeSource,
  ): Promise<{ ok: boolean }>;
};

const api: ClaraDesktopBridge = {
  platform: process.platform,
  versions: {
    electron: process.versions.electron ?? "",
    chrome: process.versions.chrome ?? "",
  },
  openExternal: (url) => ipcRenderer.invoke("clara:open-external", url),
  pluggyStatus: () => ipcRenderer.invoke("clara:pluggy-status"),
  savePluggyCredentials: (input) => ipcRenderer.invoke("clara:pluggy-save", input),
  clearPluggyCredentials: () => ipcRenderer.invoke("clara:pluggy-clear"),
  setWindowTheme: (theme, source) =>
    ipcRenderer.invoke("clara:set-window-theme", theme, source),
};

contextBridge.exposeInMainWorld("claraDesktop", api);
