/** Reads a proxied request's whole body, sent directly or staged in the upload bucket, up to the route's limit. */
import type { NextRequest } from "next/server";
import { STAGED_UPLOAD_HEADER, openStagedUpload } from "./staged-uploads";

export type RequestBody = { ok: true; body: ArrayBuffer } | { ok: false; reason: "invalid" | "too_large" | "unavailable" };

async function collect(stream: ReadableStream<Uint8Array> | null, maximum: number): Promise<RequestBody> {
  const reader = stream?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) for (;;) {
    const next = await reader.read();
    if (next.done) break;
    size += next.value.byteLength;
    if (size > maximum) { await reader.cancel(); return { ok: false, reason: "too_large" }; }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { ok: true, body: bytes.buffer };
}

export async function readRequestBody(request: NextRequest, account: string, maximum: number): Promise<RequestBody> {
  const token = request.headers.get(STAGED_UPLOAD_HEADER);
  if (!token) {
    if (Number(request.headers.get("content-length") || 0) > maximum) return { ok: false, reason: "too_large" };
    return collect(request.body, maximum);
  }
  const staged = await openStagedUpload(token, account, maximum);
  if (!staged.ok) return staged;
  try {
    return await collect(staged.body, maximum);
  } catch {
    return { ok: false, reason: "unavailable" };
  } finally {
    await staged.remove();
  }
}
