/**
 * Every teamofsilicons.com address this site calls or links to. Nothing else in the site spells one out (sample data,
 * tests and written docs aside).
 *
 * Every Silicon app has a page address and a backend address:
 *
 *   pages      https://accounts.teamofsilicons.com           a site, for people
 *   backend    https://backend.accounts.teamofsilicons.com   an API, for software
 *
 * This site's server calls backends only, never another site; it links people to pages. ADDRESSES are production's.
 * The functions give the ones this running site uses: a setting when there is one, read when a request comes in (never
 * while building), else production's (or, under `next dev`, the local stack's). Settings exist only on the server, so
 * call the functions there; client code gets the other sites' addresses from GET /v1/meta and falls back to ADDRESSES.
 */
export const ADDRESSES = {
  /** This site: canonical links, Open Graph, the agent files. */
  developers: "https://developers.teamofsilicons.com",
  accounts: "https://accounts.teamofsilicons.com",
  accountsBackend: "https://backend.accounts.teamofsilicons.com",
  apps: "https://apps.teamofsilicons.com",
  appsBackend: "https://backend.apps.teamofsilicons.com",
  organizationsBackend: "https://backend.organizations.teamofsilicons.com",
  interfacesBackend: "https://backend.interfaces.teamofsilicons.com",
  contactsBackend: "https://backend.contacts.teamofsilicons.com",
  teamOfSilicons: "https://teamofsilicons.com",
} as const;

/** An address without its scheme, for showing: accounts.teamofsilicons.com. */
export const hostOf = (address: string): string => new URL(address).host;

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\]|[a-z0-9-]+\.localhost)$/;
const isProduction = () => process.env.NODE_ENV === "production";

/**
 * A setting that names an address, without its trailing slash, or null when it is not set. One that is not an address,
 * or that would send sign-in tokens unencrypted to another computer, stops the request instead of quietly using
 * production's.
 */
function setting(name: string): string | null {
  const value = process.env[name]?.trim();
  if (!value) return null;
  let url: URL | null = null;
  try {
    url = new URL(value);
  } catch {
    // Reported below.
  }
  if (!url || !(url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.test(url.hostname)))) {
    throw new Error(`${name} must be a full https address, such as ${ADDRESSES.accountsBackend} (http only for this computer).`);
  }
  return url.href.replace(/\/+$/, "");
}

const address = (name: string, official: string, local: string = official) => setting(name) ?? (isProduction() ? official : local);

/** This site's own address. */
export const developersUrl = () => address("SILICON_DEVELOPERS_URL", ADDRESSES.developers, `http://localhost:${process.env.PORT || "8600"}`);

export const accountsBackendUrl = () => address("SILICON_ACCOUNTS_BACKEND_URL", ADDRESSES.accountsBackend, "http://127.0.0.1:8589");
export const appsBackendUrl = () => address("SILICON_APPS_BACKEND_URL", ADDRESSES.appsBackend, "http://127.0.0.1:4310");
export const organizationsBackendUrl = () => address("SILICON_ORGANIZATIONS_BACKEND_URL", ADDRESSES.organizationsBackend);
export const interfacesBackendUrl = () => address("SILICON_INTERFACES_BACKEND_URL", ADDRESSES.interfacesBackend, "http://127.0.0.1:8670");
export const contactsBackendUrl = () => address("SILICON_CONTACTS_BACKEND_URL", ADDRESSES.contactsBackend);

/**
 * The Accounts site as far as the settings say: SILICON_ACCOUNTS_URL, or the one that belongs to the default backend.
 * Null when only SILICON_ACCOUNTS_BACKEND_URL is set: that backend then says where its pages are
 * (lib/server/accounts.ts).
 */
export function accountsUrlFromSettings(): string | null {
  const named = setting("SILICON_ACCOUNTS_URL");
  if (named) return named;
  const backend = setting("SILICON_ACCOUNTS_BACKEND_URL");
  if (backend && backend !== ADDRESSES.accountsBackend) return null;
  return backend || isProduction() ? ADDRESSES.accounts : "http://localhost:8590";
}
