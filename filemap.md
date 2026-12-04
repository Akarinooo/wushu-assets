CLAUDE.md — agent rules and commands
README.md — what this is, links to the guides, how to run tests
docs/SETUP.md — non-developer setup guide (Sheet, Apps Script, GitHub Pages, phones)
docs/USER_GUIDE.md — what the app does, how it works, each task
docs/HANDOVER.md — checklist for the next Operations Director
filemap.md — this index
docs/SPEC.md — what the app does, rules, data model, flows
docs/PLAN.md — task list and status
app/ — the phone web app (GitHub Pages serves this)
app/index.html — app shell
app/css/app.css — design tokens and all styles
app/js/main.js — boot, hash routes, top bar (back, title, sync pill), bottom tabs (Home, Stock check, Find, More), re-render on data change
app/js/state.js — app-facing store: getState/subscribe/dispatch, outbox sync, retry, photos
app/js/state-core.js — pure helpers: deriveLocal, planBatches, nextRetryDelay, processResults
app/js/db.js — IndexedDB wrapper (meta, outbox, photos, problems, demo stores)
app/js/settings.js — mode, backend URL, key, user name
app/js/transport.js — send one request to the backend (live fetch or demo)
app/js/backend-demo.js — in-browser fake server for demo mode (handleRequest is testable)
app/js/demo-data.js — demo seed data built relative to now (tags only)
app/js/photos.js — photo compression and base64 helpers
app/js/ui/ — one file per screen
app/js/ui/dom.js — h() element builder (text only, no innerHTML), fmtDate/fmtTime, today/plusDays, go/replace, uuid, money
app/js/ui/components.js — logo(), chips, itemRow (optional thumbnail), sheets/confirm (<dialog>), toast, errorLine, runOp (dispatch + show reason/warning), toggles, photo sheet, capturePhoto (camera, compress, save), line icons
app/js/ui/camera.js — takePhoto(): in-app camera overlay (back lens, switch camera remembered, gallery, phone-camera fallback)
app/js/ui/pickers.js — thumbnails (newest photo per item/type), autocomplete find box, type picker grid, new type sheet
app/js/ui/setup.js — #/setup: name, demo data or Google Sheet connection
app/js/ui/home.js — #/: find box (autocomplete; #/?find=1 focuses it), Identify by photo, counts, banners, main actions
app/js/ui/list.js — #/list/:filter (store, loan, issues, all) grouped by type
app/js/ui/item.js — #/item/:tag: status, details, actions, photos, loan history; assignTagSheet (NEW item → number)
app/js/ui/checkout.js — #/checkout/:tag: borrower (recent chips, search, PDPA consent), purpose, due date
app/js/ui/return.js — #/return/:tag: condition, note, photo
app/js/ui/stock.js — #/stock: start, sticky progress + find box, section filter, tick tags by type (photo on tick), next number to write, something not on the list, finish
app/js/ui/identify.js — #/identify: photo → type → number to write (ticks + attaches photo); ?type= skips to the number
app/js/ui/extra.js — #/extra: not on the list: photo, type, condition, note → new NEW-xx item or note only (loose photo)
app/js/ui/stock-result.js — #/stock/result/:id: found, on loan, possibly missing, not on the list
app/js/ui/purchase.js — #/purchase: new items (type picker), SSU tag rule box, tag now or later
app/js/ui/disposals.js — #/disposals: items with a disposal in progress
app/js/ui/disposal.js — #/disposal/:tag: disposal steps in order, mark disposed
app/js/ui/export.js — #/export: create export, show changes
app/js/ui/problems.js — #/problems: changes the backend refused, dismiss
app/js/ui/settings.js — #/settings: name, data source, sync status, demo reset, version, privacy
app/sw.js — offline cache
shared/domain.js — pure rules and queries (browser, Apps Script, Node)
gas/ — Apps Script server files (paste via gas-dist/)
tools/build-gas.mjs — copies gas + domain into gas-dist/
tools/make_tagging_sheet.py — 1 Dec printable sheet + seed CSV + safety CSV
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
gas/Schema.js — SCHEMA (tab headers), setup() (tabs, text format, settings, API key, photos and exports folders), onOpen menu
gas/Store.js — readSnapshot(), writeChangedTables(), appendLog(), findLoggedResult() over the Sheet tabs
gas/Api.js — doPost router (ping, pull, sync, photo, export), key check, idempotent op apply, doGet
gas/Export.js — runExport_: Drive spreadsheet (Assets, Safety, Disposal, Loanables, Changes), records file, Exports row; exportNow menu
gas/Daily.js — dailyJob (borrower purge + Log scrub + one summary email), install{Daily,Monthly}Trigger, removeDailyTrigger
gas/Seed.js — checkSeed/loadSeed menu items: validate the imported Seed tab, write "Seed issues", one-time load of Types/Items/Disposals/reserved numbers
tests/gas-fakes.js — in-memory Apps Script fakes (Sheets, Drive, Properties, Lock, Mail, triggers, ...) and loadGas()
tests/gas.schema.test.js — setup()/onOpen and gas/*.js syntax check
tests/gas.api.test.js — doPost: keys, bad requests, pull, sync, duplicates, photos, busy, write counts
tests/gas.export.test.js — export action: tabs, layout rows, merges, checkboxes, records file, Changes, busy
tests/gas.daily.test.js — dailyJob purge, Log scrub (PDPA), idempotency, email content, no-email case, trigger install
tests/gas.seed.test.js — Seed tab check (errors, warnings, converted dates), blocked load, full load, second load refused
app/manifest.webmanifest — PWA manifest
app/icons/icon.svg — app icon (logo mark; same drawing as logo() in components.js)
app/icons/icon-maskable.svg — maskable app icon (mark on a full-bleed background)
app/icons/icon-180.png, icon-192.png, icon-512.png — PNG icons rendered from the SVGs (180 = apple-touch-icon, from the maskable one)
app/fonts/ — self-hosted fonts: SpaceGrotesk-latin.woff2 (400-500), JetBrainsMono-500-latin.woff2, OFL.txt (licence), README.md (sources)
package.json — npm scripts only, no dependencies
docs/DOMAIN_API.md — Domain function signatures and op rules (contract for app, server, tests)
docs/SYNC_API.md — phone ↔ Apps Script request/response contract
tests/client.state-core.test.js — deriveLocal, planBatches, nextRetryDelay, processResults
tests/client.demo.test.js — demo backend contract and demo seed
tests/e2e.stockday.test.js — stock check day rehearsal: offline phone (state-core) syncs to gas/ fakes; resilience, Log, export (uses the local seed CSV if present)
docs/STATUS.md — decisions, live setup and open items (read first when picking the project up)
