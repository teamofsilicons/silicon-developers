/**
 * Runs once when the Next server starts. A production server refuses to start without a real session secret (the
 * cookies holding Carbons' tokens are sealed with it; the development secret in the source is not one), and says where
 * it sends people to sign in.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { accountsUrlFromSettings, accountsBackendUrl, appsBackendUrl, contactsBackendUrl, developersUrl, interfacesBackendUrl, organizationsBackendUrl } = await import("./lib/endpoints");
  const { sessionSecret } = await import("./lib/server/config");
  const { interfacesSiteToken } = await import("./lib/server/interfaces");
  // Throws with the exact problem (missing, shorter than 32 characters, or the public development secret).
  sessionSecret();
  // Each throws when its setting is not a usable address, so a wrong one stops the start and not a visitor.
  const backends = [accountsBackendUrl(), appsBackendUrl(), organizationsBackendUrl(), interfacesBackendUrl(), contactsBackendUrl()];
  console.log(`developer site: ${developersUrl()} signs Carbons in on ${accountsUrlFromSettings() ?? "the pages its Accounts backend names"} and calls ${backends.join(", ")}`);
  if (!process.env.ACCOUNTS_SITE_KEY?.trim()) console.warn("developer site: ACCOUNTS_SITE_KEY is not set, so Silicon Accounts sees every visitor as this server.");
  if (!interfacesSiteToken()) console.warn("developer site: INTERFACES_SITE_TOKEN is not set (32 to 512 letters, digits, _ and -), so Silicon Interfaces sees every visitor as this server and all of them share one request limit.");
}
