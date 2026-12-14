import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  pluggyAuthFailureMessage,
  pluggyNetworkMessage,
  verifyPluggyCredentials,
} from "./pluggy-auth.ts";

describe("mensagens da Pluggy no desktop", () => {
  it("não devolve o corpo da resposta", () => {
    assert.match(pluggyAuthFailureMessage(401), /não aceitou/i);
    assert.match(pluggyAuthFailureMessage(401, "CLIENT_SECRET_EXPIRED"), /venceu/i);
    assert.match(pluggyAuthFailureMessage(400), /formato/i);
    assert.match(pluggyAuthFailureMessage(429), /esperar/i);
    assert.match(
      pluggyNetworkMessage(Object.assign(new Error("x"), { name: "TimeoutError" })),
      /demorou/i,
    );
  });

  it("rejeita credencial vazia e 401 sem repetir o segredo", async () => {
    const empty = await verifyPluggyCredentials("", "secret-value-1", async () => {
      throw new Error("não deveria chamar a rede");
    });
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.match(empty.error, /Informe o Client ID/);

    const denied = await verifyPluggyCredentials(
      "client-id-1",
      "secret-value-1",
      async () =>
        new Response(JSON.stringify({ message: "secret-value-1" }), { status: 401 }),
    );
    assert.equal(denied.ok, false);
    if (!denied.ok) assert.equal(denied.error.includes("secret-value-1"), false);
  });
});
