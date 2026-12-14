export type WindowBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
};

export type DisplayRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type WindowDefaults = {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
};

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

export function pickDisplay(
  saved: Partial<WindowBounds> | null,
  displays: DisplayRect[],
  primary: DisplayRect,
): DisplayRect {
  const x = saved?.x;
  const y = saved?.y;
  const width = saved?.width;
  const height = saved?.height;
  if (
    displays.length === 0 ||
    x === undefined ||
    y === undefined ||
    width === undefined ||
    height === undefined ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    return primary;
  }
  const cx = x + width / 2;
  const cy = y + height / 2;
  return (
    displays.find(
      (display) =>
        cx >= display.x &&
        cx < display.x + display.width &&
        cy >= display.y &&
        cy < display.y + display.height,
    ) ?? primary
  );
}

/** Descarta posição fora da tela. A janela precisa continuar visível. */
export function sanitizeWindowBounds(
  saved: Partial<WindowBounds> | null,
  display: DisplayRect,
  defaults: WindowDefaults,
): WindowBounds {
  const width = clamp(
    finite(saved?.width, defaults.width),
    defaults.minWidth,
    Math.max(defaults.minWidth, display.width),
  );
  const height = clamp(
    finite(saved?.height, defaults.height),
    defaults.minHeight,
    Math.max(defaults.minHeight, display.height),
  );
  const centered = {
    x: display.x + Math.round((display.width - width) / 2),
    y: display.y + Math.round((display.height - height) / 2),
  };
  let x = finite(saved?.x, centered.x);
  let y = finite(saved?.y, centered.y);
  const visible =
    x + width >= display.x + 80 &&
    x <= display.x + display.width - 80 &&
    y >= display.y &&
    y <= display.y + display.height - 80;
  if (!visible) {
    x = centered.x;
    y = centered.y;
  }
  return {
    x,
    y,
    width,
    height,
    maximized: saved?.maximized === true,
  };
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
