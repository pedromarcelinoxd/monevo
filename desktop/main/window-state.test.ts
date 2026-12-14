import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  pickDisplay,
  sanitizeWindowBounds,
  type DisplayRect,
} from "./window-state.ts";

const display: DisplayRect = { x: 0, y: 0, width: 1920, height: 1080 };
const defaults = { width: 1280, height: 840, minWidth: 960, minHeight: 640 };

describe("estado da janela", () => {
  it("centraliza quando não há estado salvo", () => {
    const bounds = sanitizeWindowBounds(null, display, defaults);
    assert.equal(bounds.width, 1280);
    assert.equal(bounds.height, 840);
    assert.equal(bounds.x, 320);
    assert.equal(bounds.y, 120);
    assert.equal(bounds.maximized, false);
  });

  it("traz de volta uma janela que ficou fora da tela", () => {
    const bounds = sanitizeWindowBounds(
      { x: 4000, y: -900, width: 1280, height: 840, maximized: true },
      display,
      defaults,
    );
    assert.equal(bounds.x, 320);
    assert.equal(bounds.y, 120);
    assert.equal(bounds.maximized, true);
  });

  it("escolhe o monitor que ainda contém o centro da janela", () => {
    const right: DisplayRect = { x: 1920, y: 0, width: 1280, height: 800 };
    const picked = pickDisplay(
      { x: 2000, y: 40, width: 1000, height: 700 },
      [display, right],
      display,
    );
    assert.equal(picked, right);
    const missing = pickDisplay(
      { x: 9000, y: 40, width: 1000, height: 700 },
      [display, right],
      display,
    );
    assert.equal(missing, display);
  });
});
