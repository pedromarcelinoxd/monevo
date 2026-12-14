import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { CLARA_PERSONA } from "@/lib/clara-mock-agent";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_MESSAGE = 2_000;
const MAX_CONTEXT = 40_000;
const MAX_TURNS = 12;

const SYSTEM = `${CLARA_PERSONA}

Você é o assistente do Monevo, um app de finanças e organização pessoal.
Responda em português do Brasil, em no máximo 4 frases curtas, sem markdown (sem negrito, títulos ou listas com asterisco).
Use só os números dos dados do usuário que vêm junto da pergunta. Se a resposta não estiver nos dados, diga que não tem essa informação.
Você não cria, altera nem apaga nada no app. Para anotar um gasto, o usuário pode escrever, por exemplo, "gastei 20 no mercado".
Quando fizer sentido, indique a tela do app: Início, Lançamentos, Contas a pagar, Recorrentes, Orçamento, Dívidas, Investimentos, Metas, Relatórios, Agenda, Tarefas.`;

type Turn = { role: "user" | "assistant"; text: string };
type Body = { message?: unknown; context?: unknown; history?: unknown };

function cleanHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is Turn =>
        !!row &&
        typeof row === "object" &&
        (row.role === "user" || row.role === "assistant") &&
        typeof row.text === "string" &&
        row.text.trim() !== "",
    )
    .slice(-MAX_TURNS)
    .map((row) => ({ role: row.role, text: row.text.slice(0, MAX_MESSAGE) }));
}

export async function POST(request: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "IA não configurada." }, { status: 503 });
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }
  const message = typeof body.message === "string" ? body.message.trim().slice(0, MAX_MESSAGE) : "";
  if (!message) return NextResponse.json({ error: "Mensagem vazia." }, { status: 400 });
  const context = typeof body.context === "string" ? body.context.slice(0, MAX_CONTEXT) : "";

  // A conversa precisa começar com o usuário e alternar papéis.
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const turn of cleanHistory(body.history)) {
    if (!messages.length && turn.role !== "user") continue;
    messages.push({ role: turn.role, content: turn.text });
  }
  messages.push({
    role: "user",
    content: `Dados do usuário agora:\n${context || "(sem dados)"}\n\nPergunta: ${message}`,
  });

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages,
    });
    if (response.stop_reason === "refusal") {
      return NextResponse.json({ reply: "Não consigo ajudar com isso." });
    }
    const reply = response.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("")
      .replace(/—/g, ",")
      .trim();
    if (!reply) return NextResponse.json({ error: "Resposta vazia." }, { status: 502 });
    return NextResponse.json({ reply });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: "Chave da IA inválida." }, { status: 503 });
    }
    if (error instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "IA ocupada." }, { status: 503 });
    }
    if (error instanceof Anthropic.APIError) {
      console.error("clara chat:", error.status, error.message);
      return NextResponse.json({ error: "Falha na IA." }, { status: 502 });
    }
    console.error("clara chat:", error);
    return NextResponse.json({ error: "Falha na IA." }, { status: 502 });
  }
}
