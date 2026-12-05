# User guide

For the SMU Wushu committee. No technical knowledge needed.

## What it does

The app answers three questions at any time, from your phone, even in the store with no signal:

1. What is in storage right now?
2. What is on loan, to whom, and since when?
3. What is missing, damaged or waiting for disposal?

It also:

- **Makes the SSU asset list.** One tap creates a Google Sheet in the SSU "Assets" layout, plus the Safety, Disposal and Loanables lists and a "Changes" list. See "Export" below.
- **Sends reminders.** On the 1st of each month an email lists items still waiting for a tag, loans that are overdue, and disposals that have been waiting 14 days or more. No email is sent if there is nothing to report. Because it is monthly, check the app's Home screen for items to tag within the week.

### SSU rules the app follows for you

- **Tag numbers.** Every tagged item has a number like `SSU-WUSH-18-050`. The first part is the year bought (18 = 2018). The last part counts up within that year. You can just type `18050`, `18-050` or `18 050`. The app shows the short form.
- **Never reuse a number.** A number stays taken forever, even after the item is disposed. The app suggests the next free number and refuses a used one.
- **Which items need a tag.** Items that last a year or more, or cost $50 or more, get their own tag. A bulk purchase of $250 or more may share one tag if each piece costs under $50. The app tells you which applies.
- **The $1000 form.** A purchase of $1000 or more (one item or a bulk buy) also needs the "$1000 SSU Asset Tagging Form". The app reminds you when you add the purchase. After you send the form, open the item and tap "Record $1000 form sent", pick the date (it starts at today) and tap "Save date". The item page then shows the date next to "$1000 form". Items priced at $1000 or more show this row and button.
- **Tag within 7 days.** A new item must be tagged within 7 days of receiving it. Until then it has a temporary number (`NEW-01`, `NEW-02`...). The app shows a warning, and the monthly email lists any still not tagged.
- **Disposal only after approval.** An item can be marked disposed only after all the disposal steps are done, ending with SSU approval. Until then it stays on the asset list as "pending disposal approval". Lost items also stay on the list until a disposal is approved.

## How it works

- **Your phone holds the data first.** Everything you do is saved on the phone at once. The store has no signal, and that is fine.
- **It syncs when there is signal.** The app sends your changes to the club's Google Sheet and fetches other people's changes. The button at the top right shows the state ("Synced 14:05", "Offline", "3 waiting"). Tap it to sync now.
- **The Google Sheet is the record.** It lives in the Operations Director's Google account. If a phone is lost, the data is not lost.
- **The app itself is free and holds no data.** The page is hosted on GitHub. Anyone can open its link, but it shows nothing without the club's address and key.
- **Photos** are kept in the club's Google Drive.
- **Borrower details are deleted 6 months after their last return.** Their name and contact are blanked (the loan record stays). This follows the PDPA, Singapore's personal data law.

## Find an item

1. On Home, tap the box at the top (or tap "Find" at the bottom of any screen).
2. Type part of the number, or words from the name. All of these work: `18050`, `18-00`, `003`, `183`, `gui dao`, `dao 18`.
3. Matches appear as you type, with a photo, the number, the type and where it is. Tap one to open it. Enter opens the first one.
4. The item page shows where it is, its condition, any borrower, notes, photos and loan history.

If you typed a full number that is not on the list, the app says "Not on the list" and offers "Add as new item".

Other ways in: tap "In store", "On loan" or "Issues" on Home to see lists grouped by type. Tap "See all items" for everything.

The bar at the bottom has "Home", "Stock check", "Find" and "More" ("Disposals", "Export", "Settings", "Not saved").

## Check out (lend an item)

1. Open the item. It must be in the store. Tap "Check out".
2. Tap a recent borrower, or type part of their name or contact and tap them. Or tap "New borrower" and type the name and the phone number or Telegram handle.
3. For a new borrower, tick the box to confirm they agreed to the club's PDPA notice. You cannot continue without it.
4. Choose the purpose: "Training", "Performance", "Competition" or "Other" (then say what for).
5. Check the due date. It starts at 7 days from today. Change it if needed.
6. Tap "Check out".

Only ask for a name and one contact. Do not ask for matric number, NRIC or email.

## Return an item

1. Open the item. Tap "Return".
2. Under "Condition" choose "OK" or "Damaged".
3. Add a note if useful. Tap "Add photo (optional)" to attach a photo.
4. Tap "Return". If you chose "Damaged" and added no photo, the app offers to add one.

## Report damage, parts missing, missing, found

Open the item, then:

- **Damaged:** tap "Report damage", say what is damaged, tap "Mark as damaged". It is saved in the notes with today's date.
- **Repaired:** a damaged item shows "Mark as repaired". Tap it, add a short note if you like (for example "new strap"), tap "Mark as OK". The item is OK again and "Repaired" with today's date is added to the notes. Earlier notes are kept.
- **Parts missing:** for sets and pairs only. Tap "Parts missing", write what is missing (for example "belt, 1 shoe"), tap "Save". Empty the box to clear it.
- **Missing:** tap "Mark as missing" and confirm. The item stays on the asset list until a disposal is approved.
- **Found again:** a missing item shows "Mark as found". Tap it. The item is back in the store.
- **Notes:** tap "Edit notes" to write anything else.

## Photos

1. Open the item. Tap "Add photo". (On the return screen it is "Add photo (optional)".)
2. Tap "Take or choose photo". Take a new photo or pick one.
3. Choose the kind: "Condition", "Damage", "Disposal" or "Evidence". Add a caption if you like.
4. Tap "Save photo".

The app opens its own camera, using the back lens. Use Switch camera to flip; your choice is remembered.

Photos are shrunk on the phone and sent when there is signal. They show under "Photos" on the item page. A photo taken on another phone may show "Photo not on this phone" until you have signal to fetch it.

To remove a photo, tap it under "Photos" (or the small photo in the stock check results), then tap "Remove photo" and "Remove". "Keep" cancels. The photo is moved to the bin in the club's Google Drive, where it can be restored for 30 days. This works without signal and is sent later.

To move a photo that is on the wrong item, tap it, then tap "Move to another item". Type the right number or name and tap the item, or tap a section under "Or pick a section" and then the item (every section and every item is there, no typing needed; "Back to sections" goes back). Check "From ... to ..." and tap "Move" ("Cancel" keeps it where it is). Ticks and counts don't change, and the photo file stays where it is in Google Drive. A loose photo in the stock check results (something with no number) can be moved onto an item the same way.

## Stock check

Use this to count what is really in the store.

1. Tap "Stock check" (bottom bar or Home), then "Start stock check".
2. The top of the screen shows how many are found (like "34 of 88 found") and a box "Find a number or name". Type a number or name and tap the match to tick it. If it is ticked already, the app says so.
3. Or open a type and tap each number you can see. It turns green with a ✓. Tap it again to untick.
4. "Ask for a photo when I tick" is on at first: each tick opens the camera for a proof photo. Cancel the camera and the tick stays. Untick the box to stop the photos.
5. The small camera button next to each number adds a photo of that item. A dot on a number means it has a photo.
6. Use the chips "All", "Weapons", "Costumes", "Equipment" to show one section at a time. Each chip shows found/expected.
7. When done, tap "Finish check" and confirm.

### Writing numbers for the first time

Each type with unticked items shows "Next number to write: 18-004" and a button "Write and tick". Or use "Identify by photo" (below). Both tell you which number to write and tick it for you.

### Something not on the list

Tap "Something not on the list". It asks "Does it have a number written on it?"

- **Yes:** type the number. If it is on the list it is ticked. If not, add a note and tap "Save". It shows under "Not on the list".
- **No:** opens "Not on the list" (below).
- **Old item from the 2026 disposal form:** opens "Not on the list" with the note "On 2026 disposal form" and "Just note it (no item)" already chosen.

Under "Not on the list" on the stock check screen, "Remove" takes a line back out.

### The results

After finishing you see:

- **Found:** everything you ticked.
- **On loan:** items out with a borrower, so not expected in the store.
- **Possibly missing:** items you did not tick. Tap "Mark missing" on any that are really missing.
- **Found but not on the list:** tap "Add as new item" to add each one. See "New purchase" below.

**Nothing changes by itself.** You choose what to do with each row. Open the last check again from the stock check screen ("Last check: ... see results").

### Fixing a wrong type after a check

If an item was counted as the wrong type (say a Southern Broadsword ticked as Broadsword (Dao) 18-006), fix it in the results, even after "Finish check":

1. Open "Found" and tap "Wrong type?" next to 18-006.
2. Type the right number or name (e.g. 18-046) and tap the item, or tap "Southern Broadsword" under "Or pick a section" and then 18-046.
3. Leave "Also move the count: untick 18-006 Broadsword (Dao), tick 18-046 Southern Broadsword" checked and tap "Move".

The tick and the photos taken of it during the check move to 18-046. 18-006 becomes "Possibly missing". The tick keeps its time and who ticked it, with a note "Corrected ...: was 18-006 (wrong type)". Nothing else in the check changes. The same box appears when you move a photo of a ticked item to an item of another type. If 18-046 is already ticked, only the photos move.

### Removing mistakes

Nothing is removed unless you tap "Remove" in the box that asks first. "Keep" leaves it as it is.

- **A NEW item added by mistake or counted twice.** Open it and tap "Remove this item" (only NEW items have it), then "Remove" under "Remove NEW-22?". It disappears from the app and from the check. If it still has photos, the app says "Move or remove its 2 photos first" and "Open photos" takes you to them. Listed SSU assets can't be removed here: they go through disposal.
- **Leftovers after "Wrong type?".** When a NEW item has no tick and no photo any more (both moved to the right item), the stock check and the results show "6 items look like leftovers". Tap it to see each one with "Remove" (asks first), or "Keep all".
- **An empty section** (for example a duplicate "Nan Dao" of "Southern Broadsword"). Once it has no items, the stock check list shows "Remove empty section" under it. Settings > "Sections" lists every section with its number of items; empty ones have "Remove". The box asks "Remove the Nan Dao section? It has no items."

## Identify by photo

For an item with no number written on it yet. Open it from the stock check screen or Home ("Identify by photo").

1. The camera opens. Take a photo of the item. (If it does not open, tap "Take photo".)
2. "What is it?": tap the type. Type in "Filter" to narrow the list. "Something else" makes a new type.
3. During a stock check the app shows "Write this number on it:" and a big number, for example `18-004`. Write it on the item. To use another free number, tap one under "or pick another".
4. Tap "Done, I wrote 18-004". The item is ticked and the photo is saved with it.
5. Tap "Next item" for the next one, or "Back to stock check".

If every item of that type is already ticked, the app says "This one is extra". Tap "Add it as extra" (see below).

With no stock check running, the app shows "Which one is it?". Tap the item and the photo is added to it.

## Not on the list

For something in the store that is not on the list.

1. Take a photo (the camera opens by itself; "Take photo" if not).
2. "What is it?": tap the type (or "Change").
3. "Condition": "OK" or "Damaged". Add a note if useful, for example "found in blue bag".
4. Choose what to do:
   - **"Add as new item"** (the usual choice). Gives it a temporary number like `NEW-03` and ticks it. The app says "Added as NEW-03. Give it a number within 7 days." Tap "Give it a number now" to choose the number straight away.
   - **"Just note it (no item)"** (only during a stock check). Saves the note and the photo with the check, without adding an item. Use it for old items from the 2026 disposal form.
5. Tap "Add as new item" or "Save note".

## New purchase and tagging later

1. On Home tap "New purchase".
2. Tap the "Type" (type in the filter box to narrow it). For a new type tap "Something else" at the end and fill in the name, section and how it is counted.
3. Fill in "Price for one ($)", "Quantity", "Lasts a year or more?" and "Date received". "AEM ref" and "Vendor" are optional.
4. The box below tells you if a tag is needed, if one tag may be shared, and if the $1000 form is needed.
5. Choose "Tag later (within 7 days)" or "Tag now".
   - **Tag later** gives each item a temporary number (`NEW-01`...). You have 7 days to tag.
   - **Tag now** shows suggested free numbers. Change them if you like. Use the number you will write on the item.
6. Tap "Add" (it says "Add 1 item", "Add 3 items" and so on).

If an item does not need a tag, the app says so and adds nothing.

### Writing a tag number on a NEW item

When the item is tagged later:

1. Open the item (it shows a warning like "Needs tag by ..."). Home also shows "items need a tag this week".
2. Tap "Write tag number".
3. Tap the year it was bought (or "Other"), then tap the big "Use 26-001" button, or type any unused number. The line under the box says if the number is free.
4. Write that number on the item with the paint marker.
5. Tap "Save number".

## Disposal

An item can be thrown away only after SSU approves. The steps, in order:

1. Open the item and tap "Start disposal" (or "Disposal steps" if it has begun). You can also use Home, "Disposals", then tap the item.
2. **Reason and photo.** Type the reason, tap "Save reason". Tap "Add disposal photo" and add at least one photo.
3. Tap "Mark form filled" when the SSU disposal form is filled in.
4. Tap "Mark signed by Club Manager" once the Club Manager has signed.
5. Tap "Mark sent to SSU Ops" once you have emailed it to SSU Ops.
6. When approval comes, tap "Record approval". Type where the approval can be found (for example "Signed copy in Drive, 3 Dec"). This is required.
7. Tap "Mark disposed" and confirm. This cannot be undone. The item leaves the Assets list and goes on the Disposal list.

"Mark disposed" is greyed out until everything above is done. The page says what is still needed.

## Export and updating the Excel workbook by hand

The app does not edit the club's Excel workbook. It makes a new Google Sheet that you use to update it.

1. On Home tap "Export". You need signal.
2. Tap "Create export". If changes are waiting to sync, the app syncs first.
3. After a moment you see "Changes since the last export" (added, removed, changed) and a button "Open in Google Sheets".
4. The new file has tabs: Assets, Safety, Disposal, Loanables and Changes. It is saved in the Drive folder "SMU Wushu Assets exports".
5. To update the Excel workbook, open the "Changes" tab. It lists each change: what was added or removed and what field changed, from what to what. Make the same edits in the workbook's tabs.
6. Or copy the whole Assets tab over the workbook's one. The layout matches. Check the result before sending to SSU.

Anyone opening the link needs access to the owner's Drive. Share the "SMU Wushu Assets exports" folder with committee members who need it.

## Sync problems

- **"Offline" or "N waiting":** no signal. Nothing is lost. The app sends changes later by itself. To try now: tap the button at the top right, or go to "Settings" and tap "Sync now".
- **"N changes could not be saved":** the Google Sheet refused a change, for example a tag number someone else already used. Tap the message to open "Not saved". Read the reason. Fix it on the item and do it again. Then tap "Dismiss".
- **"Backend key is wrong":** see the troubleshooting table in SETUP.md.
- "Settings" shows "Last synced", "Waiting to sync" and "Signal".

## Demo mode

Demo mode has sample items and sends nothing anywhere. Good for practice.

- To start it: on the "Set up" screen tap "Try with demo data". Or in "Settings" tap "Switch to demo data".
- To start over: "Settings", then "Reset demo data".
- To use the real data: "Settings", then "Connect to Google Sheet", enter the address and key, "Test connection", then "Save connection".

Switching replaces the data on that phone. Changes not yet synced would be lost, and the app warns you first.

## What the app does not do

- **No scanning.** There are no barcodes or QR codes. Tag numbers are written on items with a paint marker. Photos are proof only: the app does not read numbers from photos, you pick the type.
- **No first-aid stock.** The Safety list is copied through to the export unchanged. It is not tracked in the app.
- **No AEM drafting.** It does not write AEM requests or check the 92% spend rule. You can type an AEM reference on a purchase, that is all.
- It does not take loan requests from members, lend to other clubs, send Telegram alerts or draw charts.
