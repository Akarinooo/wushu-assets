# SMU Wushu Asset Tracker: Spec

## Goals
Answer three questions at any time, from a phone in the SMUSA store (no signal):
1. What is in storage right now?
2. What is on loan, to whom, since when?
3. What is missing, damaged or waiting for disposal?

And produce, on demand, a list in the SSU "Assets" tab format that matches the store at the yearly audit.

## Non-goals (MVP)
QR/barcode labels or scanning (numbers are hand-written with paint marker), first-aid consumables (Safety tab is carried through unchanged), AEM drafting and the 92% spend rule, member self-service loan requests, lending to other clubs, Telegram alerts, charts, multi-club use.

## Users and constraints
- 1 to 3 EXCO members, on phones. Store has no signal: every action must work offline and sync later.
- Free only. Data lives in the Operations Director's own Google account; code on their GitHub (public repo, no data in it).
- The next EXCO must be able to take over without a developer: ownership transfer of one Google Sheet + one Drive folder, and the repo.

## SSU rules the app enforces (source: workbook tabs "Asset List instructions", "Asset procedures", SMUSA disposal form)
- **R1 Tag format** `SSU-WUSH-YY-NNN`, YY = year of purchase, NNN = number within that year. Safety kit keeps `SSU-WUSH-18-001-SF`. Input accepts `18050`, `18-050`, `18 050` or the full form.
- **R2 Never reuse a number.** A tag that exists in Items in any state (including disposed) is taken. Suggested new number = highest used in that year + 1; the user may type any other unused number in that year.
- **R3 What needs a tag:** life of 1 year or more, or cost $50 or more (one tag each); bulk purchase $250 or more may share one tag if each piece is under $50. $1000 or more (single or bulk) also needs the "$1000 SSU Asset Tagging Form" (tracked as a step on the item).
- **R4 Tag within 7 days of receiving.** A received but untagged item is an Item with a temporary id `NEW-NN`; the daily email lists ones due within 2 days or overdue.
- **R5 Disposal** steps, in order: reason + at least 1 disposal photo, form filled, Club Manager signed, emailed to SSU Ops (operations@sa.smu.edu.sg), approval received (approval reference required, e.g. signed copy file). Only then may the item be marked disposed. Until then it stays on the Assets export with remark "pending disposal approval". Missing items also stay listed until a disposal (lost/missing) is approved.
- **R6** The Disposal export lists only approved disposals.

## PDPA
Borrower = display name + one contact (phone or Telegram handle) + consent timestamp (tick box quoting the club PDPA clause). No matric, NRIC or email. Stored in the Borrowers tab of the owner's Sheet. Phones cache borrowers only for the app to work offline. 6 months after a borrower's last return, with no open loan, the daily job blanks name and contact ("Former borrower #id").

## Stack
- **Client:** static PWA, plain HTML/CSS/JS (ES modules), no framework, no build step. IndexedDB for data and outbox, service worker for offline. Hosted on GitHub Pages via a GitHub Actions workflow that publishes `app/`.
- **Shared domain logic:** `shared/domain.js`, a classic script defining one global `Domain` object (pure functions, no I/O). Loaded by the browser with a `<script>` tag, by Apps Script as a project file, and by Node tests via `vm`.
- **Server:** Google Apps Script bound to one Google Sheet ("SMU Wushu Assets DB"), deployed as a web app (execute as owner, access anyone) and protected by an API key in Script Properties. Photos go to one Drive folder. `npm run gas` copies `gas/*.js` + `shared/domain.js` into `gas-dist/` for pasting into the Apps Script editor.
- **Tools:** Python 3.13 + openpyxl for the 1 Dec tagging sheet generator.
- **Tests:** `node --test` (Node 24), no dependencies.

## Architecture
| Module | Responsibility |
|---|---|
| `shared/domain.js` | tag parsing/normalising, next free number, tagging rule check, derived status, list/count queries, stock-check reconciliation, disposal readiness, Assets-tab block layout and change diff |
| `app/js/store.js` | IndexedDB: snapshot tables, outbox of ops, photo blobs, settings |
| `app/js/sync.js` | push outbox in order, apply server snapshot, keep rejected ops visible |
| `app/js/backend-demo.js` | in-browser fake server (same API, uses Domain) for demo mode and previews |
| `app/js/ui/*.js` | screens (see Flows) |
| `gas/Api.js` | doPost router, key check, op application with idempotency, snapshot |
| `gas/Schema.js` | creates/validates tabs and headers |
| `gas/Export.js` | builds export spreadsheet + Changes tab |
| `gas/Daily.js` | daily email + borrower purge (time trigger) |
| `gas/Seed.js` | loads the filled Seed tab into Types/Items, writes Seed issues |
| `tools/make_tagging_sheet.py` | reads the 2027 workbook, writes printable 1 Dec checklist (HTML) and Seed CSV |

## Data model (one Sheet tab each, header row = field names)
- **Types**: `type_id, name` (Assets block name, e.g. "Broadsword (Dao)"), `section` (weapons/costumes/equipment), `unit` (piece/pair/set), `loanability, price_text, storage, purpose, first_inventory, remark_override, order`.
- **Items**: `tag` (PK; `SSU-WUSH-YY-NNN` or `NEW-NN`), `type_id, location` (store/missing/disposed; "on loan" is derived from an open loan), `condition` (ok/damaged/for_disposal), `parts_missing, notes, vendor, price_text, aem_ref, received_date, tagged_date, form1000_sent_date, created_at, updated_at, updated_by`.
- **Loans**: `loan_id, tag, borrower_id, purpose, out_at, due_date, out_by, returned_at, in_by, return_condition, notes`.
- **Borrowers**: `borrower_id, name, contact, consent_at, created_at, last_return_at, purged_at`.
- **StockChecks**: `check_id, started_at, finished_at, by, notes`. **StockScans**: `check_id, tag, kind` (listed/unlisted/unmarked), `note, at, by`.
- **Disposals**: `tag, reason, form_filled_at, manager_signed_at, sent_at, approved_at, approval_ref, disposed_at, by`.
- **Photos**: `photo_id, tag, kind` (condition/damage/disposal/evidence), `drive_file_id, caption, taken_at, by`.
- **Log**: `op_id, at, by, op, tag, data_json, result` (append-only; op_id makes ops idempotent).
- **Settings** (key/value): `tag_prefix, tag_deadline_days=7, retention_months=6, email_to, last_export_id`.
- **Exports**: `export_id, at, by, file_url, snapshot_json`.
- **SafetyStatic**: Safety tab rows copied as-is into each export.

## Sync protocol
Client keeps a full snapshot (data is small, ~200 items) plus an outbox of ops `{op_id, at, by, op, data}`. Sync = `POST {key, ops}`; server applies ops in order, skips op_ids already in Log, validates rules R1 to R6, answers `{results: [{op_id, ok, reason}], snapshot}`. Rejected ops stay listed under "Sync problems" until dismissed. Photos sync as separate `photo.add` ops carrying a JPEG (client-compressed to max 1280 px, about 200 KB). Same-item conflicts: last write wins by `at`; a loan.out on an item already on loan is accepted and flagged.

Ops: `type.upsert, item.create, item.update, item.assignTag, loan.out, loan.return, borrower.create, stock.start, stock.mark, stock.finish, disposal.update, photo.add`.

## Key flows
1. **Find item:** box on Home (also the Find tab); type digits from the number (any part, e.g. `183`) or words from the type name in any order; live matches show photo, short tag, type and status; tap to open the item.
2. **Check out:** item page, Check out, pick or add borrower (consent tick), purpose (Training/Performance/Competition/Other), due date (default +7 days), confirm. Only offered when the item is in store.
3. **Return:** item on loan shows Return; condition OK/damaged, optional note and photo.
4. **Stock check:** start; each type lists its tags as tap-to-tick chips with found/expected counts, or tick from the find box; optional photo on each tick; "Identify by photo" picks the type from a photo and says which number to write; "Something not on the list" records a number not listed, or (no number) adds a `NEW-NN` item or a note with a photo. Finish shows Found, On loan, Possibly missing, Found-not-listed; each row has an explicit action. Nothing changes status by itself.
5. **New purchase:** type, unit, price, date received, AEM ref, quantity; app shows whether R3 requires a tag and the $1000 form; creates `NEW-NN` records (or assigns tags now, suggesting next free number in the purchase year).
6. **Disposal:** item, Start disposal, reason + photo; steps ticked in order with dates; Mark disposed enabled only when R5 is met.
7. **Export (online):** creates a Drive spreadsheet with tabs Assets, Safety, Disposal, Loanables and Changes (since previous export); returns the link.

## Assets export format (matches the current workbook)
Columns: `Checked dd/mm/yyyy` (TRUE if ticked in the latest finished stock check) | Loanability | Items | Quantity | Content/Remarks | Date of First Inventory | Asset Identification No. | Vendor/Brand/Product Model No. | Approximate Price | Storage Location | Purpose. One row per tag; per type block, columns B to F and H to K are merged and filled on the first row. Weapons/equipment blocks first, then a merged `COSTUMES` row, then costume blocks, in Types.order. Quantity = number of listed (non-disposed) tags, written "N Pair(s)" for pairs. Remarks = remark_override, or generated: counts of damaged, on loan, missing, pending disposal approval, and parts missing; "-" if none.

## Definition of done (MVP)
- 1 Dec printable checklist and Seed CSV generated from the workbook.
- Setup guide gets a non-developer from zero to a working app on their phone.
- All flows above work offline in demo mode and sync against the Apps Script backend.
- Export reproduces the current Assets layout; Changes tab lists differences.
- Daily email and 6-month purge run on a trigger.
- `npm test` passes; user guide explains what it does and how it works.
