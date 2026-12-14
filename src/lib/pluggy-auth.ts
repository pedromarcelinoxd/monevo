const AUTH_URL = "https://api.pluggy.ai/auth";

export type VerifiedPluggyCredentials =
  | { ok: true; clientId: string; clientSecret: string }
  | { ok: false; error: string; status: number };

/** Mensagem para o usuário. Não inclui o corpo da resposta. */
export function pluggyAuthFailureMessage(
  status: number,
  codeDescription = "",
): string {
  if (status === 401 && codeDescription === "CLIENT_SECRET_EXPIRED") {
    return "O Client Secret venceu. Em Aplicações, use Gerar novo secret e cole o novo aqui.";
  }
  if (status === 401) {
    return "A Pluggy não aceitou esses dados. Confira o Client ID e o Client Secret. Se o segredo foi perdido ou venceu, gere outro em Aplicações.";
  }
  if (status === 400) {
    return "A Pluggy recusou o formato. Copie o Client ID e o Client Secret de novo.";
  }
  if (status === 429) {
    return "A Pluggy pediu para esperar. Tente de novo em alguns minutos.";
  }
  return "A Pluggy não confirmou o acesso agora. Tente de novo.";
}

export function pluggyNetworkMessage(error: unknown): string {
  if (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  ) {
    return "A Pluggy demorou para responder. Tente de novo.";
  }
  return "Não foi possível falar com a Pluggy. Verifique a internet e tente de novo.";
}

export function cleanPluggyField(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > 200) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  return trimmed;
}

export function parsePluggyPair(value: unknown): {
  clientId: string;
  clientSecret: string;
} | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { clientId?: unknown; clientSecret?: unknown };
  const clientId = cleanPluggyField(record.clientId);
  const clientSecret = cleanPluggyField(record.clientSecret);
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

async function codeDescription(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (!body || typeof body !== "object") return "";
    const code = (body as { codeDescription?: unknown }).codeDescription;
    return typeof code === "string" ? code : "";
  } catch {
    return "";
  }
}

export async function verifyPluggyCredentials(
  clientId: unknown,
  clientSecret: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedPluggyCredentials> {
  const idText = typeof clientId === "string" ? clientId.trim() : "";
  const secretText = typeof clientSecret === "string" ? clientSecret.trim() : "";
  if (!idText || !secretText) {
    return {
      ok: false,
      error: "Informe o Client ID e o Client Secret.",
      status: 400,
    };
  }
  const pair = parsePluggyPair({ clientId: idText, clientSecret: secretText });
  if (!pair) {
    return {
      ok: false,
      error: "Copie só o Client ID e o Client Secret, sem texto extra.",
      status: 400,
    };
  }
  try {
    const response = await fetchImpl(AUTH_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clientId: pair.clientId,
        clientSecret: pair.clientSecret,
      }),
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    if (!response.ok) {
      return {
        ok: false,
        error: pluggyAuthFailureMessage(
          response.status,
          await codeDescription(response),
        ),
        status: response.status === 401 || response.status === 400 ? 400 : 502,
      };
    }
    const body: unknown = await response.json().catch(() => null);
    if (
      !body ||
      typeof body !== "object" ||
      typeof (body as { apiKey?: unknown }).apiKey !== "string"
    ) {
      return {
        ok: false,
        error: "A Pluggy respondeu sem confirmar o acesso. Tente de novo.",
        status: 502,
      };
    }
    return { ok: true, clientId: pair.clientId, clientSecret: pair.clientSecret };
  } catch (error) {
    return { ok: false, error: pluggyNetworkMessage(error), status: 502 };
  }
}
