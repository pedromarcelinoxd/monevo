import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEnvFile } from "./env-file.ts";

describe("arquivo de ambiente", () => {
  it("ignora comentário e aceita aspas", () => {
    const values = parseEnvFile(`
# segredo
PLUGGY_CLIENT_ID=abc
NEXT_PUBLIC_LOGO_DEV_PUBLISHABLE_KEY="pk_teste"
INVALID-KEY=1
=semnome
`);
    assert.deepEqual(values, {
      PLUGGY_CLIENT_ID: "abc",
      NEXT_PUBLIC_LOGO_DEV_PUBLISHABLE_KEY: "pk_teste",
    });
  });
});
