# SMU Wushu Asset Tracker

Stack: static PWA (plain JS ES modules, no build) + Google Apps Script/Sheet backend + Python tools. Spec: docs/SPEC.md. Tasks: docs/PLAN.md. Navigation: filemap.md.

## Commands
- Test: `npm test` (node --test, no dependencies)
- Run locally: `python -m http.server 8080` from repo root, open http://localhost:8080/app/
- Build Apps Script bundle: `npm run gas` (writes gas-dist/)
- 1 Dec sheet: `python tools/make_tagging_sheet.py "<workbook.xlsx>" out/`

## Conventions
- No npm dependencies and no bundler. The next maintainer is not a developer.
- `shared/domain.js` is a classic script (one global `Domain`), pure functions only. It must run unchanged in the browser, Apps Script (V8) and Node `vm`. No `import`, `export`, `require` or DOM there.
- Every data change is an op `{op_id, at, by, op, data}` (SPEC "Sync protocol"); the UI never writes the snapshot directly.
- SSU rules R1 to R6 in SPEC are enforced in Domain and checked again on the server.
- Never put real data (names, contacts, the workbook) in the repo; the repo is public. Demo data uses tags only.
- User-facing text: plain English, short, no jargon.
- Bump CACHE_VERSION in app/sw.js whenever any app/ or shared/ file changes, or phones keep the old version.
- Update filemap.md when adding or moving files.
