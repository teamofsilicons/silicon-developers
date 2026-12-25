/**
 * Large uploads where the host limits request bodies (Vercel Functions take 4.5 MB). The browser asks this server for a
 * place to put one file (POST /api/uploads), sends the file straight to a private bucket with a short-lived signed URL,
 * then makes its usual request with `X-Staged-Upload: <sealed token>` instead of a body. The proxy reads the file from
 * the bucket, sends it to the API as if the browser had, and deletes it.
 *
 * The browser still never holds an API token: the signed URL only allows one PUT, to one key, of exactly the announced
 * size. The token is sealed with the session secret and names the account, so no other account can use the file.
 * The bucket deletes anything left behind (deploy notes in README.md, "Large uploads").
 *
 * Off unless UPLOAD_BUCKET and UPLOAD_REGION are set: then every body goes through this server, as on a single host.
 */
import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";
import { uploadBucket } from "./config";
import { seal, unseal } from "./seal";

/** The largest file any proxied route takes (an interface release). Each route applies its own limit again. */
export const STAGED_UPLOAD_MAXIMUM = 512 * 1024 ** 2;
export const STAGED_UPLOAD_HEADER = "x-staged-upload";
const PURPOSE = "staged-upload";
/** The browser must start sending within this time; a transfer already running may finish later. */
const START_WITHIN_SECONDS = 15 * 60;
/** A slow connection may need a while for a large file. The bucket's own expiry is the backstop. */
const USE_WITHIN_MS = 6 * 60 * 60_000;

interface Staged { k: string; s: string; n: number; e: number }
type Bytes = Uint8Array<ArrayBuffer>;
export interface OpenedUpload { size: number; body: ReadableStream<Bytes> }
export interface UploadStorage {
  sign(key: string, size: number): Promise<string>;
  open(key: string): Promise<OpenedUpload>;
  remove(key: string): Promise<void>;
}

function s3Storage(bucket: string, region: string): UploadStorage {
  const roleArn = process.env.UPLOAD_ROLE_ARN;
  const client = new S3Client({
    region,
    maxAttempts: 3,
    // The browser cannot add the SDK's default checksum headers to a signed URL.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    ...(roleArn ? { credentials: awsCredentialsProvider({ roleArn }) } : {}),
  });
  return {
    sign: (key, size) => getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentLength: size }), {
      expiresIn: START_WITHIN_SECONDS,
      signableHeaders: new Set(["content-length", "host"]),
    }),
    async open(key) {
      const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (!object.Body || object.ContentLength === undefined) throw new Error("The stored upload is empty.");
      return { size: object.ContentLength, body: object.Body.transformToWebStream() as ReadableStream<Bytes> };
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

let cached: { config: string; storage: UploadStorage } | undefined;
let testStorage: UploadStorage | undefined;
/** Unit-test injection only. */
export function setUploadStorageForTests(storage?: UploadStorage): void {
  if (process.env.NODE_ENV === "production") throw new Error("Test storage is disabled in production.");
  testStorage = storage;
}
function storage(): UploadStorage | null {
  if (testStorage) return testStorage;
  const target = uploadBucket();
  if (!target) return null;
  const config = JSON.stringify([target, process.env.UPLOAD_ROLE_ARN]);
  if (cached?.config !== config) cached = { config, storage: s3Storage(target.bucket, target.region) };
  return cached.storage;
}

/** A place for one file of `size` bytes, or null when uploads go through this server. */
export async function createStagedUpload(account: string, size: number): Promise<{ url: string; token: string } | null> {
  const store = storage();
  if (!store) return null;
  const key = `incoming/${randomUUID()}`;
  const url = await store.sign(key, size);
  return { url, token: seal({ k: key, s: account, n: size, e: Date.now() + USE_WITHIN_MS } satisfies Staged, PURPOSE) };
}

export type StagedBody =
  | { ok: true; size: number; body: ReadableStream<Bytes>; remove: () => Promise<void> }
  | { ok: false; reason: "invalid" | "too_large" | "unavailable" };

/** Opens the file a request names. The account, the announced size and the route's own limit must all match. */
export async function openStagedUpload(token: string, account: string, maximum: number): Promise<StagedBody> {
  const store = storage();
  const staged = store ? unseal<Staged>(token, PURPOSE) : null;
  if (!store || !staged || staged.s !== account || staged.e <= Date.now()) return { ok: false, reason: "invalid" };
  const remove = async () => {
    try { await store.remove(staged.k); } catch { /* The bucket's own expiry removes it. */ }
  };
  if (staged.n > maximum) { await remove(); return { ok: false, reason: "too_large" }; }
  try {
    const opened = await store.open(staged.k);
    if (opened.size !== staged.n) { await opened.body.cancel(); await remove(); return { ok: false, reason: "invalid" }; }
    return { ok: true, size: opened.size, body: opened.body, remove };
  } catch (error) {
    console.error("Staged upload could not be read", error instanceof Error ? error.name : "UnknownError");
    return { ok: false, reason: "unavailable" };
  }
}

/** Stores, reads and deletes one small file, as an upload does. "off" when files go through this server. */
export async function checkUploadStorage(): Promise<"ok" | "off"> {
  const store = storage();
  if (!store) return "off";
  const key = `incoming/check-${randomUUID()}`;
  const file = new TextEncoder().encode("check");
  const stored = await fetch(await store.sign(key, file.byteLength), { method: "PUT", body: file, signal: AbortSignal.timeout(5_000) });
  if (!stored.ok) throw new Error(`The bucket answered HTTP ${stored.status}.`);
  try {
    const opened = await store.open(key);
    if ((await new Response(opened.body).text()) !== "check") throw new Error("The stored file differs.");
  } finally {
    await store.remove(key);
  }
  return "ok";
}
