import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  TITLEBAR_HEIGHT,
  TRAFFIC_LIGHT_POSITION,
  browserWindowChrome,
  chromePalette,
  isWindowChromeSource,
  isWindowChromeTheme,
  usesWindowControlsOverlay,
} from "./window-chrome.ts";

const repoRoot = path.resolve(process.cwd(), "..");

describe("chrome da janela", () => {
  it("usa o fundo e o símbolo do tema, e esmaece a janela sem foco", () => {
    assert.deepEqual(chromePalette("dark", true), {
      background: "#08090a",
      symbol: "#f7f8f8",
    });
    assert.deepEqual(chromePalette("dark", false), {
      background: "#08090a",
      symbol: "#8a8f98",
    });
    assert.deepEqual(chromePalette("light", true), {
      background: "#f4f4f4",
      symbol: "#171717",
    });
    assert.equal(chromePalette("light", false).symbol, "#666666");
  });

  it("recusa tema ou origem fora do contrato", () => {
    assert.equal(isWindowChromeTheme("dark"), true);
    assert.equal(isWindowChromeTheme("light"), true);
    assert.equal(isWindowChromeTheme("blue"), false);
    assert.equal(isWindowChromeTheme(1), false);
    assert.equal(isWindowChromeSource("saved"), true);
    assert.equal(isWindowChromeSource("system"), true);
    assert.equal(isWindowChromeSource("os"), false);
  });

  it("no Windows e no Linux mantém botões nativos e o resize", () => {
    for (const platform of ["win32", "linux"]) {
      const chrome = browserWindowChrome(platform, "dark");
      assert.equal(usesWindowControlsOverlay(platform), true);
      assert.equal(chrome.titleBarStyle, "hidden");
      assert.equal(chrome.backgroundColor, "#08090a");
      assert.equal(chrome.roundedCorners, true);
      assert.equal(chrome.trafficLightPosition, undefined);
      assert.deepEqual(chrome.titleBarOverlay, {
        color: "#08090a",
        symbolColor: "#f7f8f8",
        height: TITLEBAR_HEIGHT,
      });
      assert.equal("frame" in chrome, false);
      assert.equal("thickFrame" in chrome, false);
      assert.equal("transparent" in chrome, false);
    }
    assert.equal(browserWindowChrome("linux", "dark").darkTheme, true);
    assert.equal(browserWindowChrome("linux", "light").darkTheme, false);
    assert.equal("darkTheme" in browserWindowChrome("win32", "dark"), false);
  });

  it("no macOS posiciona os traffic lights e não desenha o overlay", () => {
    const chrome = browserWindowChrome("darwin", "light");
    assert.equal(usesWindowControlsOverlay("darwin"), false);
    assert.equal(chrome.titleBarStyle, "hidden");
    assert.equal(chrome.backgroundColor, "#f4f4f4");
    assert.deepEqual(chrome.trafficLightPosition, TRAFFIC_LIGHT_POSITION);
    assert.equal(chrome.titleBarOverlay, undefined);
    assert.equal(TRAFFIC_LIGHT_POSITION.y < TITLEBAR_HEIGHT, true);
  });

  it("a faixa do CSS e da tela de abertura usam TITLEBAR_HEIGHT", () => {
    const css = fs.readFileSync(
      path.join(repoRoot, "src/app/finance.css"),
      "utf8",
    );
    const loading = fs.readFileSync(
      path.join(repoRoot, "desktop/build/loading.html"),
      "utf8",
    );
    assert.match(
      css,
      new RegExp(`--clara-titlebar-height:\\s*${TITLEBAR_HEIGHT}px`),
    );
    assert.match(loading, new RegExp(`height:\\s*${TITLEBAR_HEIGHT}px`));
  });
});
