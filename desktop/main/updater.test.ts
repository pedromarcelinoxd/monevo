import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isNewerVersion, pickLatestDesktopRelease } from "./updater.ts";

describe("atualização", () => {
  it("compara semver e ignora a ordem da API", () => {
    assert.equal(isNewerVersion("0.2.0", "0.1.0"), true);
    assert.equal(isNewerVersion("0.1.0", "0.1.0"), false);
    assert.equal(isNewerVersion("0.1.9", "0.2.0"), false);

    const picked = pickLatestDesktopRelease(
      [
        {
          tagName: "desktop-v0.1.1",
          htmlUrl: "https://github.com/cesaroeduardo/clara-finance/releases/tag/desktop-v0.1.1",
        },
        {
          tagName: "desktop-v0.3.0",
          htmlUrl: "https://github.com/cesaroeduardo/clara-finance/releases/tag/desktop-v0.3.0",
        },
        {
          tagName: "desktop-v0.9.0-beta",
          htmlUrl: "https://github.com/cesaroeduardo/clara-finance/releases/tag/desktop-v0.9.0-beta",
        },
        {
          tagName: "desktop-v1.0.0",
          draft: true,
          htmlUrl: "https://github.com/cesaroeduardo/clara-finance/releases/tag/desktop-v1.0.0",
        },
        {
          tagName: "companion-v9.0.0",
          htmlUrl: "https://github.com/cesaroeduardo/poe2ai/releases/tag/companion-v9.0.0",
        },
      ],
      "0.1.0",
    );
    assert.deepEqual(picked, {
      version: "0.3.0",
      url: "https://github.com/cesaroeduardo/clara-finance/releases/tag/desktop-v0.3.0",
    });
  });

  it("não aponta atualização quando a instalada já é a maior", () => {
    assert.equal(
      pickLatestDesktopRelease(
        [
          {
            tagName: "desktop-v0.1.0",
            htmlUrl: "https://example.test/0.1.0",
          },
        ],
        "0.1.0",
      ),
      null,
    );
  });
});
