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
tests/ — node --test unit tests
.github/workflows/pages.yml — GitHub Pages deploy
