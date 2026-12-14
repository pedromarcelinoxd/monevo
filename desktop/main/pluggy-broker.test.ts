import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  brokerDecision,
  isLoopbackAddress,
  startPluggyBroker,
} from "./pluggy-broker.ts";

const secrets = { clientId: "client-id-1", clientSecret: "secret-value-1" };

describe("broker local da Pluggy", () => {
  it("recusa endereço que não é loopback, método errado e token errado", () => {
    assert.equal(isLoopbackAddress("10.0.0.8"), false);
    assert.equal(isLoopbackAddress("::ffff:127.0.0.1"), true);
    assert.deepEqual(
      brokerDecision({
        remoteAddress: "10.0.0.8",
        method: "GET",
        authorization: "Bearer segredo",
        token: "segredo",
        secrets,
      }),
      { status: 403, body: null },
    );
    assert.equal(
      brokerDecision({
        remoteAddress: "127.0.0.1",
        method: "POST",
        authorization: "Bearer segredo",
        token: "segredo",
        secrets,
      }).status,
      405,
    );
    assert.equal(
      brokerDecision({
        remoteAddress: "127.0.0.1",
        method: "GET",
        authorization: "Bearer outro",
        token: "segredo",
        secrets,
      }).status,
      401,
    );
    assert.equal(
      brokerDecision({
        remoteAddress: "::1",
        method: "GET",
        authorization: "Bearer segredo",
        token: "segredo",
        secrets: null,
      }).status,
      204,
    );
  });

  it("entrega o segredo só com o token, em 127.0.0.1", async () => {
    let current: typeof secrets | null = null;
    const broker = await startPluggyBroker(() => current);
    try {
      const missing = await fetch(broker.url, {
        headers: { authorization: `Bearer ${broker.token}` },
      });
      assert.equal(missing.status, 204);
      const rejected = await fetch(broker.url, {
        headers: { authorization: "Bearer outro-token" },
      });
      assert.equal(rejected.status, 401);
      current = secrets;
      const accepted = await fetch(broker.url, {
        headers: { authorization: `Bearer ${broker.token}` },
      });
      assert.equal(accepted.status, 200);
      assert.deepEqual(await accepted.json(), secrets);
    } finally {
      await broker.close();
    }
  });
});
