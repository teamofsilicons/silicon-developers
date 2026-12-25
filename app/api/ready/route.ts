/** GET /api/ready: whether sign-ins and large uploads can be stored right now. 200, or 503 naming the store that failed. */
import { NextResponse } from "next/server";
import { checkRefreshStore } from "@/lib/server/refresh-store";
import { checkUploadStorage } from "@/lib/server/staged-uploads";

export const dynamic = "force-dynamic";

type State = "ok" | "off" | "failed";
const CHECK_EVERY_MS = 60_000;
let last: { at: number; answer: Promise<{ sessions: State; uploads: State }> } | undefined;

async function state(name: string, check: () => Promise<State>): Promise<State> {
  try {
    return await check();
  } catch (error) {
    console.error(`Readiness: ${name} failed`, error instanceof Error ? `${error.name}: ${error.message}` : "UnknownError");
    return "failed";
  }
}

export async function GET(): Promise<NextResponse> {
  if (!last || Date.now() - last.at > CHECK_EVERY_MS) {
    last = {
      at: Date.now(),
      answer: Promise.all([state("session storage", async () => { await checkRefreshStore(); return "ok"; }), state("upload storage", checkUploadStorage)])
        .then(([sessions, uploads]) => ({ sessions, uploads })),
    };
  }
  const answer = await last.answer;
  const ready = answer.sessions === "ok" && answer.uploads !== "failed";
  return NextResponse.json({ ready, ...answer }, { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
