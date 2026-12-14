import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  openCredentials,
  readCredentialFile,
  removeCredentialFile,
  sealCredentials,
  writeCredentialFile,
  type CredentialCodec,
} from "./pluggy-vault.ts";

const secrets = { clientId: "client-id-1", clientSecret: "secret-value-1" };

const codec: CredentialCodec = {
  encrypt: (plain) => Buffer.from(plain, "utf8").reverse(),
  decrypt: (blob) => Buffer.from(blob).reverse().toString("utf8"),
};

describe("cofre local da Pluggy", () => {
  it("lacrar com codec e abrir de novo", () => {
    const sealed = sealCredentials(secrets, codec);
    assert.equal(sealed.subarray(0, 4).toString(), "CLRA");
    assert.equal(sealed[5], 1);
    assert.equal(sealed.includes(Buffer.from("secret-value-1")), false);
    const opened = openCredentials(sealed, codec);
    assert.deepEqual(opened?.secrets, secrets);
    assert.equal(opened?.storage, "safe");
    assert.equal(openCredentials(sealed, null), null);
  });

  it("sem codec o arquivo fica restrito ao usuário", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clara-vault-"));
    const file = path.join(dir, "pluggy-credentials.bin");
    assert.equal(writeCredentialFile(file, secrets, null), "file");
    // No Windows o chmod não altera o modo que o stat devolve.
    if (process.platform !== "win32") {
      assert.equal((fs.statSync(file).mode & 0o777) === 0o600, true);
    }
    const opened = readCredentialFile(file, null);
    assert.equal(opened?.storage, "file");
    assert.equal(opened?.secrets.clientSecret, secrets.clientSecret);
    const broken = Buffer.from(fs.readFileSync(file));
    broken[0] = 0;
    fs.writeFileSync(file, broken);
    assert.equal(readCredentialFile(file, null), null);
    removeCredentialFile(file);
    assert.equal(fs.existsSync(file), false);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
