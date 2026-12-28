import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { applyTestEnv, json } from "./refresh-test-env";
import { seal } from "../lib/server/seal";
import type { StoredSession } from "../lib/server/session";
import { setUploadStorageForTests, type UploadStorage } from "../lib/server/staged-uploads";
import { DIRECT_BODY_LIMIT, needsStaging, stageBody } from "../lib/api/staged-upload";

const ORIGIN = "https://developers.example";
const realFetch = globalThis.fetch;
const files = new Map<string, Uint8Array<ArrayBuffer>>();
let signed: Array<{ key: string; size: number }> = [];
const memory: UploadStorage = {
  async sign(key, size) { signed.push({ key, size }); return `https://bucket.example/${key}`; },
  async open(key) {
    const file = files.get(key);
    if (!file) throw new Error("missing");
    return { size: file.byteLength, body: new Blob([file]).stream() };
  },
  async remove(key) { files.delete(key); },
};

beforeEach(() => {
  applyTestEnv({ SILICON_DEVELOPERS_URL: ORIGIN, SILICON_INTERFACES_BACKEND_URL: "https://interfaces.test", SILICON_APPS_BACKEND_URL: "https://apps.test", SILICON_ACCOUNTS_BACKEND_URL: "https://accounts.test" });
  setUploadStorageForTests(memory);
  files.clear();
  signed = [];
});
afterEach(() => { globalThis.fetch = realFetch; setUploadStorageForTests(); });

function request(path: string, sub: string, body?: BodyInit, extra: Record<string, string> = {}) {
  const session: StoredSession = { v: 1, at: `access-${sub}`, rt: crypto.randomUUID(), ae: Date.now() + 120_000, re: Date.now() + 86_400_000, sub };
  return new NextRequest(`${ORIGIN}${path}`, { method: "POST", body, headers: { cookie: `__Host-sa_dev_session=${seal(session, "sa_dev_session")}`, origin: ORIGIN, "content-type": "application/octet-stream", ...extra } });
}
async function stage(sub: string, file: Uint8Array<ArrayBuffer>, size = file.byteLength): Promise<string> {
  const { POST } = await import("../app/api/uploads/route");
  const response = await POST(request("/api/uploads", sub, JSON.stringify({ size })));
  assert.equal(response.status, 200);
  const { upload } = (await response.json()) as { upload: { url: string; token: string } };
  files.set(new URL(upload.url).pathname.slice(1), file);
  return upload.token;
}

test("an app package staged in the bucket reaches Silicon Apps whole, then the file is deleted", async () => {
  const file = new Uint8Array(6 * 1024 * 1024).fill(7);
  const token = await stage("ada", file);
  let received: Uint8Array | undefined;
  globalThis.fetch = (async (input, init) => {
    assert.equal(String(input), "https://apps.test/v1/apps/potato/packages/linux-x64");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer access-ada");
    assert.equal(new Headers(init?.headers).get("x-staged-upload"), null);
    received = new Uint8Array(init?.body as ArrayBuffer);
    return json(200, { ok: true });
  }) as typeof fetch;
  const { POST } = await import("../app/api/apps/[...path]/route");
  const response = await POST(request("/api/apps/apps/potato/packages/linux-x64", "ada", undefined, { "x-staged-upload": token }));
  assert.equal(response.status, 200);
  assert.deepEqual(received, file);
  assert.equal(files.size, 0);
});

test("an interface release staged in the bucket streams to Interfaces, then the file is deleted", async () => {
  const file = new Uint8Array(5 * 1024 * 1024).fill(9);
  const token = await stage("ada", file);
  let received = 0;
  globalThis.fetch = (async (_input, init) => {
    received = (await new Response(init?.body as ReadableStream).arrayBuffer()).byteLength;
    return json(200, { upload: {} });
  }) as typeof fetch;
  const { POST } = await import("../app/api/interfaces/[...path]/route");
  const response = await POST(request("/api/interfaces/interfaces/potato/uploads?category=release", "ada", undefined, { "x-staged-upload": token, "x-filename": "a.zip" }));
  assert.equal(response.status, 200);
  assert.equal(received, file.byteLength);
  assert.equal(files.size, 0);
});

test("a staged file is refused for another account, a wrong size, a forged token and a route's own limit", async () => {
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return json(200, {}); }) as typeof fetch;
  const { POST } = await import("../app/api/apps/[...path]/route");
  const interfaces = await import("../app/api/interfaces/[...path]/route");
  const send = (sub: string, token: string) => POST(request("/api/apps/apps/potato/media", sub, undefined, { "x-staged-upload": token }));
  const token = await stage("ada", new Uint8Array(100));
  assert.equal((await send("eve", token)).status, 400);
  assert.equal((await send("ada", `${token.slice(0, -4)}AAAA`)).status, 400);
  assert.equal((await send("ada", await stage("ada", new Uint8Array(100), 50))).status, 400);
  const large = await stage("ada", new Uint8Array(1), 10 * 1024 ** 2 + 1);
  assert.equal((await interfaces.POST(request("/api/interfaces/interfaces/potato/uploads?category=image", "ada", undefined, { "x-staged-upload": large }))).status, 413);
  assert.equal(calls, 0);
});

test("asking for a place needs this site's page, a sign-in and a sensible size", async () => {
  const { POST } = await import("../app/api/uploads/route");
  assert.equal((await POST(request("/api/uploads", "ada", JSON.stringify({ size: 10 }), { origin: "https://elsewhere.example" }))).status, 403);
  assert.equal((await POST(new NextRequest(`${ORIGIN}/api/uploads`, { method: "POST", body: "{}", headers: { origin: ORIGIN } }))).status, 401);
  for (const size of [0, -1, 1.5, "10", null]) assert.equal((await POST(request("/api/uploads", "ada", JSON.stringify({ size })))).status, 400);
  assert.equal((await POST(request("/api/uploads", "ada", JSON.stringify({ size: 512 * 1024 ** 2 + 1 })))).status, 413);
  assert.equal(signed.length, 0);
});

test("without a bucket the page sends the file through this server, as before", async () => {
  setUploadStorageForTests();
  const { POST } = await import("../app/api/uploads/route");
  assert.deepEqual(await (await POST(request("/api/uploads", "ada", JSON.stringify({ size: 10 })))).json(), { upload: null });
});

test("the browser sends small bodies directly and stages large ones", async () => {
  const seen: string[] = [];
  globalThis.fetch = (async (input, init) => {
    seen.push(`${init?.method} ${String(input)}`);
    return String(input) === "/api/uploads" ? json(200, { upload: { url: "https://bucket.example/one", token: "sealed" } }) : new Response(null, { status: 200 });
  }) as typeof fetch;
  assert.equal(needsStaging(new Blob([new Uint8Array(DIRECT_BODY_LIMIT)])), false);
  assert.equal(needsStaging("a".repeat(DIRECT_BODY_LIMIT)), false);
  assert.equal(needsStaging(undefined), false);
  const large = "é".repeat(DIRECT_BODY_LIMIT / 2 + 1);
  assert.ok(needsStaging(large));
  const staged = await stageBody(large);
  assert.equal(staged.body, undefined);
  assert.deepEqual(staged.headers, { "X-Staged-Upload": "sealed" });
  assert.deepEqual(seen, ["POST /api/uploads", "PUT https://bucket.example/one"]);
});

test("readiness stores and reads a session record and a file, and names a store that fails", async () => {
  const { checkUploadStorage } = await import("../lib/server/staged-uploads");
  globalThis.fetch = (async (input, init) => {
    files.set(new URL(String(input)).pathname.slice(1), new Uint8Array(await new Response(init?.body).arrayBuffer()));
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  assert.equal(await checkUploadStorage(), "ok");
  assert.equal(files.size, 0);
  globalThis.fetch = (async () => new Response(null, { status: 403 })) as typeof fetch;
  const { GET } = await import("../app/api/ready/route");
  const response = await GET();
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ready: false, sessions: "ok", uploads: "failed" });
});
