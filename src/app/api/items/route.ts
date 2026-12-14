import { NextRequest, NextResponse } from "next/server";
import { cloudRoute } from "@/lib/cloud-store";
import { db } from "@/lib/db";
import { apiError, AppError, guardWrite, modeOf } from "@/lib/http";
import { manageItem } from "@/lib/items";

/** Monevo: cria, atualiza e exclui tarefas, notas, dívidas, cofrinhos... */
async function handle(request: NextRequest) {
  try {
    guardWrite(request);
    const mode = modeOf(request),
      body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new AppError("Envie os campos do registro.");
    const result = manageItem(db(), mode, request.method, body);
    return NextResponse.json(result, {
      status: request.method === "POST" ? 201 : 200,
    });
  } catch (error) {
    return apiError(error);
  }
}
export const POST = cloudRoute(handle, apiError);
export const PATCH = cloudRoute(handle, apiError);
export const DELETE = cloudRoute(handle, apiError);
