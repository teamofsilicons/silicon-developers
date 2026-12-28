/**
 * The Accounts addresses in everything people and agents copy from: the docs, the llms files and the portal's own hints
 * and code samples. Software calls https://backend.accounts.teamofsilicons.com/v1/…; the pages address has no API, and
 * Google and Apple send a browser back to /oauth/callback/{provider} there, without /v1.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ADDRESSES } from "../lib/endpoints";

const PAGES = ADDRESSES.accounts;
const BACKEND = ADDRESSES.accountsBackend;

const files = (path: string): string[] => readdirSync(path, { withFileTypes: true }).flatMap(entry => {
  const child = join(path, entry.name);
  if (entry.isDirectory()) return child === join("lib", "docs", "generated") ? [] : files(child);
  return /\.(md|tsx?)$/.test(entry.name) ? [child] : [];
});

/** `text` with the ways a sample names one of the two addresses (a variable, a template, URL encoding) spelled out. */
function spelledOut(text: string): string {
  const names = new Map([["SILICON_ACCOUNTS_URL", PAGES], ["SILICON_ACCOUNTS_BACKEND_URL", BACKEND], ["ctx.publicUrl", PAGES], ["ctx.backendUrl", BACKEND]]);
  for (const [, name, value] of text.matchAll(/\bconst (\w+) = ([^\n]+)/g)) {
    if (/\bSILICON_ACCOUNTS_BACKEND_URL\b|^ctx\.backendUrl;/.test(value!)) names.set(name!, BACKEND);
    else if (/\bSILICON_ACCOUNTS_URL\b|^ctx\.publicUrl;/.test(value!)) names.set(name!, PAGES);
  }
  return text
    .replace(/%3A/gi, ":").replace(/%2F/gi, "/")
    .replace(/new URL\(\s*["'`](\/[^"'`]*)["'`],\s*([\w.]+)\s*\)/g, (all, path: string, name: string) => names.has(name) ? names.get(name)! + path : all)
    .replace(/\$\{([\w.]+)\}|\$(\w+)/g, (all, braced?: string, bare?: string) => names.get(braced ?? bare!) ?? all)
    .replace(/(teamofsilicons\.com)["'](?=\/)/g, "$1");
}

const RULES: [string, RegExp][] = [
  ["an API path on the pages address; the API is at the backend address", /(?<!backend\.)\baccounts\.teamofsilicons\.com\/(?:v1\b|api\/|openapi\.json|oauth\/(?!callback\/))/g],
  ["a provider callback with /v1; register the pages address without it", /(?<!backend\.accounts\.teamofsilicons\.com)\/v1\/oauth\/callback\/(?:google|apple)\b/g],
  ["an API path without /v1 on the backend address", /(?<!\/backends\/)\bbackend\.accounts\.teamofsilicons\.com\/(?!v1\b|\.well-known\/|openapi\.json|healthz\b|readyz\b|health\b)[\w{$]/g],
];

function problems(name: string, source: string): string[] {
  const text = spelledOut(source);
  return RULES.flatMap(([what, pattern]) => [...text.matchAll(pattern)].map(match => {
    const line = text.slice(text.lastIndexOf("\n", match.index) + 1).split("\n", 1)[0]!.trim();
    return `${name}: ${what}: ${line.slice(0, 200)}`;
  }));
}

test("published docs, llms files and portal samples use the right Accounts address", () => {
  const published = ["docs", "docs-apps", "llms", "app", "components", "lib"].flatMap(files);
  for (const expected of ["docs/start/hosted-pages.md", "docs/reference/api/sign-in.md", "llms/llms-full.md", "components/developer/tabs/sign-in.tsx", "components/developer/tabs/embed.tsx"]) assert.ok(published.includes(expected), expected);
  assert.deepEqual(published.flatMap(path => problems(path, readFileSync(path, "utf8"))), []);
});

test("both provider callbacks are published where people copy them", () => {
  for (const path of ["docs/start/hosted-pages.md", "llms/llms-full.md"]) {
    const text = readFileSync(path, "utf8");
    for (const provider of ["google", "apple"]) assert.ok(text.includes(`${PAGES}/oauth/callback/${provider}`), `${path}: ${provider}`);
  }
  assert.ok(spelledOut(readFileSync("components/developer/tabs/sign-in.tsx", "utf8")).includes(`\`${PAGES}/oauth/callback/\${provider}\``));
});

test("the address check finds every form a wrong address was published in, and passes the right ones", () => {
  for (const wrong of [
    `curl ${PAGES}/v1/userinfo`,
    `fetch("${PAGES}/api/v1/me")`,
    `curl ${PAGES}/oauth/token`,
    `redirect_uri=${encodeURIComponent(`${PAGES}/v1/oauth/callback/google`)}`,
    "our callback (`/v1/oauth/callback/google` or `/apple`)",
    'curl "$SILICON_ACCOUNTS_URL/v1/meta"',
    'curl "$SILICON_ACCOUNTS_URL"/v1/meta',
    'const HOST = process.env.SILICON_ACCOUNTS_URL ?? "x";\nfetch(new URL("/v1/oauth/token", HOST))',
    "const base = ctx.publicUrl;\n`curl ${base}/v1/oauth/token`",
    "`${ctx.publicUrl}/v1/oauth/callback/${provider}`",
    `curl ${BACKEND}/oauth/token`,
    "curl $SILICON_ACCOUNTS_BACKEND_URL/me",
    "`${ctx.backendUrl}/proofs/verify`",
  ]) assert.notDeepEqual(problems("sample", wrong), [], wrong);
  for (const right of [
    `${BACKEND}/v1/oauth/token ${BACKEND}/openapi.json ${BACKEND}/.well-known/jwks.json ${BACKEND}/healthz ${BACKEND}.`,
    `${PAGES}/authorize ${PAGES}/device ${PAGES}/embed/v1/buttons ${PAGES}/sdk/v1.js ${PAGES}/.well-known/openid-configuration`,
    `${PAGES}/oauth/callback/google, then ${BACKEND}/v1/oauth/callback/google`,
    "`GET`, `POST /v1/oauth/callback/{provider}`",
    "{home}/.accounts/backends/backend.accounts.teamofsilicons.com/session.json", // the CLI's file for that address
  ]) assert.deepEqual(problems("sample", right), [], right);
});
