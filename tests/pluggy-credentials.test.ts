import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import {
  DELETE,
  GET,
  POST,
} from "../src/app/api/pluggy/credentials/route";
import {
  pluggyAuthFailureMessage,
  pluggyNetworkMessage,
  verifyPluggyCredentials,
} from "../src/lib/pluggy-auth";
import {
  credentialSaveAllowed,
  readBrokerCredentials,
  readFileCredentials,
  resolvePluggyCredentials,
  writeFileCredentials,
} from "../src/lib/pluggy-credentials";
import {
  clearPluggyApiKeyCache,
  pluggyApiKey,
} from "../src/lib/pluggy";

const envBackup = {
  CLARA_DESKTOP: process.env.CLARA_DESKTOP,
  CLARA_PLUGGY_FILE: process.env.CLARA_PLUGGY_FILE,
  CLARA_PLUGGY_BROKER: process.env.CLARA_PLUGGY_BROKER,
  CLARA_PLUGGY_TOKEN: process.env.CLARA_PLUGGY_TOKEN,
  PLUGGY_CLIENT_ID: process.env.PLUGGY_CLIENT_ID,
  PLUGGY_CLIENT_SECRET: process.env.PLUGGY_CLIENT_SECRET,
  ALLOW_LAN_ACCESS: process.env.ALLOW_LAN_ACCESS,
  ALLOW_PUBLIC_PREVIEW: process.env.ALLOW_PUBLIC_PREVIEW,
};
const originalFetch = globalThis.fetch;
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "clara-pluggy-"));
const file = path.join(directory, "pluggy-credentials.json");

function restoreEnv() {
  for (const [key, value] of Object.entries(envBackup)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  globalThis.fetch = originalFetch;
  clearPluggyApiKeyCache();
}

after(() => {
  restoreEnv();
  fs.rmSync(directory, { recursive: true, force: true });
});

function reset() {
  delete process.env.CLARA_DESKTOP;
  delete process.env.CLARA_PLUGGY_BROKER;
  delete process.env.CLARA_PLUGGY_TOKEN;
  delete process.env.PLUGGY_CLIENT_ID;
  delete process.env.PLUGGY_CLIENT_SECRET;
  delete process.env.ALLOW_LAN_ACCESS;
  delete process.env.ALLOW_PUBLIC_PREVIEW;
  process.env.CLARA_PLUGGY_FILE = file;
  globalThis.fetch = originalFetch;
  clearPluggyApiKeyCache();
  fs.rmSync(file, { force: true });
}

test("mensagens da Pluggy não devolvem o corpo", () => {
  assert.match(pluggyAuthFailureMessage(401), /não aceitou/i);
  assert.match(pluggyAuthFailureMessage(401, "CLIENT_SECRET_EXPIRED"), /venceu/i);
  assert.match(pluggyAuthFailureMessage(400), /formato/i);
  assert.match(pluggyAuthFailureMessage(429), /esperar/i);
  assert.match(pluggyNetworkMessage(Object.assign(new Error("x"), { name: "TimeoutError" })), /demorou/i);
  assert.equal(pluggyAuthFailureMessage(401).includes("pluggy_sk_"), false);
});

test("verificação aceita apiKey e recusa 401 sem ecoar o segredo", async () => {
  reset();
  let sawSecret = false;
  const result = await verifyPluggyCredentials(
    "client-id-1",
    "secret-value-1",
    async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      sawSecret = body.clientSecret === "secret-value-1";
      return new Response(JSON.stringify({ apiKey: "api-key-de-teste" }), {
        status: 200,
      });
    },
  );
  assert.equal(result.ok, true);
  assert.equal(sawSecret, true);
  if (result.ok) assert.equal("apiKey" in result, false);

  const denied = await verifyPluggyCredentials("client-id-1", "secret-value-1", async () => {
    return new Response(
      JSON.stringify({ message: "secret-value-1 vazou", code: "unauthorized" }),
      { status: 401 },
    );
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.equal(denied.error.includes("secret-value-1"), false);
    assert.equal(denied.error.includes("vazou"), false);
  }
});

test("arquivo local passa na frente do ambiente e o desktop ignora o arquivo", async () => {
  reset();
  process.env.PLUGGY_CLIENT_ID = "env-client-1";
  process.env.PLUGGY_CLIENT_SECRET = "env-secret-1";
  writeFileCredentials(
    { clientId: "file-client-1", clientSecret: "file-secret-1" },
    file,
  );
  const fromFile = await resolvePluggyCredentials();
  assert.equal(fromFile?.source, "file");
  assert.equal(fromFile?.clientId, "file-client-1");
  const mode = fs.statSync(file).mode & 0o777;
  assert.equal(mode, 0o600);

  process.env.CLARA_DESKTOP = "1";
  const fromEnv = await resolvePluggyCredentials({
    readBroker: async () => null,
  });
  assert.equal(fromEnv?.source, "env");
  const fromBroker = await resolvePluggyCredentials({
    readBroker: async () => ({
      clientId: "desk-client-1",
      clientSecret: "desk-secret-1",
    }),
  });
  assert.equal(fromBroker?.source, "desktop");
  assert.equal(fromBroker?.clientId, "desk-client-1");
  assert.equal(readFileCredentials(file)?.clientId, "file-client-1");
});

test("o broker só é chamado em loopback", async () => {
  reset();
  process.env.CLARA_PLUGGY_BROKER = "http://example.com/credentials";
  process.env.CLARA_PLUGGY_TOKEN = "token-local-1";
  let called = false;
  const blocked = await readBrokerCredentials(async () => {
    called = true;
    return new Response(null, { status: 500 });
  });
  assert.equal(blocked, null);
  assert.equal(called, false);

  process.env.CLARA_PLUGGY_BROKER = "http://127.0.0.1:9/credentials";
  const found = await readBrokerCredentials(async () => {
    return new Response(
      JSON.stringify({
        clientId: "broker-client-1",
        clientSecret: "broker-secret-1",
        extra: "não devolver",
      }),
      { status: 200 },
    );
  });
  assert.deepEqual(found, {
    clientId: "broker-client-1",
    clientSecret: "broker-secret-1",
  });
});

test("a chave de API acompanha a credencial e não repete o login", async () => {
  reset();
  process.env.CLARA_DESKTOP = "1";
  process.env.CLARA_PLUGGY_BROKER = "http://127.0.0.1:9/credentials";
  process.env.CLARA_PLUGGY_TOKEN = "token-local-1";
  let secret = "broker-secret-1";
  let authCalls = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/credentials")) {
      return new Response(
        JSON.stringify({ clientId: "broker-client-1", clientSecret: secret }),
        { status: 200 },
      );
    }
    if (url.endsWith("/auth")) {
      authCalls += 1;
      return new Response(JSON.stringify({ apiKey: `key-${authCalls}` }), {
        status: 200,
      });
    }
    throw new Error(`chamada inesperada ${url}`);
  };
  assert.equal(await pluggyApiKey(), "key-1");
  assert.equal(await pluggyApiKey(), "key-1");
  secret = "broker-secret-2";
  assert.equal(await pluggyApiKey(), "key-2");
  assert.equal(authCalls, 2);
});

test("salvar credencial só no loopback, sem rede e sem desktop", async () => {
  reset();
  assert.equal(credentialSaveAllowed("127.0.0.1"), true);
  assert.equal(credentialSaveAllowed("localhost"), true);
  process.env.ALLOW_LAN_ACCESS = "true";
  assert.equal(credentialSaveAllowed("127.0.0.1"), false);
  delete process.env.ALLOW_LAN_ACCESS;
  process.env.ALLOW_PUBLIC_PREVIEW = "true";
  assert.equal(credentialSaveAllowed("127.0.0.1"), false);
  delete process.env.ALLOW_PUBLIC_PREVIEW;
  process.env.CLARA_DESKTOP = "1";
  assert.equal(credentialSaveAllowed("127.0.0.1"), false);
});

function jsonRequest(method: string, url: string, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: {
      host: new URL(url).host,
      origin: new URL(url).origin,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("a rota não grava segredo fora do computador local", async () => {
  reset();
  const status = await GET(new NextRequest("http://127.0.0.1:3000/api/pluggy/credentials"));
  assert.equal(status.status, 200);
  const body = await status.json();
  assert.equal(body.configured, false);
  assert.equal(body.canSave, true);
  assert.equal("clientSecret" in body, false);

  process.env.CLARA_DESKTOP = "1";
  const denied = await POST(
    jsonRequest("POST", "http://127.0.0.1:3000/api/pluggy/credentials", {
      clientId: "client-id-1",
      clientSecret: "secret-value-1",
    }),
  );
  assert.equal(denied.status, 403);
  assert.equal(fs.existsSync(file), false);
  delete process.env.CLARA_DESKTOP;

  const empty = await POST(
    jsonRequest("POST", "http://127.0.0.1:3000/api/pluggy/credentials", {
      clientId: "",
      clientSecret: "",
    }),
  );
  assert.equal(empty.status, 400);
  const emptyBody = await empty.json();
  assert.match(emptyBody.error, /Informe o Client ID/);

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ apiKey: "api-key-de-teste" }), { status: 200 });
  const saved = await POST(
    jsonRequest("POST", "http://127.0.0.1:3000/api/pluggy/credentials", {
      clientId: " client-id-1 ",
      clientSecret: "secret-value-1",
    }),
  );
  assert.equal(saved.status, 200);
  const savedBody = await saved.json();
  assert.equal(savedBody.clientSecret, undefined);
  assert.equal(readFileCredentials(file)?.clientId, "client-id-1");

  const cleared = await DELETE(
    jsonRequest("DELETE", "http://127.0.0.1:3000/api/pluggy/credentials", {}),
  );
  assert.equal(cleared.status, 200);
  assert.equal(readFileCredentials(file), null);
});
