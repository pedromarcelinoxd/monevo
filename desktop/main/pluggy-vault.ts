import fs from "node:fs";
import path from "node:path";
import { parsePluggyPair } from "./pluggy-auth.ts";

export type PluggySecrets = { clientId: string; clientSecret: string };

export type CredentialCodec = {
  encrypt: (plain: string) => Buffer;
  decrypt: (blob: Buffer) => string;
};

export type OpenedCredentials = {
  secrets: PluggySecrets;
  storage: "safe" | "file";
};

const MAGIC = Buffer.from("CLRA");

export function sealCredentials(
  secrets: PluggySecrets,
  codec: CredentialCodec | null,
): Buffer {
  const pair = parsePluggyPair(secrets);
  if (!pair) throw new Error("Credenciais inválidas.");
  const json = JSON.stringify(pair);
  if (codec) {
    return Buffer.concat([
      MAGIC,
      Buffer.from([1, 1]),
      codec.encrypt(json),
    ]);
  }
  return Buffer.concat([MAGIC, Buffer.from([1, 0]), Buffer.from(json, "utf8")]);
}

export function openCredentials(
  buffer: Buffer,
  codec: CredentialCodec | null,
): OpenedCredentials | null {
  if (buffer.length < 6) return null;
  if (!buffer.subarray(0, 4).equals(MAGIC)) return null;
  if (buffer[4] !== 1) return null;
  const encrypted = buffer[5] === 1;
  const payload = buffer.subarray(6);
  let json: string;
  try {
    json = encrypted
      ? codec
        ? codec.decrypt(payload)
        : ""
      : payload.toString("utf8");
  } catch {
    return null;
  }
  if (!json) return null;
  try {
    const secrets = parsePluggyPair(JSON.parse(json));
    if (!secrets) return null;
    return { secrets, storage: encrypted ? "safe" : "file" };
  } catch {
    return null;
  }
}

export function readCredentialFile(
  file: string,
  codec: CredentialCodec | null,
): OpenedCredentials | null {
  try {
    return openCredentials(fs.readFileSync(file), codec);
  } catch {
    return null;
  }
}

export function writeCredentialFile(
  file: string,
  secrets: PluggySecrets,
  codec: CredentialCodec | null,
): "safe" | "file" {
  const sealed = sealCredentials(secrets, codec);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, sealed, { mode: 0o600 });
  fs.renameSync(tmp, file);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // No Windows o modo do arquivo não se aplica.
  }
  return codec ? "safe" : "file";
}

export function removeCredentialFile(file: string) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // Já não estava lá.
  }
}
