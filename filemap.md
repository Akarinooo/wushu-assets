CLAUDE.md — agent rules and commands
filemap.md — this index
docs/SPEC.md — what the app does, rules, data model, flows
docs/PLAN.md — task list and status
app/ — the phone web app (GitHub Pages serves this)
app/index.html — app shell
app/css/app.css — design tokens and all styles
app/js/main.js — boot, routing
app/js/store.js — IndexedDB tables, outbox, photos
app/js/sync.js — outbox push and snapshot apply
app/js/backend-demo.js — in-browser fake server for demo mode
app/js/ui/ — one file per screen
app/sw.js — offline cache
shared/domain.js — pure rules and queries (browser, Apps Script, Node)
gas/ — Apps Script server files (paste via gas-dist/)
tools/build-gas.mjs — copies gas + domain into gas-dist/
tools/make_tagging_sheet.py — 1 Dec printable sheet + seed CSV
tools/known_state.json — pending disposals, reserved tags, checks (tags and types only)
tools/README.md — how to run the tools; out/ is never committed
tests/ — node --test unit tests
.github/workflows/pages.yml — GitHub Pages deploy
tests/helpers.js — loadDomain(): runs shared/domain.js in a Node vm context
tests/smoke.test.js — smoke test that Domain loads
tests/fixtures.js — test fixture builders (types, items, loans, ...), plain() and deepFreeze()
tests/domain.tags.test.js — tag parsing, next free number, SSU tagging rule (R3)
tests/domain.status.test.js — item status, summary, lists, search, stock check, disposal readiness
tests/domain.ops.test.js — validateOp/applyOp for every op, valid and invalid paths
tests/domain.export.test.js — Assets/Disposal layouts, export records diff, daily digest
tests/domain.source.test.js — checks domain.js has no syntax Apps Script cannot run
gas/appsscript.json — Apps Script manifest (time zone, web app settings)
app/manifest.webmanifest — PWA manifest
app/icons/icon.svg — app icon
package.json — npm scripts only, no dependencies
docs/DOMAIN_API.md — Domain function signatures and op rules (contract for app, server, tests)
docs/SYNC_API.md — phone ↔ Apps Script request/response contract
