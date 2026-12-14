/**
 * Chrome da janela desktop.
 *
 * Windows e Linux: `titleBarStyle: hidden` com `titleBarOverlay`. Os botões
 * nativos (minimizar, maximizar, fechar) ficam na faixa do cabeçalho. Snap
 * layouts, duplo clique para maximizar e o menu de sistema continuam com o
 * botão nativo. `thickFrame` fica no padrão: desligar remove a sombra, a
 * animação e o resize pela borda.
 *
 * macOS: `titleBarStyle: hidden` com os traffic lights na mesma faixa.
 * `hiddenInset` não recebe a posição vertical que a altura do cabeçalho pede.
 *
 * A borda fina do Windows 11 permanece. O tema nativo (claro ou escuro) pinta
 * essa borda na mesma família de cor do app. Tirar a borda quebraria o resize.
 *
 * As cores acompanham `--background`, `--foreground` e `--muted-foreground`
 * em `src/app/globals.css`. A altura acompanha `--clara-titlebar-height`.
 */

export const TITLEBAR_HEIGHT = 36;

/** Centro aproximado dos traffic lights numa faixa de TITLEBAR_HEIGHT. */
export const TRAFFIC_LIGHT_POSITION = { x: 12, y: 12 };

export type WindowChromeTheme = "light" | "dark";
export type WindowChromeSource = "saved" | "system";

export type ChromePalette = {
  background: string;
  symbol: string;
};

export type TitleBarOverlayChrome = {
  color: string;
  symbolColor: string;
  height: number;
};

export type BrowserWindowChrome = {
  titleBarStyle: "hidden";
  backgroundColor: string;
  roundedCorners: true;
  titleBarOverlay?: TitleBarOverlayChrome;
  trafficLightPosition?: { x: number; y: number };
  darkTheme?: boolean;
};

const PALETTE = {
  light: {
    background: "#f4f4f4",
    symbol: "#171717",
    symbolInactive: "#666666",
  },
  dark: {
    background: "#08090a",
    symbol: "#f7f8f8",
    symbolInactive: "#8a8f98",
  },
} as const;

export function isWindowChromeTheme(
  value: unknown,
): value is WindowChromeTheme {
  return value === "light" || value === "dark";
}

export function isWindowChromeSource(
  value: unknown,
): value is WindowChromeSource {
  return value === "saved" || value === "system";
}

export function chromePalette(
  theme: WindowChromeTheme,
  active: boolean,
): ChromePalette {
  const row = PALETTE[theme];
  return {
    background: row.background,
    symbol: active ? row.symbol : row.symbolInactive,
  };
}

/** Overlay nativo no Windows e no Linux. No macOS os traffic lights ocupam o lugar. */
export function usesWindowControlsOverlay(platform: string): boolean {
  return platform !== "darwin";
}

export function browserWindowChrome(
  platform: string,
  theme: WindowChromeTheme,
): BrowserWindowChrome {
  const palette = chromePalette(theme, true);
  const base: BrowserWindowChrome = {
    titleBarStyle: "hidden",
    backgroundColor: palette.background,
    roundedCorners: true,
  };
  if (platform === "darwin") {
    return { ...base, trafficLightPosition: { ...TRAFFIC_LIGHT_POSITION } };
  }
  return {
    ...base,
    titleBarOverlay: {
      color: palette.background,
      symbolColor: palette.symbol,
      height: TITLEBAR_HEIGHT,
    },
    ...(platform === "linux" ? { darkTheme: theme === "dark" } : {}),
  };
}
