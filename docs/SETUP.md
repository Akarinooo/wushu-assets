# Setup guide

This guide takes you from nothing to a working app on your phone. You do not need to be a programmer. Allow about 45 minutes the first time.

You need:

- A personal Gmail account. **Do not use your SMU Google account:** SMU blocks public web apps, so "Who has access" only offers "Anyone within Singapore Management University" and the phone app cannot connect. Before starting, sign out of SMU in that browser or use a separate browser profile, so everything is created under the Gmail account.
- A GitHub account.
- A computer. The phone is only needed at the end.
- Optional: Node.js (a free program from nodejs.org). It saves some copying. Part A explains both ways.

The app has two halves:

- **The Google Sheet.** This is where the data lives. A small program called an Apps Script runs inside it. This guide calls it "the backend".
- **The phone app.** A web page stored on GitHub. It holds no data. Your phone keeps a copy of the data so it works without signal.

Do the parts in order: A, B, C, D. Part E is only for loading the 1 December results.

---

## A. The Google Sheet backend

### A1. Create the Sheet

1. Go to sheets.google.com and sign in.
2. Click "Blank spreadsheet".
3. Click the title at the top left and rename it to exactly: `SMU Wushu Assets DB`

### A2. Get the code files ready

The backend is made of 7 code files and 1 settings file. Pick one way.

**Way 1: with Node.js (easier).**

1. Download the project from GitHub (green "Code" button, then "Download ZIP") and unzip it. Or use the folder you already have.
2. Open a terminal in the project folder. On Windows, open the folder, click the address bar, type `cmd` and press Enter.
3. Type `npm run gas` and press Enter.
4. A folder called `gas-dist` appears. It holds `Domain.js`, `Api.js`, `Schema.js`, `Store.js`, `Export.js`, `Daily.js`, `Seed.js` and `appsscript.json`.

**Way 2: without Node.js.**

Open these files from the project folder in any text editor (Notepad is fine). You will copy from them in step A3.

- Everything inside the `gas` folder: `Api.js`, `Schema.js`, `Store.js`, `Export.js`, `Daily.js`, `Seed.js` and `appsscript.json`.
- `shared/domain.js`. In step A3 this one goes into a file called `Domain`.

(The `gas-dist` folder is not stored on GitHub, so a downloaded ZIP will not have it. Way 2 gives the same result.)

### A3. Paste the code into Apps Script

1. In your Sheet, click "Extensions" then "Apps Script". A new tab opens with a code editor.
2. There is one file called `Code.gs` with a short `myFunction`. Click it, select everything and delete it. Leave the file there for now. You will rename it.
3. Rename the project (top left, "Untitled project") to `SMU Wushu Assets`.
4. For each of the 7 code files, you need one file in the editor with the same name. Do this for `Domain`, `Api`, `Schema`, `Store`, `Export`, `Daily` and `Seed`:
   1. Click the "+" next to "Files" and choose "Script".
   2. Type the name without ".js" (for example `Domain`) and press Enter. The editor adds ".gs" by itself. That is fine.
   3. Open the matching file from `gas-dist` (or from the places in Way 2), select all, copy.
   4. Click in the editor, select all, paste.
5. Delete the leftover `Code.gs` (click the three dots next to it, then "Delete"). The order of files does not matter.
6. Replace the settings file:
   1. Click the gear icon "Project Settings" on the left.
   2. Tick "Show appsscript.json manifest file in editor".
   3. Go back to the "Editor". A file `appsscript.json` is now in the list.
   4. Open it, select all, and paste the contents of `appsscript.json` from `gas-dist` (or from the `gas` folder).
7. Press Ctrl+S (or click the save icon) to save.

### A4. Run "Set up"

1. Go back to the Sheet tab and reload the page (F5).
2. After a few seconds a new menu "Wushu Assets" appears next to "Help". If it does not, wait 10 seconds and reload again.
3. Click "Wushu Assets" then "Set up".
4. Google asks for permission. This is normal. Click "OK" or "Continue", then choose your Google account.
5. You will see "Google hasn't verified this app". This is expected. It appears because Google has not reviewed this script. That is normal for a script you run in your own Sheet. To go on:
   1. Click "Advanced" (small grey text at the bottom left).
   2. Click "Go to SMU Wushu Assets (unsafe)". The project name may differ.
   3. Read the list of what it wants to do: it works with your spreadsheets, your Drive files, sends email as you, and runs when you are not there. The script needs each of these (see "What each permission is for" below). Click "Allow".
6. If nothing seems to happen, click "Wushu Assets" then "Set up" again. The first run is sometimes used up by the permission screens.
7. A box appears: "Set up done". It lists what was created (tabs, settings, two Drive folders) and shows the **API key**: a long code like `3f9c2e1a-....`.
8. **Write the API key down now.** Copy it into a safe place, such as a password manager. You can see it again later with "Wushu Assets" then "Show API key".

Setup is safe to run again. It never deletes data.

What each permission is for:

| Permission | Why |
|---|---|
| See and edit your spreadsheets | Saving items, loans and stock checks in this Sheet. |
| See, edit, create and delete your Drive files | Photos and exports go in two folders it creates: "SMU Wushu Assets photos" and "SMU Wushu Assets exports". |
| Send email as you | The monthly reminder email, sent to you. |
| Connect to an external service / run when you are not present | The phone app talks to it, and the monthly email runs by itself. |

### A5. Deploy it so phones can reach it

"Deploy" makes the backend reachable from the internet at a web address (a URL).

1. In the Apps Script editor, click the blue "Deploy" button, then "New deployment".
2. Click the gear icon next to "Select type" and choose "Web app".
3. Description: type `v1`.
4. "Execute as": choose "Me" (your email).
5. "Who has access": choose "Anyone" (not "Anyone with Google account"). If you only see "Anyone within ..." you are in a school account: start again in a personal Gmail account. The web app URL must start with `https://script.google.com/macros/s/`; if it contains `/a/macros/<school domain>/`, it is the wrong account.
6. Click "Deploy". If Google asks you to authorise again, do it as in A4.
7. Copy the "Web app URL". It looks like `https://script.google.com/macros/s/AKfy.../exec`. Save it next to your API key.
8. Test it: paste the URL in a new browser tab. You should see "SMU Wushu Assets backend is running."

**What "Anyone" means.** Anyone who has the link can reach the backend's front door. That is needed because phones are not logged in to your Google account. But the backend does nothing unless the request carries the API key. **The API key is the lock.** So:

- Never share the key in a group chat that has outsiders, in an email to people who do not need it, or in a screenshot.
- Never put the key or the URL on GitHub or anywhere public.
- Share the URL and key only with the committee members who will use the app.
- If you think the key leaked, change it (HANDOVER.md, "Change the API key").

### A6. Changing the code later (redeploying)

If the code files are ever updated, paste the new version over the old files (as in A3) and save. Then update the live backend. Do not create a new deployment, or the web address changes and every phone must be changed.

1. Click "Deploy" then "Manage deployments".
2. Click the pencil icon on your deployment.
3. Under "Version", choose "New version".
4. Click "Deploy".

The URL stays the same.

---

## B. Monthly email

The backend can email you on the 1st of each month with things to check: items that need a tag soon, overdue loans and disposals waiting too long. It sends nothing in a month with nothing to report. It also deletes the details of borrowers 6 months after their last return.

1. In the Sheet, click "Wushu Assets" then "Install monthly email".
2. A box says "Monthly email on". It runs on the 1st of every month around 8 am Singapore time. (Developers: `installDailyTrigger` in the script switches it to every day.)

By default the email goes to your Google address. To send it to someone else, open the "Settings" tab in the Sheet and change the value next to `email_to`.

To test it now, click "Wushu Assets" then "Run check now". You only get an email if there is something to report.

---

## C. Put the phone app online (GitHub Pages)

The phone app is a set of web files in the `app` folder. GitHub shows them to the world for free. There is no data in them.

1. The project is pushed to GitHub (the person handing it to you does this). The project must be set to public for free Pages hosting. This is fine, because the project holds no data, only code.
2. On GitHub, open the project page and click "Settings" (top menu of the project, not your profile).
3. In the left list click "Pages".
4. Under "Build and deployment", set "Source" to "GitHub Actions".
5. Click the "Actions" tab at the top of the project. You should see "Deploy to GitHub Pages" running or finished. The first deploy takes about a minute. A green tick means it worked. If it has not started, click "Deploy to GitHub Pages" on the left, then "Run workflow".
6. Your app is now at:

   `https://<github-username>.github.io/wushu-assets/app/`

   Replace `<github-username>` with your GitHub username (all in lowercase). If the project has a different name, use that name instead of `wushu-assets`.
7. Open that link on your computer to check that it loads.

Each time the project's `main` branch is updated, GitHub publishes the new version again by itself.

---

## D. Install on each phone

Do this for each committee member who will use the app, while online (Wi-Fi or mobile data).

1. Open the link from step C in **Safari** (iPhone) or **Chrome** (Android). Other browsers may not install it properly.
2. Add it to the home screen:
   - iPhone: tap the Share button (square with an arrow), scroll, tap "Add to Home Screen", then "Add".
   - Android: tap the three dots, then "Add to Home screen" (or "Install app"), then confirm.
3. Close the browser. Open the app from the new home screen icon, **while still online**. Wait until the screen appears. This is what saves the app for offline use. Do it once, then it works without signal.
4. On the first screen "Set up":
   1. Type your name under "Your name". It is shown on every change you make.
   2. Tap "Connect to Google Sheet".
   3. Under "Backend address", paste the Web app URL from A5.
   4. Under "Backend key", paste the API key from A4.
   5. Tap "Test connection". Wait for "Connected" in green. If you see a red message, see the troubleshooting table below.
   6. Tap "Save".
5. The app now fetches the data. It may take a few seconds. The top right shows when it last synced.

To try the app without touching real data, tap "Try with demo data" on the "Set up" screen instead. It only uses sample items and sends nothing anywhere. You can switch later in "Settings".

Tip: send the URL and key to members in a private message, one at a time, and delete the message after.

---

## E. Loading the 1 December results

On 1 December the committee tags the store. The printed sheet is made with a tool, and the results are loaded into the Sheet afterwards. The full steps are in `tools/README.md`. In short:

1. Make the printed sheet and `seed.csv` / `safety.csv` with the tool (needs Python), as `tools/README.md` explains.
2. After tagging day, fill in `seed.csv` from the ticked paper sheet. Only change the columns `tools/README.md` lists.
3. In the Sheet: "File" then "Import" then "Upload" `seed.csv`. Import location "Insert new sheet(s)". **Untick "Convert text to numbers, dates, and formulas".** Click "Import data". Rename the new tab to `Seed`. (Fill in the results here if you have not already.)
4. Import `safety.csv` the same way, into the existing `SafetyStatic` tab: open it first, import location "Replace current sheet", untick "Convert text to numbers, dates, and formulas". Check the tab is still named `SafetyStatic`.
5. Click "Wushu Assets" then "Check seed". It writes any problems to a tab called "Seed issues".
6. Fix the rows listed in "Seed issues" (in the `Seed` tab), then run "Check seed" again. Repeat until it reports 0 errors. Warnings are worth reading but do not stop the load.
7. Click "Wushu Assets" then "Load seed". It fills the item list. **It only works once.** It refuses to run a second time, so check carefully first.
8. On each phone, tap the sync button at the top (or open "Settings" then "Sync now") to get the data.

Do "Set up" (part A4) before this. The import step needs the tabs to exist.

---

## F. Troubleshooting

| What you see | What it means | What to do |
|---|---|---|
| "Backend key is wrong. Check Settings." (red, or under "Test connection") | The key on the phone does not match the key in the Sheet. | In the Sheet, click "Wushu Assets" then "Show API key". On the phone open "Settings", paste the key again under "Backend key", tap "Test connection" then "Save connection". Check no extra spaces were copied. |
| Changes stuck at "waiting" (top right says "Offline", or "Waiting to sync" is above 0 in "Settings") | The phone has no signal, or the backend is busy. Nothing is lost. | Do nothing. The app sends the changes by itself when signal returns. Or open "Settings" and tap "Sync now". If it stays stuck with signal, check the address and key in "Settings". |
| "Export needs signal. Your changes are safe on this phone." | Exports are made online by the backend. | Move to where there is signal and tap "Create export" again. |
| "N changes could not be saved" (screen "Not saved") | The backend refused a change, for example a tag number that is already used. | Tap the message. Read the reason, fix it on the item and do it again, then tap "Dismiss". |
| The app looks old after a new version was published | The phone keeps the app for offline use and swaps it quietly. | While online, close the app fully and open it again. Do this twice. The second opening shows the new version. |
| Google says "Authorization required" after the code was changed | New code may need permission again. | In the Sheet click any "Wushu Assets" menu item, for example "Show API key", and allow it (as in A4, step 5). Then try again. |
| "Test connection" says it cannot connect | Wrong address, no signal, or the deployment is not set to "Anyone". | Check the address ends in `/exec`. Open it in a browser: you should see "SMU Wushu Assets backend is running." If not, redo A5. |
| The "Wushu Assets" menu is missing in the Sheet | The page loaded before the code was saved. | Reload the Sheet page. If still missing, check that the file `Schema` exists in Apps Script and was saved. |
| The Google Sheet opened from an export link says "You need access" | Exports are saved in the Drive of the person who owns the Sheet. | Open Drive, find the folder "SMU Wushu Assets exports", and share it with the people who need it. |
