export type ReleaseAsset = {
  tagName?: string;
  draft?: boolean;
  prerelease?: boolean;
  htmlUrl?: string;
};

const TAG = /^desktop-v(\d+)\.(\d+)\.(\d+)$/i;

export function parseSemver(value: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(value.trim().replace(/^v/i, ""));
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isNewerVersion(candidate: string, current: string): boolean {
  const next = parseSemver(candidate);
  const installed = parseSemver(current);
  if (!next || !installed) return false;
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== installed[index]) return next[index] > installed[index];
  }
  return false;
}

/**
 * A ordem da API do GitHub não é a ordem semver.
 * O companion do Luminarch escolhe a maior tag estável, não a primeira da lista.
 */
export function pickLatestDesktopRelease(
  releases: ReleaseAsset[],
  currentVersion: string,
): { version: string; url: string } | null {
  let best: { version: string; url: string } | null = null;
  for (const release of releases) {
    const tag = release.tagName ?? "";
    const match = TAG.exec(tag);
    if (!match || release.draft || release.prerelease || !release.htmlUrl) continue;
    const version = `${match[1]}.${match[2]}.${match[3]}`;
    if (!isNewerVersion(version, currentVersion)) continue;
    if (!best || isNewerVersion(version, best.version)) {
      best = { version, url: release.htmlUrl };
    }
  }
  return best;
}
