import { NextResponse, type NextRequest } from "next/server";
import { authEnabled, SESSION_COOKIE, validSession } from "@/lib/auth";

/** Exige a senha do Monevo em todas as páginas e rotas, quando ela está configurada. */
export async function proxy(request: NextRequest) {
  if (!authEnabled()) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  if (
    pathname === "/login" ||
    pathname === "/api/login" ||
    pathname === "/api/webhooks/pluggy" // tem autenticação própria
  )
    return NextResponse.next();
  if (await validSession(request.cookies.get(SESSION_COOKIE)?.value))
    return NextResponse.next();
  if (pathname.startsWith("/api/"))
    return NextResponse.json(
      { error: "Entre com a senha do Monevo." },
      { status: 401 },
    );
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // Arquivos estáticos ficam de fora; páginas e /api passam pela senha.
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpe?g|webp|gif|ico|woff2?|ttf|otf|mp3|wav|webmanifest)$).*)",
  ],
};
