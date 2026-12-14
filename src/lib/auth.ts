/**
 * Senha de acesso do Monevo. Só vale quando a variável MONEVO_PASSWORD existe
 * (na Vercel ela é obrigatória, porque o endereço é público).
 *
 * A sessão é um cookie com um HMAC derivado da senha: trocar a senha encerra
 * todas as sessões. Usa Web Crypto para rodar tanto no proxy quanto nas rotas.
 */
export const SESSION_COOKIE = "monevo_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 180; // 180 dias

export function authEnabled() {
  return Boolean(process.env.MONEVO_PASSWORD);
}

const encoder = new TextEncoder();

function toBase64Url(bytes: ArrayBuffer) {
  let text = "";
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(value: string) {
  const secret =
    process.env.MONEVO_SECRET || `monevo:${process.env.MONEVO_PASSWORD ?? ""}`;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toBase64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

/** Compara textos sem vazar, pelo tempo, onde eles diferem. */
function sameText(a: string, b: string) {
  const left = encoder.encode(a),
    right = encoder.encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++)
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

export async function sessionToken() {
  return hmac(`session:${process.env.MONEVO_PASSWORD ?? ""}`);
}

export async function validSession(token: string | undefined) {
  if (!token) return false;
  return sameText(token, await sessionToken());
}

export async function passwordMatches(password: string) {
  // Compara os HMACs, que têm o mesmo tamanho, em vez das senhas.
  return sameText(
    await hmac(`password:${password}`),
    await hmac(`password:${process.env.MONEVO_PASSWORD ?? ""}`),
  );
}

/** Só aceita voltar para um caminho do próprio app. */
export function safeNext(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
    return "/";
  return next;
}
