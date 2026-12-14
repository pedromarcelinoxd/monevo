import { MonevoMark } from "@/components/monevo-mark";
import { PixelWordmark } from "@/components/pixel-wordmark";
import { safeNext } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Entrar · Monevo" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; erro?: string }>;
}) {
  const { next, erro } = await searchParams;
  return (
    <main className="monevo-login">
      <form className="monevo-login-card" method="post" action="/api/login">
        <div className="monevo-login-brand">
          <MonevoMark className="brand-mark" />
          <PixelWordmark word="monevo" className="brand-type monevo-wordmark" />
        </div>
        <h1>Entrar</h1>
        <p>Digite a senha para ver suas finanças.</p>
        <input type="hidden" name="next" value={safeNext(next)} />
        <label htmlFor="password">Senha</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? "login-erro" : undefined}
        />
        {erro ? (
          <p id="login-erro" className="monevo-login-error" role="alert">
            Senha incorreta. Tente de novo.
          </p>
        ) : null}
        <button type="submit">Entrar</button>
      </form>
    </main>
  );
}
