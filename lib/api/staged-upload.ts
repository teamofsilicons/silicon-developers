/**
 * How the browser sends a body that may be too large for the site's own server: small bodies go with the request as
 * always; a large one goes to the upload bucket first, and the request then names it (lib/server/staged-uploads.ts).
 */
import { ApiError } from "./errors";

/** Vercel Functions refuse bodies over 4.5 MB. Everything up to this size is sent directly. */
export const DIRECT_BODY_LIMIT = 4_000_000;

/** Whether a body must be staged. Callers ask first, so an ordinary request is still sent at once, in the same tick. */
export function needsStaging(body: unknown): body is Blob | string {
  // A string takes at most three bytes per UTF-16 unit, so a short one needs no measuring.
  if (typeof body === "string") return body.length * 3 > DIRECT_BODY_LIMIT && new Blob([body]).size > DIRECT_BODY_LIMIT;
  return body instanceof Blob && body.size > DIRECT_BODY_LIMIT;
}

/** Puts a large body in the bucket. Returns what the request sends instead (the body itself when staging is off). */
export async function stageBody(body: Blob | string, signal?: AbortSignal): Promise<{ body: BodyInit | undefined; headers: Record<string, string> }> {
  const blob = typeof body === "string" ? new Blob([body]) : body;
  const answer = await fetch("/api/uploads", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ size: blob.size }),
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  const parsed = (await answer.json().catch(() => null)) as { upload?: { url: string; token: string } | null; error?: { code?: string; message?: string; hint?: string } } | null;
  if (!answer.ok || !parsed || parsed.upload === undefined) {
    throw new ApiError({ status: answer.status, code: parsed?.error?.code ?? "upload_unavailable", message: parsed?.error?.message ?? "The upload could not be started.", hint: parsed?.error?.hint ?? "Wait a moment and try again." });
  }
  if (!parsed.upload) return { body, headers: {} };
  const stored = await fetch(parsed.upload.url, { method: "PUT", body: blob, credentials: "omit", cache: "no-store", signal });
  if (!stored.ok) throw new ApiError({ status: 503, code: "upload_interrupted", message: "The file could not be uploaded.", hint: "Check your connection and try again." });
  return { body: undefined, headers: { "X-Staged-Upload": parsed.upload.token } };
}
