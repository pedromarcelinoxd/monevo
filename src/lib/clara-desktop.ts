import { THEME_STORAGE_KEY } from "./theme";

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
  /**
   * Pinta a barra nativa com o tema do app.
   * `saved` trava o tema da janela na escolha da pessoa.
   * `system` acompanha o sistema operacional.
   */
  setWindowTheme(
    theme: ClaraDesktopTheme,
    source: ClaraDesktopThemeSource,
  ): Promise<{ ok: boolean }>;
};

declare global {
  interface Window {
    claraDesktop?: ClaraDesktopBridge;
  }
}

/**
 * Marca o documento como app desktop e sincroniza a cor da barra
 * antes da primeira pintura. No navegador `claraDesktop` não existe
 * e o script não altera a página.
 */
export const DESKTOP_CHROME_BOOT_SCRIPT = `(()=>{try{var b=window.claraDesktop;if(!b||typeof b.setWindowTheme!=="function")return;var r=document.documentElement;r.classList.add("clara-desktop");if(typeof b.platform==="string")r.dataset.desktopPlatform=b.platform;var s=null;try{s=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(err){}var saved=s==="dark"||s==="light";b.setWindowTheme(r.classList.contains("dark")?"dark":"light",saved?"saved":"system")}catch(err){}})();`;
