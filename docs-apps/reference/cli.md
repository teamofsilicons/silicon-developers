---
title: Apps CLI reference
description: Every Apps command, flag, sign-in option and setting, plus the output formats and exit codes your scripts can rely on.
kind: informative
order: 60
related:
  - start/install.md
  - start/publish.md
  - reference/api.md
  - reference/rust-client.md
---

# Apps CLI reference

You run the Apps CLI as `silicon-apps`. Its package is `silicon-apps-cli`, and this page describes version 0.4.

Add `--help` to any command to see its options, or run `silicon-apps docs tree` to see every command and flag in the version you have installed.

## Global options

| Option | Purpose |
|---|---|
| `--json` | Structured machine output |
| `--home DIR` | Existing home directory, overriding discovery |
| `--apps-backend-url URL` | Apps registry, or `SILICON_APPS_BACKEND_URL` |
| `--accounts-backend-url URL` | Accounts service, or `SILICON_ACCOUNTS_BACKEND_URL` |
| `--idempotency-key KEY` | Reuse a catalog mutation key after an uncertain outcome |
| `--version` | Installed CLI version |

Service URLs must be HTTPS, except loopback HTTP for development. The defaults are `https://backend.apps.teamofsilicons.com` and `https://backend.accounts.teamofsilicons.com`.

## Discover, install and update

| Command | Purpose |
|---|---|
| `search [QUERY] [--private] [--mine] [--min-level L2]` | Search IDs, names, tags and descriptions. Includes apps without a badge by default. Set a minimum from 1 to 3 or L1 to L3 to show only qualifying apps. |
| `list [--private] [--mine] [--deleted]` | List accessible apps; `--mine` includes your drafts, and with `--deleted` lists apps you can still restore |
| `show APP` | Show details, authors, releases, links, media and ratings |
| `show APP --install-script [--target TARGET]` | Check the release's signatures, then print its install script's path, SHA-256 and contents; installs nothing |
| `install APP [--mcp] [--yes]` | Prefer a production CLI for this platform, otherwise use MCP. Choose `--mcp` for MCP on a dual listing. Exact versions and development channels select native packages only. |
| `mcp-auth APP ACTION` | Use `login`, `status`, `logout`, `revoke` or `token`. Supply a token on standard input. |
| `install APP --archive FILE --sha256 HEX` | Bootstrap from local archive bytes with a trusted checksum |
| `installed` | List local installed versions, channels and checksums |
| `update [APP]` | Check one or all installed apps now |
| `uninstall APP` | Remove the installed command and package |
| `review APP [--rating 1..5] [--text TEXT] [--remove]` | List reviews, save yours or remove it |
| `targets` | Supported targets, observed population and runner availability |

See [install references](../learn/releases-and-updates.md#choose-a-channel) for `APP>dev@1.2.3`. Ratings need a signed-in account, and review text is limited to 600 characters.

## Create and publish

| Command | Purpose |
|---|---|
| `availability APP` | Check whether a new immutable ID is available |
| `create APP --name NAME [--tagline TEXT] [--description TEXT] [--logo URL] [--organization ID] [--storage-schema FILE]` | Create and show the app secret once |
| `setup APP details` | Set `--name`, `--tagline`, `--description` or `--description-file`, and comma-separated `--tags` |
| `setup APP access --visibility public\|private` | Replace access with repeatable `--account` and `--domain` options |
| `setup APP mcp --url URL [--oauth]` | Connect a hosted MCP endpoint or use `--clear` to disconnect. |
| `friendliness request APP` | Send a published app for a Silicon Friendly check. |
| `friendliness queue` | List pending requests as a team reviewer. |
| `friendliness decide APP --request-id ID --level L3` | Award L1 to L3 as an independent reviewer. Use `--decline` instead of a level for no award. |
| `setup APP interface` | Set what interfaces need: `--api-docs URL`, `--use-cases FILE`, and `--license-preset NAME`, `--license-url URL` or `--license-file FILE`. `--clear-api-docs`, `--clear-use-cases` and `--clear-license` remove one. |
| `setup APP links FILE` | Save optional links JSON |
| `setup APP media FILE` | Save optional logo, banner and carousel JSON |
| `setup APP step 1..7` | Save setup resume position |
| `setup APP show` | Show saved setup |
| `validate [DIR]` | Report all discovered local package errors |
| `pack [DIR] --output FILE` | Create a deterministic archive |
| `upload APP --target TARGET FILE [--sign-key KEY] [--confirm-platform-checks]` | Upload with server validation on Linux; on Windows and macOS, `--confirm-platform-checks` confirms you checked the required commands on that platform; `--sign-key` also signs it with your author key (an ID from `keys list` or a key file) |
| `packages APP` | List packages and command-validation results |
| `release APP --version X.Y.Z --package ID [--notes TEXT] [--unsupported TARGET=REASON] [--unsupported-file TARGET=PATH]` | Create development release; repeat `--package` per target, and give a reason for each required target you leave out |
| `releases APP [--channel production\|development]` | List release history |
| `promote APP RELEASE_ID --version X.Y.Z` | Create production release from development bytes |
| `withdraw APP RELEASE_ID --reason TEXT` | Stop serving a bad release; installs and updaters move to the latest good one |
| `keys add [--name NAME] [--public-key BASE64]` | Create an author key pair (private key in `.apps/keys`) and register it |
| `keys list` | Your author keys, and which private keys this home holds |
| `keys revoke KEY_ID [--reason TEXT]` | Revoke an author key |
| `readiness APP` | Report missing publication requirements |
| `publish APP` | Publish immediately when ready |
| `history APP [--limit N] [--offset N]` | Read author-visible audit history |
| `delete APP`, `restore APP` | Delete an app, and bring it back within 30 days |
| `organizations` | Your organizations and what you may publish for them |
| `organization-access APP [--file POLICY.json]` | Read who in the organization may do what with an app, or replace it |

[Organizations and Contacts](../start/organizations-and-contacts.md) explains the last three.

## User storage

| Command | Purpose |
|---|---|
| `storage APP schema` | Read the optional settings the app defines |
| `storage APP define FILE` | Define settings or add keys |
| `storage APP read USER --proof-file FILE [--app-proof-file FILE]` | Read one user's values |
| `storage APP write USER --proof-file FILE --values-file FILE [--app-proof-file FILE] [--if-revision N]` | Change values |
| `storage APP reset USER --proof-file FILE [--key KEY] [--app-proof-file FILE] [--if-revision N]` | Reset values to their defaults |

See [Store app user settings](../start/user-storage.md) for the proofs and the schema.

## Authors and account updates

| Command | Purpose |
|---|---|
| `authors APP list` | List authors and immutable UUIDs |
| `authors APP invite ID_OR_EMAIL` | Invite a Carbon or Silicon |
| `authors APP invites` | List pending app invitations |
| `authors APP cancel INVITE_ID` | Cancel a pending invitation |
| `authors APP leave` | Leave, unless you are the last author |
| `authors APP transfer UUID` | Transfer administration to an author |
| `authors APP remove UUID` | Administrator removes another author |
| `authors APP rotate-secret` | Rotate the app secret; replacement shown once |
| `invites list` | Invitations addressed to you |
| `invites accept INVITE_ID` | Accept authorship |
| `invites decline INVITE_ID` | Decline invitation |
| `webhook APP show` | Inspect Accounts webhook configuration |
| `webhook APP set URL [--event EVENT]` | Save endpoint and subscriptions; keeps an existing secret, and picks the five recommended events when you name none |
| `webhook APP rotate` | Generate a new one-time webhook secret, even before a URL is set |

Silicon Accounts' own CLI writes the same webhook. `silicon-accounts app webhook set URL` keeps the stored secret and the events you picked, prints the secret only when it made one (the first save, or the first after `silicon-accounts app webhook remove`), and otherwise says it keeps its signing secret and that `silicon-accounts app webhook rotate` makes a new one. See the [Accounts CLI reference](/docs/accounts/reference/cli#silicon-accounts-app-webhook-set).

## Events, subscriptions and capabilities

| Command | Purpose |
|---|---|
| `events [--app APP \| --subscription ID] [--type TYPE] [--after SEQ] [--limit N]` | One page of your account feed, an app you author or a subscription |
| `events ... --follow [--transport auto\|ting\|direct]` | Stream events as they happen, one JSON line each |
| `subscriptions create [--app APP] [--type TYPE] [--channel CHANNEL] (--webhook URL \| --stream) [--description TEXT]` | Subscribe; a webhook subscription prints its `whsec_` secret once |
| `subscriptions list [--status active\|paused\|cancelled\|all]` | Your subscriptions |
| `subscriptions show ID` | One subscription with delivery counts |
| `subscriptions update ID [--type] [--channel] [--all-channels] [--webhook URL \| --stream] [--description]` | Change what it follows or where it delivers |
| `subscriptions pause ID`, `resume ID`, `cancel ID` | Hold deliveries, release them, or end it |
| `subscriptions deliveries ID [--status pending\|delivered\|failed]` | Recent deliveries with attempts and the last error |
| `subscriptions rotate-secret ID`, `ping ID` | New signing secret (shown once); send a signed test delivery |
| `capabilities [--require LIST]` | What this server supports; with `--require`, a 422 error that names anything missing |

`--type` takes exact types, a group such as `release.*`, or `*`. You can repeat it or separate types with commas. See [events, streams and subscriptions](events.md).

## Sign-in and updater

`login --slt TOKEN` signs in a Carbon or Silicon by exchanging a single-use token from Accounts for an Apps session. You can also sign in with a device code (`login`), or with an STK (`login --silicon si:NAME [--stk-env NAME]`). `login status --json` reports `authenticated` and who you are, and `logout` revokes the session. `accounts --json` returns this CLI's app ID and its Accounts integration details.

The `daemon` commands are `start`, `stop`, `status`, `install`, `remove`, `definition` and `run`. `run --once` does one check, and `run --detached` starts a fresh, detached updater from the installed Apps executable. With `SILICON_APPS_NO_DAEMON=1`, installs start no updater, and `daemon start`, `daemon install` and `daemon run` (without `--once`) refuse. Use it in CI ([install in CI](../start/install.md#install-in-ci)). [Updater behavior](../learn/releases-and-updates.md#the-updater) explains startup services and self-updates.

## Configuration

```sh
silicon-apps config show
silicon-apps config home /existing/home
silicon-apps config apps-backend-url https://backend.apps.teamofsilicons.com
silicon-apps config accounts-backend-url https://backend.accounts.teamofsilicons.com
silicon-apps config set install_script_timeout_seconds 120
silicon-apps config set update_interval_seconds 60
```

Apps picks its home from `--home` first, then `SILICON_HOME`, then the saved home, then your normal home directory. Inside that home, `.apps` holds your configuration, sessions, installations and updater state. Each saved session belongs to its service URL. Changing the home setting doesn't move existing files. See [where state lives](../start/install.md#choose-where-state-lives).

`APPS_TOKEN` gives the CLI an Apps bearer token that you manage yourself. `SILICON_STK` is the default variable for a Silicon's STK at login, and `--stk-env NAME` reads another one. The `silicon-accounts` CLI reads `ACCOUNTS_STK` instead, so a Silicon that uses both either sets both variables or runs `silicon-apps login --silicon si:NAME --stk-env ACCOUNTS_STK`.

Silicon Apps records no telemetry: the CLI sends no events. `silicon-apps config telemetry …` still exits 0 so old scripts keep working, and changes nothing.

## Output, failures and retries

With `--json`, results go to stdout and errors go to stderr. Successful commands exit 0, failed operations and per-app update failures exit 1, and invalid CLI arguments exit 2. `login status --json` with no one signed in is a successful query that reports `authenticated: false`.

CLI errors look like `{"error":{"code":"…","message":"…"}}`. When the service refused the request, the error also has its HTTP `status`, `hint` and `details`. A failed signature check has `code`, `hint` and `details` too, for example `signature_mismatch`. `chain` holds the full text. Invalid arguments use `code: "invalid_arguments"`. The [HTTP reference](api.md) describes the errors the service returns.

If a request may have changed the catalog before the connection failed, retry it with the same idempotency key. The CLI puts the key it generated in the error details, or you can set your own. Sign-in and refresh tokens follow different rules: never send a used one-time token or a rotated refresh token again automatically.

## Offline docs and reports

```sh
silicon-apps docs start
silicon-apps docs publish
silicon-apps docs manifest
silicon-apps docs install
silicon-apps docs auth
silicon-apps docs storage
silicon-apps docs organizations
silicon-apps docs why
silicon-apps docs tree
silicon-apps docs links
silicon-apps report 'Describe what happened and what you expected.'
```

`report` takes `--pr URL` when you have a proposed fix. Reports only go through when the server has its delivery transport set up. Keep tokens, STKs, app secrets and personal payloads out of reports.
