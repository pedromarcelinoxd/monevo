import { safeStorage } from "electron";
import { parsePluggyPair } from "./pluggy-auth.ts";
import {
  readCredentialFile,
  removeCredentialFile,
  writeCredentialFile,
  type CredentialCodec,
  type PluggySecrets,
} from "./pluggy-vault.ts";

export type PluggyStoreStatus = {
  configured: boolean;
  storage: "safe" | "file" | "none";
};

function codec(): CredentialCodec | null {
  try {
    if (!safeStorage.isEncryptionAvailable()) return null;
    return {
      encrypt: (plain) => safeStorage.encryptString(plain),
      decrypt: (blob) => safeStorage.decryptString(blob),
    };
  } catch {
    return null;
  }
}

export function createPluggyStore(file: string) {
  return {
    status(): PluggyStoreStatus {
      const opened = readCredentialFile(file, codec());
      if (!opened) return { configured: false, storage: "none" };
      return { configured: true, storage: opened.storage };
    },
    readSecrets(): PluggySecrets | null {
      return readCredentialFile(file, codec())?.secrets ?? null;
    },
    save(input: unknown): { ok: true; storage: "safe" | "file" } {
      const pair = parsePluggyPair(input);
      if (!pair) throw new Error("Credenciais inválidas.");
      const storage = writeCredentialFile(file, pair, codec());
      return { ok: true, storage };
    },
    clear() {
      removeCredentialFile(file);
    },
  };
}

export type PluggyStore = ReturnType<typeof createPluggyStore>;
