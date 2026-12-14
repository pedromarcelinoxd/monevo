import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isAppUrl,
  isSafeExternalUrl,
  shouldOpenExternally,
} from "./navigation-policy.ts";

describe("navegação da janela", () => {
  it("aceita só o servidor local na porta da Clara", () => {
    assert.equal(isAppUrl("http://127.0.0.1:3210/", 3210), true);
    assert.equal(isAppUrl("http://127.0.0.1:3210/api/data", 3210), true);
    assert.equal(isAppUrl("http://localhost:3210/metas", 3210), true);
    assert.equal(isAppUrl("http://127.0.0.1:3000/", 3210), false);
    assert.equal(isAppUrl("https://127.0.0.1:3210/", 3210), false);
    assert.equal(isAppUrl("http://evil.com/", 3210), false);
    assert.equal(isAppUrl("file:///etc/passwd", 3210), false);
  });

  it("abre no navegador só links http(s) sem credencial", () => {
    assert.equal(isSafeExternalUrl("https://meu.pluggy.ai/"), true);
    assert.equal(isSafeExternalUrl("http://exemplo.test/doc"), true);
    assert.equal(isSafeExternalUrl("https://user:pass@exemplo.test/"), false);
    assert.equal(isSafeExternalUrl("javascript:alert(1)"), false);
    assert.equal(isSafeExternalUrl("file:///tmp/x"), false);
    assert.equal(isSafeExternalUrl("data:text/html,hi"), false);
  });

  it("não manda o próprio app para o navegador", () => {
    assert.equal(shouldOpenExternally("http://127.0.0.1:3210/", 3210), false);
    assert.equal(
      shouldOpenExternally("https://github.com/cesaroeduardo/clara-finance", 3210),
      true,
    );
  });
});
