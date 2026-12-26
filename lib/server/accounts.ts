/**
 * Silicon Accounts as this site's server uses it: where its pages are, and the headers every call to its backend
 * carries. Server code only.
 */
import { accountsBackendUrl, accountsUrlFromSettings } from "@/lib/endpoints";

const FOUND_FOR_MS = 60 * 60_000;
const FAILED_FOR_MS = 5_000;
let known: { backend: string; until: number; pages: Promise<string | null> } | null = null;

/** The address of the pages the backend's own OpenID configuration names, or null when it gives none. */
async function pagesFromBackend(backend: string): Promise<string | null> {
  try {
    const response = await fetch(`${backend}/.well-known/openid-configuration`, { headers: { Accept: "application/json" }, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return null;
    const { authorization_endpoint: page } = (await response.json()) as { authorization_endpoint?: unknown };
    if (typeof page !== "string") return null;
    const url = new URL(page);
    if (!url.pathname.endsWith("/authorize") || (url.protocol !== "https:" && new URL(backend).protocol === "https:")) return null;
    return url.href.slice(0, url.href.indexOf("/authorize"));
  } catch {
    return null;
  }
}

/**
 * The Accounts site, where Carbons sign in (without a trailing slash), or null when the backend cannot say right now.
 * Somebody who runs their own Accounts sets only SILICON_ACCOUNTS_BACKEND_URL; the answer is kept for an hour.
 */
export async function accountsUrl(): Promise<string | null> {
  const named = accountsUrlFromSettings();
  if (named) return named;
  const backend = accountsBackendUrl();
  if (!known || known.backend !== backend || known.until <= Date.now()) {
    const entry = { backend, until: Date.now() + FOUND_FOR_MS, pages: pagesFromBackend(backend) };
    known = entry;
    void entry.pages.then(pages => {
      if (!pages) entry.until = Date.now() + FAILED_FOR_MS;
    });
  }
  return known.pages;
}

/** Tests only: forget what the backend said. */
export function forgetAccountsUrl(): void {
  known = null;
}

/**
 * The headers of a call to the Accounts backend: the ones that describe the browser (`clientHeaders`), and no
 * telemetry. The backend sees this server's address, so the site names the visitor in X-Accounts-Visitor-Address and
 * proves it may with X-Accounts-Site-Key (ACCOUNTS_SITE_KEY, the same secret as on the backend). The key goes to
 * Accounts only, never to another backend or a browser.
 */
export function accountsHeaders(browser: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...browser, "X-Accounts-Telemetry": "off" };
  const key = process.env.ACCOUNTS_SITE_KEY?.trim();
  const visitor = browser["X-Forwarded-For"];
  if (key && visitor) {
    headers["X-Accounts-Visitor-Address"] = visitor;
    headers["X-Accounts-Site-Key"] = key;
  }
  return headers;
}
