import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { DESKTOP_CHROME_BOOT_SCRIPT } from "../src/lib/clara-desktop";

function runBoot(page: {
  claraDesktop?: {
    platform?: string;
    setWindowTheme?: (theme: string, source: string) => void;
  };
  dark?: boolean;
  stored?: string | null;
}) {
  const calls: Array<{ theme: string; source: string }> = [];
  const root = {
    classList: {
      add(name: string) {
        root.classes.add(name);
      },
      contains(name: string) {
        return name === "dark" && page.dark === true;
      },
    },
    classes: new Set<string>(),
    dataset: {} as { desktopPlatform?: string },
  };
  const sandbox = {
    window: {
      claraDesktop: page.claraDesktop
        ? {
            platform: page.claraDesktop.platform,
            setWindowTheme(theme: string, source: string) {
              calls.push({ theme, source });
              page.claraDesktop?.setWindowTheme?.(theme, source);
            },
          }
        : undefined,
    },
    document: { documentElement: root },
    localStorage: {
      getItem() {
        return page.stored ?? null;
      },
    },
  };
  vm.runInNewContext(DESKTOP_CHROME_BOOT_SCRIPT, sandbox);
  return { root, calls };
}

test("o boot do chrome não altera a versão web", () => {
  const { root, calls } = runBoot({});
  assert.equal(root.classes.has("clara-desktop"), false);
  assert.equal(root.dataset.desktopPlatform, undefined);
  assert.deepEqual(calls, []);
});

test("o boot do chrome marca o Electron e envia o tema salvo", () => {
  const { root, calls } = runBoot({
    dark: true,
    stored: "dark",
    claraDesktop: {
      platform: "win32",
      setWindowTheme() {},
    },
  });
  assert.equal(root.classes.has("clara-desktop"), true);
  assert.equal(root.dataset.desktopPlatform, "win32");
  assert.deepEqual(calls, [{ theme: "dark", source: "saved" }]);
});

test("sem preferência salva o boot acompanha o sistema", () => {
  const { calls } = runBoot({
    dark: false,
    stored: null,
    claraDesktop: { platform: "darwin", setWindowTheme() {} },
  });
  assert.deepEqual(calls, [{ theme: "light", source: "system" }]);
});
