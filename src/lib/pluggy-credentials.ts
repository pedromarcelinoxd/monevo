import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parsePluggyPair } from "./pluggy-auth";

export type PluggyCredentialSource = "desktop" | "file" | "env" | "none";

export type ResolvedPluggyCredentials = {
  clientId: string;
  clientSecret: string;
  source: Exclude<PluggyCredentialSource, "none">;
};

const MAX_FILE_BYTES = 8192;

export function credentialFingerprint(clientId: string, clientSecret: string) {
  return createHash("sha256")
    .update(clientId)
    .update("\0")
    .update(clientSecret)
    .digest("hex");
}

export function pluggyCredentialsPath() {
  if (process.env.CLARA_PLUGGY_FILE) return process.env.CLARA_PLUGGY_FILE;
  return path.join(process.cwd(), "data", "pluggy-credentials.json");
}

export function isLoopbackHostname(hostname: string) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/** A tela web só grava no loopback, sem LAN e sem preview público. No desktop a janela grava. */
export function credentialSaveAllowed(hostname: string) {
  if (process.env.CLARA_DESKTOP === "1") return false;
  if (process.env.ALLOW_PUBLIC_PREVIEW === "true") return false;
  if (process.env.ALLOW_LAN_ACCESS === "true") return false;
  return isLoopbackHostname(hostname);
}

export function credentialSaveRefusal() {
  if (process.env.CLARA_DESKTOP === "1") {
    return "No aplicativo, cole as credenciais na janela. Este endereço não grava o segredo em arquivo.";
  }
  if (
    process.env.ALLOW_PUBLIC_PREVIEW === "true" ||
    process.env.ALLOW_LAN_ACCESS === "true"
  ) {
    return "Com a rede ou o preview público ligados, a tela não grava credencial. Use o .env.local neste computador.";
  }
  return "As credenciais só podem ser salvas neste computador.";
}

export function readEnvCredentials(env: NodeJS.ProcessEnv = process.env) {
  return parsePluggyPair({
    clientId: env.PLUGGY_CLIENT_ID,
    clientSecret: env.PLUGGY_CLIENT_SECRET,
  });
}

export function readFileCredentials(file = pluggyCredentialsPath()) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
    return parsePluggyPair(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return null;
  }
}

export function writeFileCredentials(
  pair: { clientId: string; clientSecret: string },
  file = pluggyCredentialsPath(),
) {
  const clean = parsePluggyPair(pair);
  if (!clean) throw new Error("Credenciais inválidas.");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(clean)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // No Windows o modo do arquivo não se aplica.
  }
}

export function removeFileCredentials(file = pluggyCredentialsPath()) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // Já não estava lá.
  }
}

function brokerUrl(raw: string | undefined) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" || !isLoopbackHostname(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export async function readBrokerCredentials(
  fetchImpl: typeof fetch = fetch,
): Promise<{ clientId: string; clientSecret: string } | null> {
  const url = brokerUrl(process.env.CLARA_PLUGGY_BROKER);
  const token = process.env.CLARA_PLUGGY_TOKEN;
  if (!url || !token) return null;
  try {
    const response = await fetchImpl(url, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
    if (response.status === 204) return null;
    if (!response.ok) return null;
    return parsePluggyPair(await response.json());
  } catch {
    return null;
  }
}

export async function resolvePluggyCredentials(options?: {
  readBroker?: () => Promise<{ clientId: string; clientSecret: string } | null>;
}): Promise<ResolvedPluggyCredentials | null> {
  const readBroker = options?.readBroker ?? (() => readBrokerCredentials());
  if (process.env.CLARA_DESKTOP === "1") {
    const remote = await readBroker();
    if (remote) return { ...remote, source: "desktop" };
    const env = readEnvCredentials();
    if (env) return { ...env, source: "env" };
    return null;
  }
  const file = readFileCredentials();
  if (file) return { ...file, source: "file" };
  const env = readEnvCredentials();
  if (env) return { ...env, source: "env" };
  return null;
}

/** Leitura síncrona para o snapshot. No desktop o cofre entra pelo status, não aqui. */
export function hasLocalPluggyCredentials() {
  if (process.env.CLARA_DESKTOP === "1") return Boolean(readEnvCredentials());
  return Boolean(readFileCredentials() || readEnvCredentials());
}
