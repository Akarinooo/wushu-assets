# Status and decisions

Where the project stands and why, for anyone (or any Claude chat) picking it up. How the app works is in SPEC.md, SETUP.md and USER_GUIDE.md; this file records what was decided along the way. No keys or personal data here: the repo is public.

## Live setup
- Phone app: GitHub Pages, `https://akarinooo.github.io/wushu-assets/app/`. Deploys on every push to `main`.
- Backend: Google Apps Script bound to the Sheet "SMU Wushu Assets DB" in the Operations Director's **personal Gmail** account. The web app address and API key live only in the phones' Settings and in the Sheet's "Wushu Assets > Show API key".
- The live Apps Script holds all of `shared/domain.js` + `gas/*.js` concatenated into one file, Code.gs. After any change to `shared/` or `gas/`, update Code.gs and redeploy as a **new version of the existing deployment** (Deploy > Manage deployments > edit > New version), so the address stays the same.
- Reminder email: monthly (1st of the month, around 8 am Singapore time), not daily. It also deletes borrower details 6 months after their last return.

## Decisions
- **School Google accounts cannot host the backend.** SMU's Workspace only allows "Anyone within SMU" web apps, which the phone cannot reach. Use a personal Gmail account.
- **Baseline list:** the outgoing Ops' "Wushu Operations AFTER ASSET DISPOSAL 030926" workbook (identical to the 2027 workbook's Assets tab): 88 items, 33 types, plus 17 past disposals from the 2024 Disposal tab.
- **18-044** is the Kuan Dao. The old Disposal tab also called it a disposed spear; that row was left out of the app.
- **Blocked numbers (never reissued):** 18-043, 18-048, 18-049 (from older lists) and the 14 numbers dropped by the 2026 disposal: 18-009 to 012, 18-053 to 056, 24-007, 24-008, 24-011, 24-012, 24-014, 24-016.
- **2026 disposal form:** the only copy found is unsigned, so SSU approval is unconfirmed. Items from that form found in the store are recorded as notes with a photo, not as items, until approval is confirmed.
- **18-036 (staff)** stays a normal listed item, as in the AFTER file.
- **Velcro (25-004, 25-005)** has no known price; the $2020 carpet total had leaked into it through a merged cell and was cleared.
- **Tag numbers are to be written with paint marker on the item itself** (no stickers or QR codes). Not done yet: see the next line.
- **1 Dec 2026 check was count-only;** numbers were not written on items yet (SSU tagging still to do).
- **Only one phone runs a stock check** (offline checks on two phones would not merge).
- **SSU rules are enforced as written** (R1 to R6 in SPEC.md): disposal only after approval and photos, tag within 7 days, never reuse a number, $1000 form for $1000 and above.

## Done
- App, backend, export, monthly email, seed loader, guides (Nov 2026).
- Recognition-first UI: autocomplete find, identify by photo, type picker, photo on tick, section filters, in-app back camera, remove photo.
- Visual redesign: graphite theme with crimson accent, self-hosted Space Grotesk and JetBrains Mono, W blade logo.
- End-to-end stock-day test (`tests/e2e.stockday.test.js`): 172 changes including 82 photos synced with no loss or duplicates, including network failures.
- Live round trip confirmed on the real Sheet (photo added and removed).
- Remove mistakes, always after a confirm: a NEW item added by mistake (`item.remove`, NEW items only, no photos, no open loan, no disposal row; drops its scan rows too) and a section with no items (`type.remove`). The stock check and results show NEW items left with no tick and no photo after "Wrong type?" (`Domain.leftovers`); Settings > "Sections" lists sections and removes empty ones. "Move to another item" can now browse every section and item without typing.
- Move a photo to another item (`photo.move`) and fix a tick counted as the wrong type (`stock.correct`, works on a finished check); neither touches Items, Loans or the check itself.

## Open
- Write tag numbers on items (marker) to meet SSU tagging.
- Review the 1 Dec stock check results: mark real missing items, give NEW items real numbers within 7 days, check photos against numbers.
- Confirm with SSU Ops whether the 2026 disposal was approved; if yes, record it in the app's disposal steps.
- Find purchase records for anything found that is not on the list (2026 AEM items, costumes) so they get numbers in the right purchase year.
- Run an export and update the Excel Assets tab before the yearly audit.
- Handover: follow HANDOVER.md (transfer the Sheet, the two Drive folders and the repo; rotate the API key).
