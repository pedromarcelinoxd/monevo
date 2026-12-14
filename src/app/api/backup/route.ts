import { NextRequest, NextResponse } from "next/server";
import { cloudRoute } from "@/lib/cloud-store";
import { db } from "@/lib/db";
import { apiError, AppError, guardWrite, modeOf } from "@/lib/http";
import { exportBackup, restoreBackup } from "@/lib/monevo-import";
export const dynamic = "force-dynamic";

/** Baixa todos os dados do modo atual em um arquivo JSON. */
export const GET = cloudRoute(function GET(request: NextRequest) {
  try {
    const mode = modeOf(request);
    db();
    return NextResponse.json(exportBackup(db(), mode), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}, apiError);

/** Restaura um backup do Monevo 3 (substitui os dados do modo atual). */
export const POST = cloudRoute(async function POST(request: NextRequest) {
  try {
    guardWrite(request);
    const mode = modeOf(request),
      body = await request.json();
    if (!body || typeof body !== "object") throw new AppError("Arquivo inválido.");
    return NextResponse.json(restoreBackup(db(), mode, body));
  } catch (error) {
    return apiError(error);
  }
}, apiError);
