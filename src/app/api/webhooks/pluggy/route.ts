import { after } from "next/server";
import { withCloudDatabase } from "@/lib/cloud-store";
import { receivePluggyWebhook } from "@/lib/pluggy-webhooks";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withCloudDatabase(() =>
    receivePluggyWebhook(request, (task) =>
      after(() => withCloudDatabase(task)),
    ),
  );
}
