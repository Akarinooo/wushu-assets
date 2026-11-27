# Plan

Status legend: [ ] todo, [x] accepted. Each task references docs/SPEC.md; briefs below are the source for worker prompts.

## 1. [x] Scaffold (medium, after: none)
Create the folder layout from filemap.md: `app/` (index.html shell loading `shared/domain.js` copy and `js/main.js`, manifest.webmanifest, sw.js caching the app shell, css/app.css with design tokens), `shared/domain.js` (empty `Domain` global with a `version`), `gas/` (empty Api.js), `tools/`, `tests/` (one smoke test loading domain.js via vm), `package.json` (`test`: `node --test tests/`, `gas`: `node tools/build-gas.mjs`), `tools/build-gas.mjs` (copies gas/*.js and shared/domain.js into gas-dist/), `.github/workflows/pages.yml` (deploys `app/` plus `shared/` to GitHub Pages). App must serve locally with `npx http-server` or `python -m http.server` from repo root. Verify: `npm test` passes, `npm run gas` produces gas-dist/.

## 2. [x] 1 Dec tagging sheet (medium, after: 1)
`tools/make_tagging_sheet.py <workbook.xlsx> <out_dir>` reads the Assets tab (blocks, tags, prices, dates, remarks), the pending 2026 disposal list (config `tools/known_state.json`), and the 2026 AEM1/AEM2 tabs (expected purchases). Writes `tagging_sheet.html` (A4 printable: instructions, one section per type with listed tags as tick boxes, expected count, pending-disposal tags, possible new purchases, blank lines for found-not-listed and missing) and `seed.csv` (one row per listed or pending tag, with blank result columns). Verify by running on the real workbook and reviewing the HTML.

## 3. [x] Domain logic (careful, after: 1)
Implement `shared/domain.js` functions listed in SPEC Architecture with unit tests: normalizeTag, parseTag, nextFreeNumber, tagRequirement (R3), itemStatus, counts/lists for the 3 questions, reconcileStockCheck, disposalReadiness (R5), buildAssetsLayout (rows + merge ranges per SPEC export format), diffSnapshots. Pure, no I/O, works in browser, Apps Script and Node vm.

## 4. [x] Apps Script backend (careful, after: 3)
`gas/Schema.js`, `gas/Api.js`: setup() creates tabs/headers/settings/API key; doPost(key, ops) applies ops idempotently with rule validation via Domain, returns results + snapshot; photo.add stores JPEG in Drive folder. Node tests run the op handlers against an in-memory sheet fake.

## 5. [x] Client data layer (careful, after: 3)
`app/js/store.js` (IndexedDB), `app/js/sync.js` (outbox push, snapshot apply, sync problems, online detection, retry), `app/js/backend-demo.js` (in-browser fake with sample data from the real list), photo compression. Ops applied optimistically to the local snapshot.

## 6. [x] Client screens (careful, after: 5)
All flows in SPEC Key flows following the approved mockups: Setup, Home, Find, Item, Check out, Return, Lists, Stock check, New purchase, Disposal, Export, Settings, Sync problems.

## 7. [x] Export, daily email, purge (careful, after: 4)
`gas/Export.js` (Drive spreadsheet with Assets/Safety/Disposal/Loanables/Changes using Domain.buildAssetsLayout and diffSnapshots), `gas/Daily.js` (time trigger 08:00 SGT; tag deadlines, overdue loans, long-pending disposals; borrower purge).

## 8. [x] Seed loader (medium, after: 2, 4)
`gas/Seed.js`: menu "Load seed" reads the filled Seed tab (format from task 2), creates Types and Items, records pending disposals, writes a "Seed issues" tab; refuses to run twice.

## 9. [x] Guides (medium, after: 6, 7, 8)
`docs/SETUP.md` (Google Sheet + Apps Script deploy, key, GitHub Pages, install on phone), `docs/USER_GUIDE.md` (what it does, how it works, each flow), `docs/HANDOVER.md` (ownership transfer checklist).

## Orchestrator checks after each task
Diff review, `npm test`, and for UI a demo-mode run in the browser preview.
