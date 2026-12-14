import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import type { PluggySecrets } from "./pluggy-vault.ts";

export type PluggyBroker = {
  url: string;
  token: string;
  close: () => Promise<void>;
};

export function isLoopbackAddress(address: string | undefined) {
  return (
    address === "127.0.0.1" ||
    address === "::1" ||
    address === "::ffff:127.0.0.1"
  );
}

function tokensMatch(expected: string, header: string | undefined) {
  if (!header) return false;
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return false;
  const received = Buffer.from(match[1]);
  const wanted = Buffer.from(expected);
  if (received.length !== wanted.length || wanted.length === 0) return false;
  return timingSafeEqual(received, wanted);
}

export function brokerDecision(input: {
  remoteAddress: string | undefined;
  method: string | undefined;
  authorization: string | undefined;
  token: string;
  secrets: PluggySecrets | null;
}): { status: number; body: PluggySecrets | null } {
  if (!isLoopbackAddress(input.remoteAddress)) return { status: 403, body: null };
  if (input.method !== "GET") return { status: 405, body: null };
  if (!tokensMatch(input.token, input.authorization)) return { status: 401, body: null };
  if (!input.secrets) return { status: 204, body: null };
  return { status: 200, body: input.secrets };
}

export function startPluggyBroker(
  read: () => PluggySecrets | null,
): Promise<PluggyBroker> {
  const token = randomBytes(32).toString("hex");
  const server = http.createServer((request, response) => {
    const decision = brokerDecision({
      remoteAddress: request.socket.remoteAddress,
      method: request.method,
      authorization: request.headers.authorization,
      token,
      secrets: read(),
    });
    response.setHeader("cache-control", "no-store");
    if (decision.body) {
      response.writeHead(decision.status, { "content-type": "application/json" });
      response.end(JSON.stringify(decision.body));
      return;
    }
    response.writeHead(decision.status);
    response.end();
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Porta local do cofre indisponível."));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}/credentials`,
        token,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
