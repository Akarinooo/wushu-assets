# Domain API (`shared/domain.js`)

One global `Domain`. Pure functions: no I/O, no DOM, no `Date.now()` inside (callers pass `now`, an ISO string). Inputs are never mutated; `applyOp` returns a new snapshot (copy only the tables it changes). Used by the phone (optimistic updates, queries), the Apps Script server (validate + apply, export, daily job) and tests.

## Snapshot shape
```
{ types: [], items: [], loans: [], borrowers: [], stockChecks: [], stockScans: [],
  disposals: [], photos: [], exports: [], settings: {} }
```
Row fields are exactly the SPEC "Data model" fields. Dates `YYYY-MM-DD`, timestamps ISO-8601 UTC. Empty value = `''`.
`settings`: `tag_prefix` ('SSU-WUSH'), `tag_deadline_days` (7), `retention_months` (6), `reserved_tags` (array of full tags that appeared in old documents and must never be issued), `email_to`.

## Tags
- `normalizeTag(input, settings)` → `{ok, tag, reason}`. Accepts `18050`, `18-050`, `18 050`, `ssu-wush-18-050`, `SSU-WUSH-18-050`, `18-001-SF`, `NEW-3`. Returns full `SSU-WUSH-18-050`, `SSU-WUSH-18-001-SF`, `NEW-03`. Rejects anything else with a short plain-English reason.
- `parseTag(tag)` → `{year: '18', number: 50, suffix: '' | 'SF', isTemp: false}` or for NEW: `{isTemp: true, number: 3}`.
- `shortTag(tag)` → `18-050`, `18-001-SF`, `NEW-03`.
- `compareTags(a, b)` → sort order: real tags by year, number, suffix; NEW ids after them.
- `isTagTaken(snapshot, tag)` → true if in items (any location), disposals, or `settings.reserved_tags`.
- `nextFreeTag(snapshot, yy)` → highest taken number in that year + 1, as full tag (`001` if none).
- `nextTempId(snapshot)` → next `NEW-NN`.

## SSU rules
- `tagRequirement({unitPrice, quantity, lifeYears})` → `{needsTag, shareOneTag, needsForm1000, reasons: []}`. R3: needs a tag if `lifeYears >= 1` or `unitPrice >= 50`; if `unitPrice < 50` and `unitPrice*quantity >= 250` the batch may share one tag; `needsForm1000` if `unitPrice >= 1000` or `unitPrice*quantity >= 1000`.
- `DISPOSAL_STEPS` = `['reason','form_filled','manager_signed','sent','approved']` with labels "Reason and photos", "Form filled", "Club Manager signed", "Sent to SSU Ops", "Approval received".
- `disposalReadiness(snapshot, tag)` → `{steps: [{key,label,done,at}], photoCount, canMarkDisposed, missing: [labels]}`. `canMarkDisposed` needs all steps done, `approval_ref` non-empty and at least 1 photo of kind `disposal`.

## Status and queries
- `openLoan(snapshot, tag)` → loan or null.
- `itemStatus(snapshot, item, now)` → `{location: 'store'|'on_loan'|'missing'|'disposed', condition, overdue, pendingDisposal, awaitingTag, tagDueDate, tagOverdue, tagDueSoon}`. `awaitingTag` for `NEW-` items; due = received_date + tag_deadline_days; due soon = within 2 days.
- `summary(snapshot, now)` → `{inStore, onLoan, overdue, issues, breakdown: {missing, damaged, pendingDisposal, awaitingTag, tagOverdue}}`. Disposed items are excluded everywhere. `issues` = items with any issue (counted once).
- `listItems(snapshot, filter, now)` → `[{type, rows: [{item, status}]}]` in `types.order`; filter `'store'|'loan'|'issues'|'all'`.
- `search(snapshot, query, now, limit)` → up to `limit` (default 20) `{item, status}`. Digit groups (spaces and `-` ignored) join into one number that must appear in the short tag in a row (`18-00`, `003`); only if nothing matches that way, digits in order with gaps (`183` → 18-003, 18-013...). Every other word must appear in the type name or the short tag, any order (`gui dao`, `new 3`). Non-disposed first, then by tag.
- `untickedOfType(snapshot, checkId, typeId)` → items of that type with a real tag (no `NEW-`), not disposed, not ticked (`listed`) in that check, sorted by tag. Items on loan are included.
- `nextUnticked(snapshot, checkId, typeId)` → tag of the first of those, or null.
- `reconcileStockCheck(snapshot, checkId)` → `{found, onLoan, possiblyMissing, unlisted, unmarked}`. Expected = all non-disposed items. Found = marked `listed`. On loan = not marked and on loan. Possibly missing = not marked, not on loan. `unlisted`/`unmarked` = scans of those kinds.

- `leftovers(snapshot, checkId)` → `[{tag, type_id, reason}]` by tag: NEW items (not disposed) with no tick (`listed` scan) in that check and no photo. `checkId` omitted or '' = the check started last, finished or not; no check → `[]`. The `unmarked` "added as new item" row is not a tick (it stays after `stock.correct` moves the tick). Items `item.remove` would reject (open loan, disposal row) are left out. reason = "No tick and no photo. Probably left behind after a correction." Only a suggestion: nothing is removed.
- `emptyTypes(snapshot)` → types (in list order) with no item at all, any location, disposed included.

## Ops
`validateOp(snapshot, op, now)` → `{ok, reason, warning}`; `applyOp(snapshot, op, now)` → new snapshot (throws if invalid). Op = `{op_id, at, by, op, data}`.

| op | data | rules |
|---|---|---|
| `type.upsert` | `{type}` | name required |
| `item.create` | `{item}` | real tag must be valid and not taken; `NEW-` id must be unused; type must exist |
| `item.update` | `{tag, changes}` | allowed fields: condition, parts_missing, notes, location (`store`/`missing`; `disposed` only via disposal), vendor, price_text, aem_ref, form1000_sent_date, received_date |
| `item.assignTag` | `{temp_id, tag, tagged_date}` | tag valid and not taken; rewrites tag on the item and on its loans, photos, scans |
| `borrower.create` | `{borrower}` | name, contact and consent_at required |
| `loan.out` | `{loan}` | item exists, not disposed; already on loan → ok with warning |
| `loan.return` | `{loan_id, returned_at, return_condition, notes}` | loan open; sets borrower.last_return_at; `damaged` sets item condition |
| `stock.start` / `stock.mark` / `stock.finish` | `{check}` / `{check_id, tag, kind, note, unmark}` / `{check_id, finished_at}` | kind `listed`/`unlisted`/`unmarked`; marking a finished check is rejected |
| `stock.correct` | `{check_id, from_tag, to_tag, at, reason}` | for an item counted as the wrong type; allowed on a finished check. Check must exist; `from_tag` has a `listed` scan in it; `to_tag` is a different, non-disposed item not already ticked in it. Changes only that scan row: `tag` becomes `to_tag`, and its `note` gets "Corrected 02 Dec 2026: was 18-006 (wrong type)" appended (reason '' reads "wrong type"). `at`, `by`, the StockChecks row and every other table stay |
| `disposal.update` | `{tag, step, at, reason?, approval_ref?}` | steps in order; `approved` needs approval_ref; step `disposed` needs `canMarkDisposed`, then item location = disposed, `disposed_at` set. Starting a disposal sets item condition `for_disposal` |
| `photo.add` | `{photo}` | metadata only here; server adds `drive_file_id`. `tag` must be an item, except a loose `evidence` photo: `tag` '' with a non-empty caption (something found with no number) |
| `photo.remove` | `{photo_id, at}` | photo must exist; deletes its row. The server also moves the Drive file to the bin (see SYNC_API) |
| `photo.move` | `{photo_id, to_tag, at}` | photo must exist; `to_tag` is a non-disposed item, or '' (loose photo, only if the photo has a non-empty caption); not the tag it already has. Changes only that photo row's `tag` (stored as the item's own tag); the Drive file and every other table stay as they are |
| `item.remove` | `{tag, at, reason}` | only NEW items ("Only items added during a check (NEW numbers) can be removed. Listed SSU assets go through disposal."); rejected if on loan, if any photo still has the tag ("Move or remove its photos first."), or if a disposal row exists. Drops the Items row and every StockScans row with that tag (any check, any kind); every other table stays (same identity) |
| `type.remove` | `{type_id, at}` | only if no item of any location (disposed included) has that type ("This section still has items."). Drops the Types row |
| `borrower.purge` | `{borrower_id, at}` | server only; no open loans; blanks name and contact, sets purged_at |

## Export and jobs
- `buildAssetsLayout(snapshot, {checkDate})` → `{header, rows, merges, sectionRowIndexes}`. Rows are 11-cell arrays in SPEC "Assets export format"; merges are `{row, col, rows, cols}` 0-based within `rows`.
- `buildDisposalLayout(snapshot)` → same shape for the Disposal tab (approved disposals only): Item | Quantity | Contents/Remarks | Date of First Inventory | Date of Disposal | Asset Identification No. | Vendor/Brand/Product Model No. | Approximate Price | Storage Location | Reason for Disposal.
- `exportRecords(snapshot)` → `[{tag, type, condition, location, remark_fields...}]` used for diffing; `diffRecords(prev, curr)` → `{added, removed, changed: [{tag, field, from, to}]}`.
- `dailyDigest(snapshot, now)` → `{tagDueSoon, tagOverdue, overdueLoans, longPendingDisposals (no step for 14 days), purgeBorrowerIds}`; empty arrays mean nothing to send.
