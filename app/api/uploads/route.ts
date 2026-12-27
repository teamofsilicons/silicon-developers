/**
 * POST /api/uploads {size}: where the browser should put one large file (lib/server/staged-uploads.ts).
 * 200 {upload: {url, token}}, or {upload: null} when files go through this server. Signed-in accounts only.
 */
import { NextResponse, type NextRequest } from "next/server";
import { clearSession, clientHeaders, errorBody, readSession, refreshSession, sameOriginProblem, writeSession } from "@/lib/server/session";
import { STAGED_UPLOAD_MAXIMUM, createStagedUpload } from "@/lib/server/staged-uploads";
import { recordRequest } from "@/lib/health-metrics";

export const dynamic = "force-dynamic";

function json(status: number, body: unknown): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  recordRequest("/api/uploads");
  const problem = sameOriginProblem(request);
  if (problem) return json(403, errorBody("cross_site_request", problem, "Use the developer site's own pages."));
  const session = readSession(request);
  if (!session) return json(401, errorBody("signed_out", "This browser is not signed in to the developer site.", "Sign in to the developer site again."));
  const current = await refreshSession(session, clientHeaders(request));
  if (!current.ok) {
    if (current.error !== "invalid_grant") return json(503, errorBody("refresh_failed", "Silicon Accounts could not confirm this sign-in.", "Wait a moment and try again."));
    const response = json(401, errorBody("signed_out", "Your sign-in to the developer site ended.", "Sign in to the developer site again."));
    clearSession(response);
    return response;
  }
  const finish = (response: NextResponse) => {
    if (current.session.rt !== session.rt) writeSession(response, current.session);
    return response;
  };
  const size = ((await request.json().catch(() => null)) as { size?: unknown } | null)?.size;
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 1) return finish(json(400, errorBody("invalid_size", "The upload's size is missing or not a number of bytes.", "Choose the file again.")));
  if (size > STAGED_UPLOAD_MAXIMUM) return finish(json(413, errorBody("body_too_large", "This upload exceeds 512 MiB.", "Choose a smaller file.")));
  try {
    return finish(json(200, { upload: await createStagedUpload(current.session.sub, size) }));
  } catch (error) {
    console.error("Staged upload could not be prepared", error instanceof Error ? error.name : "UnknownError");
    return finish(json(503, errorBody("upload_unavailable", "The upload could not be started.", "Wait a moment and try again.")));
  }
}
