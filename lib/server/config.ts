/**
 * Server-side settings of the developer site, read from the environment at request time (never baked into the build),
 * so one build serves every stack. Server code only (route handlers, proxy.ts, instrumentation, server components and
 * lib/server) imports this file.
 *
 *   SILICON_…_URL, SILICON_…_BACKEND_URL  this site's address and the ones it uses (lib/endpoints.ts)
 *   ACCOUNTS_SITE_KEY         lets this site tell Silicon Accounts who the visitor is (lib/server/accounts.ts); the
 *                             same secret as on the Accounts backend, at least 32 characters
 *   INTERFACES_SITE_TOKEN     the same for Silicon Interfaces (lib/server/interfaces.ts); the same secret as on the
 *                             Interfaces backend, 32 to 512 letters, digits, _ and -
 *   DEVELOPER_SESSION_SECRET  seals the session cookies, at least 32 characters; production refuses to run without it
 *   DEVELOPER_EXTRA_ORIGINS   more origins the same-origin guard accepts (comma separated)
 *   ACCOUNTS_IRIS_BASE_URL    a loopback mock Iris is added to the CSP's img-src (local stacks), like web/proxy.ts
 */
import { developersUrl } from "@/lib/endpoints";

/** The first-party app this site signs Carbons in through (a public client: PKCE, no secret). */
export const DEVELOPER_APP_ID = "developer";

const isProduction = () => process.env.NODE_ENV === "production";

/** The origin of a URL, or null when it does not parse. */
export function originOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** The redirect URI registered for the `developer` app: exactly `{SILICON_DEVELOPERS_URL}/auth/callback`. */
export function callbackUrl(): string {
  return `${developersUrl()}/auth/callback`;
}

/** Cookies are Secure (and `__Host-` prefixed) when this site is served over https. */
export function secureCookies(): boolean {
  return developersUrl().startsWith("https://");
}

/** Origins allowed to send state-changing requests to the BFF (the same-origin guard). */
export function allowedOrigins(): Set<string> {
  const out = new Set<string>();
  const own = originOf(developersUrl());
  if (own) out.add(own);
  for (const entry of (process.env.DEVELOPER_EXTRA_ORIGINS ?? "").split(",")) {
    const origin = originOf(entry.trim());
    if (origin) out.add(origin);
  }
  if (!isProduction() && own) {
    // A local stack is opened as localhost or 127.0.0.1 interchangeably.
    const url = new URL(own);
    for (const host of ["localhost", "127.0.0.1"]) out.add(`${url.protocol}//${host}${url.port ? `:${url.port}` : ""}`);
  }
  return out;
}

/** The development secret. It is written here, so anyone can read it: production refuses it. */
export const DEV_SECRET = "silicon-accounts-developer-site-dev-only-session-secret-0001";
let warned = false;

/**
 * The secret the session cookies are sealed with. Development has a fixed, public one; production must set its own, and
 * refuses a missing one, a short one, or the public development secret (cookies sealed with it could be opened, and
 * forged, by anyone who read this file).
 */
export function sessionSecret(): string {
  const value = process.env.DEVELOPER_SESSION_SECRET?.trim();
  if (isProduction()) {
    if (!value) throw new Error("DEVELOPER_SESSION_SECRET is not set. The developer site seals its session cookies with it; set at least 32 random characters (openssl rand -base64 48).");
    if (value.length < 32) throw new Error(`DEVELOPER_SESSION_SECRET is ${value.length} characters; it must be at least 32 (generate one with: openssl rand -base64 48).`);
    if (value === DEV_SECRET) throw new Error("DEVELOPER_SESSION_SECRET is the public development secret from the developer site's source; anyone could open or forge its cookies. Generate one with: openssl rand -base64 48.");
    return value;
  }
  if (value && value.length >= 32) return value;
  if (!warned) {
    warned = true;
    console.warn("developer site: DEVELOPER_SESSION_SECRET is not set, so session cookies are sealed with the public development secret. Never run like this in production.");
  }
  return DEV_SECRET;
}

/** The private bucket large uploads pass through (lib/server/staged-uploads.ts), or null when they go through this server. */
export function uploadBucket(): { bucket: string; region: string } | null {
  const bucket = process.env.UPLOAD_BUCKET?.trim();
  const region = process.env.UPLOAD_REGION?.trim();
  if (!bucket || !region) return null;
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !/^[a-z]{2}(-[a-z]+)+-\d$/.test(region)) throw new Error("UPLOAD_BUCKET or UPLOAD_REGION is not a valid bucket name or AWS region.");
  return { bucket, region };
}

/** Where the browser sends large files, for the CSP's connect-src. */
export function stagedUploadOrigin(): string | null {
  const target = uploadBucket();
  return target ? `https://${target.bucket}.s3.${target.region}.amazonaws.com` : null;
}

/** A loopback http origin of the mock Iris, for the CSP's img-src (production's https Iris is covered by `https:`). */
export function localIrisImageSource(): string | null {
  const raw = process.env.ACCOUNTS_IRIS_BASE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]";
    return url.protocol === "http:" && loopback ? url.origin : null;
  } catch {
    return null;
  }
}
