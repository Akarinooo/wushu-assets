# Tools

## make_tagging_sheet.py (1 Dec 2026 tagging day)

Needs Python 3.13 and openpyxl (`pip install openpyxl`).

    python tools/make_tagging_sheet.py "<path to SMU Wushu Operations 2027.xlsx>" out/

It reads the workbook (never changes it) and `tools/known_state.json`, and writes three files into `out/`:

- `tagging_sheet.html`: the paper sheet. Open in a browser and print on A4 portrait. It has instructions, a "Check on the day" box, one table per type with the listed numbers to tick, pending-disposal numbers, possibly new items, and blank "Found, not listed" rows.
- `seed.csv`: one row per listed, pending-disposal, disposed and reserved number, plus 15 empty `found_not_listed` rows. Fill it in after the day (see below); the Sheet's "Load seed" menu reads it. UTF-8 with BOM, opens cleanly in Excel and Google Sheets.
- `safety.csv`: the workbook's Safety tab as it looks on screen (columns B to J). It goes into the SafetyStatic tab and is copied into every export unchanged.

`tools/known_state.json` holds facts not in the workbook: pending 2026 disposal tags, reserved tags, possibly unlisted items, and the day's checks. Tag numbers and item types only, no names.

**Never commit `out/`, the workbook, or anything made from them.** The repo is public. `out/` is gitignored; keep it that way.

## How to fill in seed.csv

Use the ticked paper sheet from tagging day. Change only the columns below. Leave everything else as it is.

| row_kind | result | Also fill in |
|---|---|---|
| `listed` | `found` (number written on) or `missing` (not found) | `condition`, `parts_missing`, `notes` if needed |
| `pending_disposal` | `here` (still in the store) or `gone` (already thrown away) | `notes` if needed |
| `found_not_listed` | leave blank | `type_name` (use a name already in the file if it fits; a new name makes a new type), `count` (how many), `condition`, `notes` |
| `disposed`, `reserved` | leave blank | nothing |

- `condition`: `ok`, `damaged` or `for_disposal`. Blank means ok.
- `parts_missing`: free text, for example "belt, 1 shoe".
- Every `listed` and `pending_disposal` row needs a result. A blank result stops the load.
- Unused `found_not_listed` rows: leave them blank. They are skipped.
- 18-044 is both a listed Kuan Dao and a disposed spear. Decide which is right and change or delete the other row.
- Dates stay as YYYY-MM-DD (for example 2018-03-28).

## Loading seed.csv and safety.csv into the Google Sheet

Do this once, after Wushu Assets > Set up. Import first and fill in the results in the Seed tab in Google Sheets: saving the CSV from Excel can change the dates in the file.

1. **seed.csv:** File > Import > Upload `seed.csv`. Import location: **Insert new sheet(s)**. **Untick "Convert text to numbers, dates, and formulas"** (otherwise dates and prices change). Import data. Rename the new tab to `Seed`, then fill it in as described above.
2. Wushu Assets > **Check seed**. It lists problems in a "Seed issues" tab. Fix the errors in the Seed tab and check again until there are 0 errors. Read the warnings.
3. Wushu Assets > **Load seed**. It fills Types, Items, Disposals and the reserved numbers, and shows what it loaded. It refuses to run a second time.
4. **safety.csv:** open the SafetyStatic tab, then File > Import > Upload `safety.csv`. Import location: **Replace current sheet**. Untick "Convert text to numbers, dates, and formulas". Import data. Check the tab is still called SafetyStatic; rename it if not.
