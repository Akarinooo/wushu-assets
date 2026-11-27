# Tools

## make_tagging_sheet.py (1 Dec 2026 tagging day)

Needs Python 3.13 and openpyxl (`pip install openpyxl`).

    python tools/make_tagging_sheet.py "<path to SMU Wushu Operations 2027.xlsx>" out/

It reads the workbook (never changes it) and `tools/known_state.json`, and writes two files into `out/`:

- `tagging_sheet.html`: the paper sheet. Open in a browser and print on A4 portrait. It has instructions, a "Check on the day" box, one table per type with the listed numbers to tick, pending-disposal numbers, possibly new items, and blank "Found, not listed" rows.
- `seed.csv`: one row per listed, pending-disposal and disposed number, plus 15 empty `found_not_listed` rows. Fill the result columns after the day; the Seed loader (plan task 8) reads it. UTF-8 with BOM, opens cleanly in Excel and Google Sheets.

`tools/known_state.json` holds facts not in the workbook: pending 2026 disposal tags, reserved tags, possibly unlisted items, and the day's checks. Tag numbers and item types only, no names.

**Never commit `out/`, the workbook, or anything made from them.** The repo is public. `out/` is gitignored; keep it that way.
