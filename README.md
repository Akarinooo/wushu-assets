# SMU Wushu Asset Tracker

A phone app for the SMU Wushu club to track its equipment: what is in the store, what is on loan, and what is missing, damaged or waiting for disposal. It works offline, saves to a Google Sheet the club owns, and makes the SSU asset list on demand.

The app is free to run: a web page hosted on GitHub Pages plus a Google Sheet with a small Apps Script. This public project contains no club data.

## Guides

- [docs/SETUP.md](docs/SETUP.md): set it up from zero (Google Sheet, GitHub Pages, phones).
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md): how to use the app.
- [docs/HANDOVER.md](docs/HANDOVER.md): passing it to the next Operations Director.
- [tools/README.md](tools/README.md): the 1 December tagging sheet and loading its results.
- [docs/SPEC.md](docs/SPEC.md): what it does, the SSU rules, the data model.

## For developers

- Run the tests: `npm test` (needs Node.js, no packages to install).
- Run the app locally: `python -m http.server 8080` from this folder, then open http://localhost:8080/app/
- Build the Apps Script files: `npm run gas` (writes `gas-dist/`).
- File index: [filemap.md](filemap.md).
