import { NextRequest, NextResponse } from "next/server";
import { cloudRoute } from "@/lib/cloud-store";
import { db } from "@/lib/db";
import { apiError, AppError, guardWrite, modeOf } from "@/lib/http";
import { manageManualAccount } from "@/lib/manual-accounts";

/** Contas manuais (carteira etc.): cria, edita, exclui e transfere entre contas. */
async function handle(request: NextRequest) {
  try {
    guardWrite(request);
    const mode = modeOf(request),
      body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new AppError("Envie os campos da conta.");
    const result = manageManualAccount(db(), mode, request.method, body);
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
