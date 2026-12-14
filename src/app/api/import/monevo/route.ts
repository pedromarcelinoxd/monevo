import { NextRequest, NextResponse } from "next/server";
import { cloudRoute } from "@/lib/cloud-store";
import { db } from "@/lib/db";
import { apiError, AppError, guardWrite, modeOf } from "@/lib/http";
import { autoImportMonevo2, importMonevo2, parseMonevo2 } from "@/lib/monevo-import";
export const dynamic = "force-dynamic";

/** Importa os dados do Monevo 2: { file } com o conteúdo do arquivo, ou { auto: true }. */
export const POST = cloudRoute(async function POST(request: NextRequest) {
  try {
    guardWrite(request);
    const mode = modeOf(request),
      body = await request.json();
    if (!body || typeof body !== "object") throw new AppError("Envie o arquivo.");
    if (body.auto === true) {
      if (mode !== "personal") return NextResponse.json({ ok: true, skipped: true });
      return NextResponse.json(autoImportMonevo2(db()));
    }
    return NextResponse.json(importMonevo2(db(), mode, parseMonevo2(body.file)));
  } catch (error) {
    return apiError(error);
  }
}, apiError);
