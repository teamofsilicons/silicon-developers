/** Route private Apps assets through the developer BFF, never through a different origin's cookie. */
export function publishingMediaUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  if (value.startsWith("/v1/apps/")) return value.replace("/v1/apps/", "/api/apps/apps/");
  try {
    const url = new URL(value);
    // Whichever address the Apps backend has, these paths are its media.
    if (/^\/v1\/apps\/[^/]+\/media\//.test(url.pathname)) return url.pathname.replace("/v1/apps/", "/api/apps/apps/") + url.search;
  } catch { /* Ordinary relative Accounts assets pass through. */ }
  return value;
}
