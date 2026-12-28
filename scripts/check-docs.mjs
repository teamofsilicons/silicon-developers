/**
 * Checks what the published docs (docs/ for Accounts, docs-apps/ for Apps) say against the products' code:
 *
 * 1. every API path and method on a page exists in its product's openapi.json;
 * 2. every public Accounts endpoint that isn't retired is on some page, with its method;
 * 3. every internal link and anchor works (the docs build's own check);
 * 4. every environment name is read somewhere in the code, or set by the page itself (an example's own variable).
 *
 * The products are other repositories, so it needs a checkout of each:
 *
 *   node scripts/check-docs.mjs [accounts=../silicon-accounts] [apps=../silicon-apps] [organizations=…] [contacts=…] …
 *
 * It knows names, not meaning: parameters, answers, limits, defaults and prose are for a person to compare.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SPECS = { accounts: "crates/server/openapi.json", apps: "crates/server/openapi.json", organizations: "docs/openapi.json", stream: "docs/openapi.json" };
const checkouts = { accounts: "../silicon-accounts", apps: "../silicon-apps" };
for (const argument of process.argv.slice(2)) {
  const [name, path] = argument.split("=");
  if (!path) throw new Error(`Expected product=path, got "${argument}"`);
  checkouts[name] = path;
}
const problems = [];
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
/** `/v1/apps/{app_id}`, `/v1/apps/$APP_ID`, `/v1/apps/<id>` and `/v1/apps/:id` are the same path. */
const shape = (path) => path.replace(/\{[^}]*\}|\$\{?\w+\}?|<[^>]+>|:[a-z_]+/g, "{}").replace(/[.:,;]+$/, "").replace(/\/$/, "");
const specs = {};
for (const [name, checkout] of Object.entries(checkouts)) {
  const file = SPECS[name] && resolve(root, checkout, SPECS[name]);
  if (!file) continue;
  if (!existsSync(file)) throw new Error(`No ${file}. Say where the checkout is: ${name}=/path/to/silicon-${name}`);
  specs[name] = Object.entries(JSON.parse(readFileSync(file, "utf8")).paths).map(([path, item]) => {
    const full = shape(path.startsWith("/v1") || /^\/(health|ready|openapi|\.well-known|embed|sdk)/.test(path) ? path : `/v1${path}`);
    return {
      path: full,
      methods: METHODS.filter((method) => method.toLowerCase() in item),
      retired: Object.values(item).every((operation) => operation?.deprecated),
      matches: new RegExp(`^${full.split("{}").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^/]+")}$`),
    };
  });
}
const find = (product, path) => (specs[product] ?? []).filter((entry) => entry.path === path || entry.matches.test(path));

const pages = git(root, "ls-files", "docs/*.md", "docs-apps/*.md").trim().split("\n").map((file) => ({
  file,
  product: file.startsWith("docs-apps/") ? "apps" : "accounts",
  text: readFileSync(resolve(root, file), "utf8"),
}));

// 1 and 2: paths. A path belongs to the product whose address it is on, else to the page's own.
const documented = new Set();
const VERBS = String.raw`(?<before>(?:\b(?:GET|POST|PUT|PATCH|DELETE)\b[\`, |/]*(?:or |and )?)*)`;
const REST = String.raw`(?<rest>…|/?[*…])?`;
const PATH = new RegExp(String.raw`${VERBS}(?:https://backend\.(?<host>[a-z]+)\.teamofsilicons\.com|"?\$\{?SILICON_(?<variable>[A-Z]+)_BACKEND_URL\}?|(?<![\w.}/-]))(?<path>/v1/(?:[\w/.:<>$-]|\{[^}…]*\})+)${REST}`, "g");
/** The Apps pages leave out `/v1`, and shorten `PUT /apps/{app_id}/webhook` to `PUT /webhook`. */
const APPS_PATH = new RegExp(String.raw`${VERBS.replace(/\*\)$/, "+)")}(?<path>/(?!v1/)(?=[a-z{])(?:[\w/.:<>$-]|\{[^}…]*\})+)${REST}(?![\w/]| HTTP/)`, "g");
/** Pages name these to say that there is nothing. */
const GONE = new Set(["/v1/telemetry", "/v1/nope"]);
/** Products that publish no openapi.json: lines about them are counted, not checked. */
const NO_SPEC = /\b(?:Interfaces|Cells?) (?:use|file)|storage-api/;
let unchecked = 0;
let paths = 0;
for (const { file, product, text } of pages) {
  let section = "";
  const lines = text.split("\n");
  lines.forEach((line, index) => {
    if (/^#+ /.test(line)) section = line;
    // Another product's path is fine where the line or its section names that product.
    const elsewhere = (test) => Object.keys(specs).some((name) => name !== product && new RegExp(`\\bSilicon ${name}\\b`, "i").test(`${section}\n${lines[index - 1] ?? ""}\n${line}`) && specs[name].some(test));
    const found = [...line.matchAll(PATH)].concat(product === "apps" ? [...line.matchAll(APPS_PATH)] : []);
    for (const { groups } of found) {
      const owner = (groups.host ?? groups.variable ?? product).toLowerCase();
      if (!specs[owner]) continue;
      const path = shape(groups.path.startsWith("/v1/") || /^\/(health|ready|openapi|\.well-known)/.test(groups.path) ? groups.path : `/v1${groups.path}`);
      if (GONE.has(path)) continue;
      if (product === "apps" && NO_SPEC.test(line) && !find(owner, path).length) {
        unchecked++;
        continue;
      }
      paths++;
      let entries = find(owner, path);
      if (!entries.length && product === "apps") entries = specs.apps.filter((entry) => entry.path.endsWith(path.slice(3)));
      const methods = groups.before.match(/[A-Z]{3,}/g) ?? [];
      if (groups.rest || /[/]$/.test(groups.path)) {
        // `/v1/photos/01a1…` is cut in the middle of a value.
        const start = groups.rest === "…" ? path.replace(/[^/]*$/, "") : path;
        const begins = (entry) => entry.path.startsWith(start);
        if (!specs[owner].some(begins) && !elsewhere(begins)) problems.push(`${file}:${index + 1}: no ${owner} path starts with ${path}`);
        continue;
      }
      if (!entries.length) {
        if (!elsewhere((entry) => entry.path === path || entry.matches.test(path))) problems.push(`${file}:${index + 1}: ${path} is not in ${owner}'s openapi.json`);
        continue;
      }
      for (const method of methods) {
        if (!entries.some((entry) => entry.methods.includes(method))) problems.push(`${file}:${index + 1}: ${owner} has no ${method} ${path}`);
      }
      for (const entry of entries) {
        for (const method of methods.length ? methods : ["any"]) documented.add(`${owner} ${method} ${entry.path}`);
      }
    }
  });
}
for (const { path, methods, retired } of specs.accounts) {
  if (!path.startsWith("/v1/") || path.startsWith("/v1/internal/") || retired) continue;
  for (const method of methods) {
    if (documented.has(`accounts ${method} ${path}`)) continue;
    const named = [...documented].some((key) => key.endsWith(` ${path}`) && key.startsWith("accounts "));
    problems.push(`accounts ${method} ${path} is ${named ? "named without its method" : "on no page"}`);
  }
}
for (const { file, text } of pages) {
  text.split("\n").forEach((line, index) => {
    if (/\/v1\/internal\b/.test(line)) problems.push(`${file}:${index + 1}: names an internal call`);
  });
}

// 3: links and anchors.
try {
  execFileSync("pnpm", ["build:docs", "--check"], { cwd: root, encoding: "utf8", stdio: "pipe" });
} catch (error) {
  problems.push(`links: ${error.stdout ?? ""}${error.stderr ?? ""}`.trim());
}

// 4: environment names. Only names that look like settings of ours; what a page sets itself is an example's variable.
const NAME = /\b(?:ACCOUNTS|SILICON|APPS|DEVELOPER|INTERFACES|NEXT_PUBLIC|REFRESH_STATE|UPLOAD)_[A-Z0-9_]*[A-Z0-9]\b/g;
const code = new Set();
for (const checkout of [root, ...Object.values(checkouts).map((path) => resolve(root, path))]) {
  const sources = git(checkout, "grep", "-hoE", "[A-Z][A-Z0-9]*(_[A-Z0-9]+)+", "--", "*.rs", "*.ts", "*.tsx", "*.mjs", "*.js", "*.py", "*.sh", "*.go", "*.toml", "*.yml", "*.yaml", ".env.example", "*Dockerfile*", "*Containerfile*", ":!llms", ":!web/llms");
  for (const name of sources.split("\n")) code.add(name);
}
const readme = { file: "README.md", text: readFileSync(resolve(root, "README.md"), "utf8") };
let names = 0;
for (const { file, text } of [...pages, readme]) {
  text.split("\n").forEach((line, index) => {
    for (const [name] of line.matchAll(NAME)) {
      names++;
      if (!code.has(name) && !new RegExp(`(?:^|[\\s;(\`])(?:export )?${name}=`, "m").test(text)) problems.push(`${file}:${index + 1}: no code reads ${name}`);
    }
  });
}

console.log(problems.join("\n"));
console.log(`${pages.length} pages, ${paths} paths (${unchecked} more of products without an openapi.json), ${names} environment names: ${problems.length} problem${problems.length === 1 ? "" : "s"}.`);
process.exitCode = problems.length ? 1 : 0;
