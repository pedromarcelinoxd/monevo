import { ApiError, GoogleGenAI, ThinkingLevel, type Content } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import { CLARA_PERSONA } from "@/lib/clara-mock-agent";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_MESSAGE = 2_000;
const MAX_CONTEXT = 40_000;
const MAX_TURNS = 12;
/** Modelo do plano gratuito do Gemini; troque por GEMINI_MODEL se precisar. */
const DEFAULT_MODEL = "gemini-3.6-flash";

const SYSTEM = `${CLARA_PERSONA}

Você é o assistente do Monevo, um app de finanças e organização pessoal.
Responda em português do Brasil, em no máximo 4 frases curtas, sem markdown (sem negrito, títulos ou listas com asterisco).
Responda direto ao que a última mensagem do usuário pede. Não se apresente, não diga seu nome e não cumprimente, a não ser que a mensagem seja só um cumprimento; nesse caso responda com uma frase curta.
Não repita informações que você já deu na conversa e não termine com "Como posso te ajudar?".
Pedidos de dica ou conselho: dê dicas concretas baseadas nos gastos reais do usuário (por exemplo, a categoria que mais pesou no mês e quanto daria para economizar).
Use só os números dos dados do usuário abaixo. Se a resposta não estiver nos dados, diga que não tem essa informação.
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
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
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

  // A conversa começa com o usuário; o Gemini chama o assistente de "model".
  const contents: Content[] = [];
  for (const turn of cleanHistory(body.history)) {
    if (!contents.length && turn.role !== "user") continue;
    contents.push({ role: turn.role === "user" ? "user" : "model", parts: [{ text: turn.text }] });
  }
  contents.push({ role: "user", parts: [{ text: message }] });
  const systemInstruction = `${SYSTEM}\n\nDados do usuário agora:\n${context || "(sem dados)"}`;

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const ask = (fast: boolean) =>
    ai.models.generateContentStream({
      model,
      contents,
      config: {
        systemInstruction,
        maxOutputTokens: 2_000,
        // Pensar pouco deixa a resposta rápida; perguntas do chat são simples.
        ...(fast ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } } : {}),
      },
    });

  const started = Date.now();
  let retried = false;
  let chunks: AsyncGenerator<{ text?: string }>;
  let first: IteratorResult<{ text?: string }>;
  try {
    try {
      chunks = await ask(true);
      first = await chunks.next();
    } catch (error) {
      // Modelo sem suporte ao nível mínimo de raciocínio: tenta sem ele.
      if (!(error instanceof ApiError && error.status === 400)) throw error;
      retried = true;
      chunks = await ask(false);
      first = await chunks.next();
    }
  } catch (error) {
    if (error instanceof ApiError) {
      console.error("niko chat:", error.status, error.message);
      // 429: passou do limite diário do plano gratuito.
      const status = error.status === 429 || error.status === 401 || error.status === 403 ? 503 : 502;
      return NextResponse.json({ error: "Falha na IA." }, { status });
    }
    console.error("niko chat:", error);
    return NextResponse.json({ error: "Falha na IA." }, { status: 502 });
  }
  const firstMs = Date.now() - started;

  // Manda o texto aos pedaços, assim que o Gemini escreve.
  const encoder = new TextEncoder();
  const clean = (text: string | undefined) => (text ?? "").replace(/—/g, ",");
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        if (!first.done) controller.enqueue(encoder.encode(clean(first.value.text)));
        for await (const chunk of chunks) controller.enqueue(encoder.encode(clean(chunk.text)));
      } catch (error) {
        console.error("niko chat (meio da resposta):", error);
      } finally {
        console.info(`niko chat: ${model} primeiro trecho ${firstMs} ms, total ${Date.now() - started} ms${retried ? ", sem raciocínio mínimo" : ""}`);
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
