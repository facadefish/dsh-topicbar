# Contributing to TopicBar

Thanks for helping. TopicBar is a local, read-only DSH plugin.

## Before you start

1. Use Node.js `^24.22.3` or `>=26.13.1` and install DSH `0.3.0-rc.5` to `<0.5.0-0` (0.4.0-rc.2 is audited).
2. From a checkout, run `node scripts/check.mjs`. It runs the module and test checks plus the client build check. All 358 tests should pass with exit code 0.
3. If you change `client/`, run `node scripts/build-client.mjs` and commit the generated `client/dist/client.js`.

## Where to change what

| You want to change | Go to |
| --- | --- |
| A hot-list source | `lib/adapters/sources/<platform>/` — registered by `lib/adapters/sources/index.js` |
| Public search | `lib/adapters/sources/search/index.js` — an object per platform |
| Public reading | `lib/adapters/sources/read/index.js` — an object per platform |
| A logged-in account platform | `lib/accounts/<platform>.js` plus its registration in `lib/accounts/index.js` |
| Data model or migrations | `lib/infra/sqlite/migrations/` — append only, never edit a shipped migration |
| HTTP/API | `lib/api/` |
| Agent tools | `lib/tools/` |
| UI | `client/` then rebuild |

## A good pull request

- States what changes for the reader, not just what code moved.
- Includes a test for a bug fix or a new adapter.
- Keeps the [read-only boundary](SECURITY.md): no posting, liking, commenting or messaging.
- Does not hard-code personal paths, cookies, tokens or accounts.
- Runs `node scripts/check.mjs` and `git diff --check` before you open it.

For security reports, do not open a public issue; follow [SECURITY.md](SECURITY.md).
