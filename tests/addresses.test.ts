import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { ADDRESSES, accountsBackendUrl, accountsUrlFromSettings, appsBackendUrl, contactsBackendUrl, developersUrl, interfacesBackendUrl, organizationsBackendUrl } from "../lib/endpoints";
import { accountsHeaders, accountsUrl, forgetAccountsUrl } from "../lib/server/accounts";
import { seal } from "../lib/server/seal";
import { sessionFromCookie, type StoredSession } from "../lib/server/session";
import { applyTestEnv, json, mockFetch } from "./refresh-test-env";

const SETTINGS = ["SILICON_ACCOUNTS_URL", "SILICON_ACCOUNTS_BACKEND_URL", "SILICON_APPS_BACKEND_URL", "SILICON_ORGANIZATIONS_BACKEND_URL", "SILICON_INTERFACES_BACKEND_URL", "SILICON_CONTACTS_BACKEND_URL", "SILICON_DEVELOPERS_URL", "ACCOUNTS_SITE_KEY", "INTERFACES_SITE_TOKEN"];
const nothingSet = Object.fromEntries(SETTINGS.map(name => [name, undefined]));
const OWN = "https://backend.accounts.example.com";

beforeEach(() => {
  applyTestEnv(nothingSet);
  forgetAccountsUrl();
});

test("addresses: production calls backends only, and every one can be changed", () => {
  applyTestEnv({ ...nothingSet, NODE_ENV: "production" });
  const backends = { SILICON_ACCOUNTS_BACKEND_URL: accountsBackendUrl, SILICON_APPS_BACKEND_URL: appsBackendUrl, SILICON_ORGANIZATIONS_BACKEND_URL: organizationsBackendUrl, SILICON_INTERFACES_BACKEND_URL: interfacesBackendUrl, SILICON_CONTACTS_BACKEND_URL: contactsBackendUrl };
  for (const [name, read] of Object.entries(backends)) {
    assert.match(read(), /^https:\/\/backend\.[a-z]+\.teamofsilicons\.com$/);
    process.env[name] = `${OWN}/`;
    assert.equal(read(), OWN, name);
    for (const bad of ["backend.example.com", "http://backend.example.com", "ftp://backend.example.com"]) {
      process.env[name] = bad;
      assert.throws(read, new RegExp(name), `${name}=${bad}`);
    }
  }
  assert.equal(developersUrl(), ADDRESSES.developers);
});

test("addresses: the Accounts site comes from the setting, or from the backend that was named", async () => {
  applyTestEnv({ ...nothingSet, NODE_ENV: "production" });
  assert.equal(await accountsUrl(), ADDRESSES.accounts);
  process.env.SILICON_ACCOUNTS_BACKEND_URL = OWN;
  assert.equal(accountsUrlFromSettings(), null);
  const { calls, restore } = mockFetch(() => json(200, { issuer: "https://accounts.example.com", authorization_endpoint: "https://accounts.example.com/authorize" }));
  try {
    assert.equal(await accountsUrl(), "https://accounts.example.com");
    assert.equal(await accountsUrl(), "https://accounts.example.com");
    assert.deepEqual(calls.map(call => call.url), [`${OWN}/.well-known/openid-configuration`], "asked once, then kept");
    process.env.SILICON_ACCOUNTS_URL = "https://sign-in.example.com";
    assert.equal(await accountsUrl(), "https://sign-in.example.com");
  } finally {
    restore();
  }
});

test("addresses: a sign-in waits when the backend cannot say where its pages are", async () => {
  applyTestEnv({ ...nothingSet, SILICON_ACCOUNTS_BACKEND_URL: OWN, SILICON_DEVELOPERS_URL: "https://developers.example.com" });
  const { GET } = await import("../app/auth/sign-in/route");
  const signIn = () => GET(new NextRequest("https://developers.example.com/auth/sign-in?return_to=/apps/briefcase"));
  for (const answer of [json(503, {}), json(200, { authorization_endpoint: "http://accounts.example.com/authorize" }), json(200, {})]) {
    forgetAccountsUrl();
    const { restore } = mockFetch(() => answer);
    const response = await signIn();
    restore();
    assert.equal(response.headers.get("location"), "https://developers.example.com/sign-in?error=api_unreachable");
  }
  forgetAccountsUrl();
  const { restore } = mockFetch(() => json(200, { authorization_endpoint: "https://accounts.example.com/authorize" }));
  const response = await signIn();
  restore();
  const location = new URL(response.headers.get("location")!);
  assert.equal(location.origin + location.pathname, "https://accounts.example.com/authorize");
  assert.equal(location.searchParams.get("redirect_uri"), "https://developers.example.com/auth/callback");
});

test("addresses: the visitor is named to Accounts only with the site key", () => {
  const browser = { "X-Forwarded-For": "203.0.113.9", "User-Agent": "test" };
  assert.equal(accountsHeaders(browser)["X-Accounts-Visitor-Address"], undefined);
  process.env.ACCOUNTS_SITE_KEY = "made-up-site-key-for-this-test-only-0001";
  const headers = accountsHeaders(browser);
  assert.equal(headers["X-Accounts-Visitor-Address"], "203.0.113.9");
  assert.equal(headers["X-Accounts-Site-Key"], process.env.ACCOUNTS_SITE_KEY);
  assert.equal(accountsHeaders({ "User-Agent": "test" })["X-Accounts-Site-Key"], undefined);
});

test("addresses: tokens from one Accounts are never used with another", () => {
  const session = (b?: string): string => {
    const value: StoredSession = { v: 1, at: "access", rt: "refresh", ae: Date.now() + 60_000, re: Date.now() + 600_000, sub: "ada", ...(b ? { b } : {}) };
    return seal(value, "sa_dev_session");
  };
  applyTestEnv({ ...nothingSet, NODE_ENV: "production" });
  assert.ok(sessionFromCookie(session(ADDRESSES.accountsBackend)));
  assert.ok(sessionFromCookie(session()), "a sign-in from before the backend had its own address stays");
  process.env.SILICON_ACCOUNTS_BACKEND_URL = OWN;
  assert.ok(sessionFromCookie(session(OWN)));
  assert.equal(sessionFromCookie(session(ADDRESSES.accountsBackend)), null);
  assert.equal(sessionFromCookie(session()), null);
});

test("addresses: pages may read from the Accounts site and its backend, and nothing else", async () => {
  applyTestEnv({ ...nothingSet, NODE_ENV: "production" });
  // Next answers `import "server-only"` itself; there is no such package for a plain Node test.
  // Any module without side effects stands in for it.
  registerHooks({ resolve: (name, context, next) => next(name === "server-only" ? "node:path" : name, context) });
  const { proxy } = await import("../proxy");
  const response = await proxy(new NextRequest("https://developers.teamofsilicons.com/docs"));
  const connect = response.headers.get("content-security-policy")!.split("; ").find(rule => rule.startsWith("connect-src"));
  assert.equal(connect, `connect-src 'self' ${ADDRESSES.accounts} ${ADDRESSES.accountsBackend}`);
});
