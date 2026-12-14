const APP_HOSTS = new Set(["127.0.0.1", "localhost"]);

export function isAppUrl(url: string, port: number): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:") return false;
    if (!APP_HOSTS.has(parsed.hostname)) return false;
    return parsed.port === String(port);
  } catch {
    return false;
  }
}

/** http(s) sem usuário embutido. file:, data: e javascript: ficam de fora. */
export function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function shouldOpenExternally(url: string, port: number | null): boolean {
  if (!isSafeExternalUrl(url)) return false;
  if (port !== null && isAppUrl(url, port)) return false;
  return true;
}
