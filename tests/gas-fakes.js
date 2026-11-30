// In-memory fakes of the Apps Script services used by gas/*.js, plus loadGas().
// The sheet fake is deliberately strict: out-of-bounds or zero-size ranges throw like the real
// Sheets service, and cells that are not plain-text formatted ('@') get "converted" the way
// Sheets would (dates re-displayed, leading zeros dropped), so the tests notice a missing format.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// SpreadsheetApp
// ---------------------------------------------------------------------------

function sheetsConvert(v) {
  // What Sheets does to a typed value in an automatic-format cell.
  if (typeof v !== 'string') return v;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) return { date: `${Number(m[3])}/${Number(m[2])}/${m[1]}` };
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function display(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object' && v.date) return v.date;
  if (typeof v === 'string' && v.startsWith("'")) return v.slice(1);
  return String(v);
}

class FakeRange {
  constructor(sheet, r, c, nr, nc) {
    if (!(r >= 1 && c >= 1 && nr >= 1 && nc >= 1)) throw new Error(`Bad range ${r},${c},${nr},${nc}: rows and columns must be at least 1`);
    if (r + nr - 1 > sheet.maxRows || c + nc - 1 > sheet.maxCols) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    Object.assign(this, { sheet, r, c, nr, nc });
  }
  cells(fn) {
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) fn(this.r - 1 + i, this.c - 1 + j, i, j);
  }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) {
        const v = this.sheet.cell(this.r - 1 + i, this.c - 1 + j);
        row.push(v && typeof v === 'object' ? new Date(v.date) : v === undefined ? '' : v);
      }
      out.push(row);
    }
    return out;
  }
  getDisplayValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(display(this.sheet.cell(this.r - 1 + i, this.c - 1 + j)));
      out.push(row);
    }
    return out;
  }
  setValues(values) {
    if (!Array.isArray(values) || values.length !== this.nr) throw new Error(`setValues: expected ${this.nr} rows, got ${values && values.length}`);
    values.forEach((row) => {
      if (!Array.isArray(row) || row.length !== this.nc) throw new Error(`setValues: expected ${this.nc} columns, got ${row && row.length}`);
    });
    this.sheet.writes += 1;
    this.cells((ri, ci, i, j) => {
      const v = values[i][j];
      this.sheet.setCell(ri, ci, this.sheet.format(ri, ci) === '@' ? v : sheetsConvert(v));
    });
    return this;
  }
  setValue(v) {
    return this.setValues([[v]]);
  }
  clearContent() {
    this.sheet.writes += 1;
    this.cells((ri, ci) => this.sheet.setCell(ri, ci, ''));
    return this;
  }
  setNumberFormat(fmt) {
    this.sheet.writes += 1;
    this.cells((ri, ci) => { this.sheet.formats[`${ri},${ci}`] = fmt; });
    return this;
  }
  setFontWeight(w) {
    this.cells((ri, ci) => { this.sheet.bold[`${ri},${ci}`] = w; });
    return this;
  }
  // Formatting calls are recorded on the sheet (sheet.styles) so tests can check them.
  style(kind, value) {
    this.sheet.styles.push({ kind, value, r: this.r, c: this.c, nr: this.nr, nc: this.nc });
    return this;
  }
  setBackground(v) { return this.style('background', v); }
  setBorder(...args) { return this.style('border', args); }
  setVerticalAlignment(v) { return this.style('vertical', v); }
  setHorizontalAlignment(v) { return this.style('horizontal', v); }
  setWrap(v) { return this.style('wrap', v); }
  merge() {
    if (this.nr === 1 && this.nc === 1) throw new Error('merge: a single cell cannot be merged');
    this.sheet.merges.push({ r: this.r, c: this.c, nr: this.nr, nc: this.nc });
    return this;
  }
  insertCheckboxes() {
    this.cells((ri, ci) => {
      const v = this.sheet.cell(ri, ci);
      if (v !== undefined && v !== '' && typeof v !== 'boolean') throw new Error('insertCheckboxes over a non-boolean cell: ' + v);
      this.sheet.checkboxes[`${ri},${ci}`] = true;
      this.sheet.setCell(ri, ci, false); // like Sheets: every cell becomes an unticked box
    });
    return this;
  }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
}

class FakeSheet {
  constructor(name) {
    this.name = name;
    this.grid = [];
    this.formats = {};
    this.bold = {};
    this.maxRows = 1000;
    this.maxCols = 26;
    this.frozenRows = 0;
    this.writes = 0;
    this.styles = [];
    this.merges = [];
    this.checkboxes = {};
    this.columnWidths = {};
  }
  cell(r, c) { return this.grid[r] ? this.grid[r][c] : undefined; }
  setCell(r, c, v) {
    while (this.grid.length <= r) this.grid.push([]);
    this.grid[r][c] = v;
  }
  format(r, c) { return this.formats[`${r},${c}`] || ''; }
  getName() { return this.name; }
  getLastRow() {
    for (let r = this.grid.length - 1; r >= 0; r--) {
      if ((this.grid[r] || []).some((v) => display(v) !== '')) return r + 1;
    }
    return 0;
  }
  getLastColumn() {
    let max = 0;
    this.grid.forEach((row) => (row || []).forEach((v, c) => { if (display(v) !== '') max = Math.max(max, c + 1); }));
    return max;
  }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  insertRowsAfter(after, n) {
    if (after > this.maxRows) throw new Error('insertRowsAfter: row out of range');
    this.maxRows += n;
    return this;
  }
  insertColumnsAfter(after, n) {
    this.maxCols += n;
    return this;
  }
  getRange(r, c, nr = 1, nc = 1) { return new FakeRange(this, r, c, nr, nc); }
  getDataRange() {
    return new FakeRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
  }
  setFrozenRows(n) { this.frozenRows = n; return this; }
  setColumnWidth(col, px) { this.columnWidths[col] = px; return this; }
  getFrozenRows() { return this.frozenRows; }
  // Test helpers (not Apps Script API)
  rows() { return this.getDataRange().getDisplayValues(); }
}

class FakeSpreadsheet {
  constructor(name = '') {
    this.sheets = [];
    this.toasts = [];
    this.name = name;
    this.id = 'ss-' + randomUUID();
  }
  getId() { return this.id; }
  getName() { return this.name; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; }
  getSheetByName(name) { return this.sheets.find((s) => s.name === name) || null; }
  getSheets() { return this.sheets.slice(); }
  insertSheet(name, index) {
    if (this.getSheetByName(name)) throw new Error(`A sheet with the name "${name}" already exists.`);
    const s = new FakeSheet(name);
    if (index === undefined) this.sheets.push(s);
    else this.sheets.splice(index, 0, s);
    return s;
  }
  deleteSheet(sheet) {
    if (this.sheets.length === 1) throw new Error('You cannot remove all the sheets in a document.');
    const i = this.sheets.indexOf(sheet);
    if (i === -1) throw new Error('deleteSheet: sheet not in this spreadsheet');
    this.sheets.splice(i, 1);
  }
  toast(msg, title) { this.toasts.push({ msg, title }); }
}

export function makeFakes(options = {}) {
  const ss = new FakeSpreadsheet();
  const ui = {
    alerts: [],
    menus: [],
    ButtonSet: { OK: 'OK' },
    alert(...args) { this.alerts.push(args); return 'OK'; },
    createMenu(name) {
      const menu = { name, items: [], addItem(label, fn) { this.items.push([label, fn]); return this; },
        addSeparator() { this.items.push(['---']); return this; }, addToUi() { ui.menus.push(this); } };
      return menu;
    }
  };
  const created = []; // spreadsheets made by SpreadsheetApp.create
  const SpreadsheetApp = {
    BorderStyle: { SOLID: 'SOLID' },
    create(name) {
      const c = new FakeSpreadsheet(name);
      c.insertSheet('Sheet1');
      created.push(c);
      // Like Drive: the new file sits in My Drive until moved.
      drive.files.push({
        id: c.id, name, folder: null, spreadsheet: c, trashed: false,
        getId() { return this.id; },
        getName() { return this.name; },
        moveTo(folder) { this.folder = folder; return this; }
      });
      return c;
    },
    getActive: () => ss,
    getActiveSpreadsheet: () => ss,
    getUi: () => {
      if (options.noUi) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.');
      return ui;
    }
  };

  const props = {};
  const PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (k) => (Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null),
      setProperty(k, v) { props[k] = String(v); return this; },
      deleteProperty(k) { delete props[k]; return this; }
    })
  };

  const lock = { canLock: true, held: false, released: 0, tries: [] };
  const LockService = {
    getScriptLock: () => ({
      tryLock(ms) { lock.tries.push(ms); if (lock.canLock) lock.held = true; return lock.canLock; },
      releaseLock() { lock.held = false; lock.released += 1; }
    })
  };

  function makeBlob(bytes, mime, name) {
    let n = name || '';
    return {
      getBytes: () => bytes.slice(),
      getDataAsString: () => Buffer.from(Array.from(bytes).map((b) => (b < 0 ? b + 256 : b))).toString('utf8'),
      getContentType: () => mime,
      getName: () => n,
      setName(x) { n = x; return this; }
    };
  }
  const Utilities = {
    getUuid: () => randomUUID(),
    base64Decode(s) {
      if (typeof s !== 'string' || !/^[A-Za-z0-9+/=\s]*$/.test(s)) throw new Error('Could not decode string.');
      return Array.from(Buffer.from(s, 'base64')).map((b) => (b > 127 ? b - 256 : b)); // signed like Java bytes
    },
    base64Encode(bytes) {
      return Buffer.from(Array.from(bytes).map((b) => (b < 0 ? b + 256 : b))).toString('base64');
    },
    newBlob: makeBlob
  };

  const drive = { folders: [], files: [] };
  function makeFile(blob, folder) {
    const f = {
      id: 'file-' + randomUUID(), folder, bytes: blob.getBytes(), mime: blob.getContentType(), name: blob.getName(), trashed: false,
      getId() { return this.id; },
      getName() { return this.name; },
      getBlob() { return makeBlob(this.bytes, this.mime, this.name); },
      setTrashed(t) { this.trashed = !!t; return this; },
      moveTo(to) { this.folder = to; return this; }
    };
    drive.files.push(f);
    return f;
  }
  function makeFolder(name) {
    const folder = {
      id: 'folder-' + randomUUID(), name,
      getId() { return this.id; },
      getName() { return this.name; },
      // createFile(blob) or createFile(name, content, mimeType)
      createFile(blobOrName, content, mime) {
        if (typeof blobOrName === 'string') {
          const bytes = Array.from(Buffer.from(String(content), 'utf8')).map((b) => (b > 127 ? b - 256 : b));
          return makeFile(makeBlob(bytes, mime || 'text/plain', blobOrName), this);
        }
        return makeFile(blobOrName, this);
      }
    };
    drive.folders.push(folder);
    return folder;
  }
  function iterator(list) {
    let i = 0;
    return { hasNext: () => i < list.length, next: () => list[i++] };
  }
  const DriveApp = {
    createFolder: makeFolder,
    getFolderById(id) {
      const f = drive.folders.find((x) => x.id === id);
      if (!f) throw new Error('No item with the given ID could be found.');
      return f;
    },
    getFoldersByName: (name) => iterator(drive.folders.filter((x) => x.name === name)),
    getFileById(id) {
      const f = drive.files.find((x) => x.id === id);
      if (!f) throw new Error('No item with the given ID could be found.');
      return f;
    }
  };

  const ContentService = {
    MimeType: { JSON: 'JSON', TEXT: 'TEXT' },
    createTextOutput: (text) => ({
      text, mime: 'TEXT',
      setMimeType(m) { this.mime = m; return this; },
      getContent() { return this.text; }
    })
  };

  const Session = { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) };
  const triggers = [];
  const ScriptApp = {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger(t) {
      const i = triggers.indexOf(t);
      if (i !== -1) triggers.splice(i, 1);
    },
    newTrigger(handler) {
      const spec = { handler };
      const builder = {
        timeBased() { spec.type = 'clock'; return builder; },
        everyDays(n) { spec.everyDays = n; return builder; },
        onMonthDay(d) { spec.onMonthDay = d; return builder; },
        atHour(h) { spec.atHour = h; return builder; },
        create() {
          const t = Object.assign({ id: 'trigger-' + randomUUID() }, spec, {
            getHandlerFunction() { return this.handler; },
            getUniqueId() { return this.id; }
          });
          triggers.push(t);
          return t;
        }
      };
      return builder;
    }
  };
  const mail = [];
  const MailApp = {
    sendEmail(a, subject, body) {
      if (a && typeof a === 'object') mail.push({ to: a.to, subject: a.subject, body: a.body });
      else mail.push({ to: a, subject, body });
    }
  };
  const Logger = { lines: [], log(x) { this.lines.push(String(x)); } };

  return {
    globals: { SpreadsheetApp, PropertiesService, LockService, Utilities, DriveApp, ContentService, Session, ScriptApp, MailApp, Logger },
    ss, ui, props, lock, drive, created, triggers, mail
  };
}

// Runs shared/domain.js (as Domain.js) and gas/*.js in one vm context, in gas-dist file order,
// with the fakes as globals. Returns { g: the context (gas globals), ...fakes }.
export function loadGas(options = {}) {
  const fakes = makeFakes(options);
  const context = vm.createContext(Object.assign({}, fakes.globals));
  const files = readdirSync(path.join(root, 'gas')).filter((f) => f.endsWith('.js'))
    .map((f) => ({ name: f, file: path.join(root, 'gas', f) }));
  files.push({ name: 'Domain.js', file: path.join(root, 'shared', 'domain.js') });
  files.sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const f of files) vm.runInContext(readFileSync(f.file, 'utf8'), context, { filename: f.name });
  return Object.assign({ g: context }, fakes);
}

// Calls doPost the way the web app does and parses the JSON reply.
export function post(env, body) {
  const out = env.g.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } });
  if (out.mime !== 'JSON') throw new Error('doPost must answer JSON, got ' + out.mime);
  return JSON.parse(out.text);
}

// Plain-object copy (vm-realm objects have foreign prototypes).
export function plain(x) {
  return JSON.parse(JSON.stringify(x));
}
