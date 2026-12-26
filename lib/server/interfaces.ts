/** Silicon Interfaces as this site's server uses it: the headers that name the visitor. Server code only. */
import { isIP } from "node:net";

/** The shared secret as the Interfaces backend accepts it, or null when INTERFACES_SITE_TOKEN is unset or malformed. */
export function interfacesSiteToken(): string | null {
  const token = process.env.INTERFACES_SITE_TOKEN?.trim() ?? "";
  return /^[A-Za-z0-9_-]{32,512}$/.test(token) ? token : null;
}

/**
 * The two headers that let the Interfaces backend count a request against the visitor and not against this server,
 * whose address all visitors share: the visitor's address, and the secret that proves this site sent it. `browser` is
 * `clientHeaders(request)`. Both or neither, because the backend ignores one without the other. Send them to the
 * Interfaces backend only, and never follow a redirect with them.
 */
export function interfacesHeaders(browser: Record<string, string>): Record<string, string> {
  const token = interfacesSiteToken();
  const visitor = browser["X-Forwarded-For"];
  if (!token || !visitor || !isIP(visitor)) return {};
  return { "x-interfaces-visitor": visitor, "x-interfaces-site-token": token };
}
