# Handover checklist

For the outgoing Operations Director and the person taking over. Tick each box. Allow about an hour.

## 1. Move the Google Sheet and the Drive folders

The club's data is in one Google Sheet, "SMU Wushu Assets DB", and two Drive folders: "SMU Wushu Assets photos" and "SMU Wushu Assets exports". The backend program (the Apps Script) is inside the Sheet.

**Google only lets you transfer ownership between accounts of the same type.** A personal Gmail account can give to another personal Gmail account. A school or work account can usually only give to someone in the same organisation. If the two accounts are the same type, use Route A. Otherwise use Route B.

### Route A: transfer ownership

1. Open the Sheet. Click "Share". Add the new person as an editor.
2. Click "Share" again. Next to their name click the access drop-down and choose "Transfer ownership". Confirm. They get an email to accept.
3. Do the same for each of the two folders in Google Drive (right-click the folder, "Share", add them, then "Transfer ownership").
4. The new owner accepts all three.
5. The new owner opens the Sheet, then "Extensions" then "Apps Script", and checks the project is there.
6. The new owner clicks "Wushu Assets" then "Install monthly email". The timer belongs to the person who made it, so it must be set again. The old owner should open Apps Script, click the clock icon "Triggers" on the left, and delete the old timer.
7. The new owner redeploys: "Deploy", "Manage deployments", pencil icon, "Version: New version", "Deploy". Then check the "Web app URL" and the API key still work on a phone. If the URL changed, update every phone.

Transfers can be fiddly (the program may still run as the old owner). If anything fails, use Route B.

### Route B: the new owner makes a copy

This always works.

1. The old owner shares the Sheet with the new person ("Share", add as editor).
2. The new person opens it and clicks "File" then "Make a copy". Name it `SMU Wushu Assets DB`. The copy includes the Apps Script program and all the data.
3. In the copy click "Wushu Assets" then "Set up" and go through Google's permission screens (SETUP.md, step A4). This makes a new API key and two new Drive folders in the new owner's Drive.
4. In the copy, open Apps Script and make a new deployment (SETUP.md, step A5): "Deploy", "New deployment", "Web app", "Execute as: Me", "Who has access: Anyone". Copy the new "Web app URL".
5. Click "Wushu Assets" then "Install monthly email".
6. On **every phone**: open "Settings", paste the new address and the new key, tap "Test connection" then "Save connection".
7. When all phones work, the old owner archives the old deployment ("Deploy", "Manage deployments", archive) and deletes or archives the old Sheet, so nobody writes to it by mistake.

The copy keeps the items, loans and borrowers. But photos and old exports stay in the old owner's Drive folders, and photo links in the copy still point there. Before the old owner deletes anything, they should share those two folders with the new owner (or move the files across by hand).

## 2. Move the GitHub project

The phone app is hosted from a GitHub project. Choose one way.

- **Transfer the project.** On GitHub open the project, "Settings", scroll to "Danger Zone", "Transfer ownership", and enter the new owner's GitHub username. They accept by email. Then they check "Settings", "Pages", "Source" is "GitHub Actions". The app address becomes `https://<new-username>.github.io/wushu-assets/app/`, so phones must open the new link (SETUP.md, step D) and may need the connection entered again.
- **Fork it.** The new person opens the project on GitHub and clicks "Fork". In their copy they go to "Settings", "Pages" and set "Source" to "GitHub Actions". In the "Actions" tab they enable workflows if asked and run "Deploy to GitHub Pages". Their app address is `https://<new-username>.github.io/wushu-assets/app/`. The old owner may then delete their project.

Either way, install the app again on each phone from the new link.

## 3. Change the API key

Do this at every handover, so the old owner and old committee no longer have access.

1. In the Sheet click "Extensions" then "Apps Script".
2. Click the gear "Project Settings". Scroll to "Script Properties".
3. Delete the row `API_KEY`.
4. Back in the Sheet click "Wushu Assets" then "Set up". It makes a new key and shows it. Write it down.
5. On every phone open "Settings", paste the new key under "Backend key", tap "Test connection", then "Save connection".

Phones with the old key show "Backend key is wrong. Check Settings." until updated. Their changes are kept and sent once the key is fixed.

## 4. Check the monthly email address

1. Open the "Settings" tab in the Sheet.
2. Find the row `email_to`. Make sure it is the new Operations Director's address.
3. Click "Wushu Assets" then "Run check now" to test. An email is only sent when there is something to report.

## 5. PDPA reminder

- The Sheet holds borrowers' names and contacts. Share the Sheet only with committee members who need it, and remove people who have left.
- Borrower details are deleted automatically 6 months after the last return, by the monthly check (so within a month of the 6-month mark). That only runs while "Install monthly email" is on, so keep it on.
- Do not copy borrower names or contacts into chats, emails or the GitHub project.
- Export files list items, not borrowers.
- Old committee members should delete the app from their phones.

## 6. Where the guides are

In the GitHub project, linked from `README.md`:

- `docs/SETUP.md`: building it from zero.
- `docs/USER_GUIDE.md`: how to use the app.
- `docs/HANDOVER.md`: this checklist.
- `tools/README.md`: loading the 1 December results.
- `docs/SPEC.md`: what the app does and why (more technical).

## 7. SSU Operations Handover Form

1. Do a stock check first if the last one is old, so the list matches the store.
2. In the app tap "Export", then "Create export" (needs signal).
3. Open the new file and download or share its "Assets" tab.
4. Attach it to the SSU Operations Handover Form at "Club Asset List (Most Updated)".

## Final check

- [ ] New owner can open the Sheet and both folders.
- [ ] New API key works on the new owner's phone.
- [ ] All committee phones updated, or the app removed from phones that should lose access.
- [ ] Monthly email installed under the new owner, `email_to` correct.
- [ ] GitHub project and Pages under the new owner, app loads.
- [ ] Export made and attached to the handover form.
