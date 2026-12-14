import { NextRequest, NextResponse } from "next/server";
import { apiError, AppError, guardWrite, modeOf } from "@/lib/http";
import { verifyPluggyCredentials } from "@/lib/pluggy-auth";
import {
  credentialSaveAllowed,
  credentialSaveRefusal,
  removeFileCredentials,
  resolvePluggyCredentials,
  writeFileCredentials,
} from "@/lib/pluggy-credentials";

export const dynamic = "force-dynamic";

function hostnameOf(request: NextRequest) {
  const host = request.headers.get("host") || request.nextUrl.host;
  return new URL(`http://${host}`).hostname;
}

function assertCanSave(request: NextRequest) {
  if (!credentialSaveAllowed(hostnameOf(request))) {
    throw new AppError(credentialSaveRefusal(), 403);
  }
}

export async function GET(request: NextRequest) {
  try {
    modeOf(request);
    const found = await resolvePluggyCredentials();
    return NextResponse.json(
      {
        configured: Boolean(found),
        source: found?.source ?? "none",
        canSave: credentialSaveAllowed(hostnameOf(request)),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    guardWrite(request);
    modeOf(request);
    assertCanSave(request);
    const body: unknown = await request.json();
    const record =
      body && typeof body === "object"
        ? (body as { clientId?: unknown; clientSecret?: unknown })
        : {};
    const verified = await verifyPluggyCredentials(
      record.clientId,
      record.clientSecret,
    );
    if (!verified.ok) throw new AppError(verified.error, verified.status);
    try {
      writeFileCredentials(verified);
    } catch {
      throw new AppError(
        "Não foi possível guardar as credenciais neste computador.",
        500,
      );
    }
    return NextResponse.json({ ok: true, source: "file" });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    guardWrite(request);
    modeOf(request);
    assertCanSave(request);
    removeFileCredentials();
    const found = await resolvePluggyCredentials();
    return NextResponse.json({
      ok: true,
      configured: Boolean(found),
      source: found?.source ?? "none",
    });
  } catch (error) {
    return apiError(error);
  }
}
