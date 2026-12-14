import { NextRequest, NextResponse } from "next/server";
import {
  authEnabled,
  passwordMatches,
  safeNext,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  sessionToken,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Recebe o formulário da tela de senha e cria a sessão. */
export async function POST(request: NextRequest) {
  const form = await request.formData();
  const next = safeNext(String(form.get("next") ?? ""));
  if (!authEnabled()) return NextResponse.redirect(new URL(next, request.url), 303);
  const password = String(form.get("password") ?? "");
  if (!(await passwordMatches(password))) {
    // Pequena espera para atrasar tentativas em sequência.
    await new Promise((resolve) => setTimeout(resolve, 800));
    const back = new URL("/login", request.url);
    back.searchParams.set("erro", "1");
    if (next !== "/") back.searchParams.set("next", next);
    return NextResponse.redirect(back, 303);
  }
  const response = NextResponse.redirect(new URL(next, request.url), 303);
  response.cookies.set(SESSION_COOKIE, await sessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return response;
}

/** Sai: apaga a sessão. */
export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}
