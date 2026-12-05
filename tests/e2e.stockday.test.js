// End-to-end rehearsal of a stock check day: the phone works offline all day, then syncs to the
// Apps Script backend (gas/*.js + shared/domain.js on the in-memory fakes). Ops are built exactly as
// the screens build them (app/js/ui/stock.js, identify.js, extra.js, item.js, components.js) and the
// phone side follows app/js/state.js (dispatch, photo.remove shortcut, syncNow) using state-core.js.
//
// Baseline: a small synthetic list, or a real seed sheet CSV when WUSHU_SEED_CSV points at one
// (kept outside the repo, never copied in).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';
import { loadGas, post, plain } from './gas-fakes.js';
import { D } from './fixtures.js';

globalThis.Domain = D;
const core = await import('../app/js/state-core.js');

const CSV_PATH = process.env.WUSHU_SEED_CSV || '';
const P = 'SSU-WUSH';
const USER = 'Tester';
const CLIENT = 'wushu-assets/0.1.0';
const COLS = ['row_kind', 'type_name', 'section', 'unit', 'tag', 'loanability', 'price_text', 'first_inventory',
  'storage', 'purpose', 'old_remark', 'result', 'condition', 'parts_missing', 'notes', 'disposal_date',
  'disposal_reason', 'count'];
// Pending-disposal rows of the old form that are treated as reserved numbers (not on the list).
const EXTRA_RESERVED = ['18-053', '18-054', '18-055', '18-056', '24-007', '24-008', '24-011', '24-012', '24-016',
  '18-009', '18-010', '18-011', '18-012', '24-014'].map((s) => `${P}-${s}`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const nowIso = () => new Date().toISOString();
const fmtDate = (v) => { const d = D.sgDate(v); return Number(d.slice(8, 10)) + ' ' + MONTHS[Number(d.slice(5, 7)) - 1]; };
const today = () => D.sgDate(nowIso());
const up = (t) => String(t || '').toUpperCase();
const ITEM_PHOTO_CAPTION = () => 'Stock check ' + fmtDate(nowIso()); // stock.js evidenceCaption(), identify.js

// ---------------------------------------------------------------------------
// Baseline
// ---------------------------------------------------------------------------

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ''));
}

function seedRow(o) {
  return COLS.map((c) => (o[c] === undefined ? '' : String(o[c])));
}

// -> {source, rows (Seed tab rows without header)}
function baselineRows() {
  if (CSV_PATH && existsSync(CSV_PATH)) {
    const [head, ...body] = parseCsv(readFileSync(CSV_PATH, 'utf8').replace(/^\uFEFF/, ''));
    const idx = head.map((h) => h.trim().toLowerCase());
    const out = [];
    body.forEach((r) => {
      const o = {};
      COLS.forEach((c) => { o[c] = r[idx.indexOf(c)] || ''; });
      const kind = o.row_kind.trim().toLowerCase();
      const tag = up(o.tag.trim());
      if (kind === 'listed' || kind === 'disposed' || kind === 'reserved') out.push(seedRow(o));
      else if (kind === 'pending_disposal') {
        if (EXTRA_RESERVED.includes(tag)) out.push(seedRow({ row_kind: 'reserved', tag }));
        else out.push(seedRow(o)); // still on the list, kept apart (18-036)
      }
      // found_not_listed rows are left out: tomorrow's NEW items start at NEW-01.
    });
    return { source: 'csv', rows: out };
  }
  // Synthetic list: same shape, tags only.
  const rows = [];
  const L = (type_name, section, unit, tags, extra = {}) => tags.forEach((t) => rows.push(seedRow(Object.assign({
    row_kind: 'listed', type_name, section, unit, tag: `${P}-${t}`, loanability: 'No', price_text: '$70',
    first_inventory: '2018-03-28', storage: 'Store', purpose: 'Training', result: 'found' }, extra))));
  L('Broadsword (Dao)', 'weapons', 'piece', ['18-001', '18-002', '18-003', '18-004', '18-005', '18-006', '18-007', '18-008']);
  L('Southern Broadsword (Nan Dao)', 'weapons', 'piece', ['18-046', '18-047']);
  L('Sword (Jian)', 'weapons', 'piece', ['18-018', '18-019', '18-020', '18-029', '18-030', '18-031']);
  L('Staff (Gun)', 'weapons', 'piece', ['18-032', '18-033']);
  rows.push(seedRow({ row_kind: 'pending_disposal', type_name: 'Staff (Gun)', section: 'weapons', unit: 'piece',
    tag: `${P}-18-036`, price_text: '$30', first_inventory: '2018-03-28', result: 'here' }));
  L('Double Sword (Shuang Jian)', 'weapons', 'pair', ['19-001', '19-002', '19-003']);
  L('Plain Red Competition Attire', 'costumes', 'set', ['19-010', '19-011', '19-012', '19-013', '19-014']);
  L('White/Gold Competition Attire', 'costumes', 'set', ['24-001', '24-002', '24-003']);
  L('Carpet', 'equipment', 'piece', ['25-001', '25-002']);
  rows.push(seedRow({ row_kind: 'disposed', type_name: 'Gui Ding Broadsword (Gui Ding Dao)', section: 'weapons', unit: 'piece',
    tag: `${P}-18-013`, first_inventory: '2018-03-28', disposal_date: '2024-07-02', disposal_reason: 'Chipped blade' }));
  rows.push(seedRow({ row_kind: 'disposed', type_name: 'Broadsword (Dao)', section: 'weapons', unit: 'piece',
    tag: `${P}-18-014`, first_inventory: '2018-03-28', disposal_date: '2024-07-02', disposal_reason: 'Bent' }));
  ['18-043', '18-048', '18-049', '18-053', '24-007'].forEach((t) => rows.push(seedRow({ row_kind: 'reserved', tag: `${P}-${t}` })));
  return { source: 'synthetic', rows };
}

// One seeded server. Every test env is a copy of it, so type ids and timestamps match across runs.
let BASE = null;
function baseEnv() {
  if (BASE) return BASE;
  const env = loadGas({ noUi: true });
  env.g.setup();
  const { source, rows } = baselineRows();
  const sheet = env.ss.insertSheet('Seed');
  const all = [COLS].concat(rows);
  const range = sheet.getRange(1, 1, all.length, COLS.length);
  range.setNumberFormat('@');
  range.setValues(all);
  const res = plain(env.g.loadSeed());
  assert.equal(res.ok, true, 'seed load: ' + (res.reason || res.message));
  BASE = { env, source, counts: res.counts };
  return BASE;
}

function cloneEnv() {
  const base = baseEnv().env;
  const env = loadGas({ noUi: true });
  env.g.setup();
  for (const s of base.ss.sheets) {
    const t = env.ss.getSheetByName(s.name) || env.ss.insertSheet(s.name);
    t.grid = structuredClone(s.grid);
    t.formats = Object.assign({}, s.formats);
    t.maxRows = s.maxRows;
    t.maxCols = s.maxCols;
  }
  env.key = env.props.API_KEY;
  return env;
}

// ---------------------------------------------------------------------------
// Phone (app/js/state.js on top of state-core.js) and transport
// ---------------------------------------------------------------------------

function jpegBase64(bytes) {
  const body = randomBytes(Math.max(0, bytes - 6));
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), body, Buffer.from([0xff, 0xd9])]).toString('base64');
}

// Transport over doPost, like transport.js send(). hooks.before/after(body, n) may throw (network failure).
function makeTransport(env, hooks = {}) {
  const stats = { requests: 0, bodies: [], maxBody: 0, maxPhotoBody: 0, totalBytes: 0, responses: [], offline: false };
  const send = async (body) => {
    if (stats.offline) { const e = new Error('No connection.'); e.offline = true; throw e; }
    const full = Object.assign({ key: env.key, client: CLIENT }, body);
    const text = JSON.stringify(full);
    stats.requests += 1;
    const n = stats.requests;
    const bytes = Buffer.byteLength(text, 'utf8');
    stats.totalBytes += bytes;
    stats.maxBody = Math.max(stats.maxBody, bytes);
    if (body.ops && body.ops.some((o) => o.op === 'photo.add')) stats.maxPhotoBody = Math.max(stats.maxPhotoBody, bytes);
    stats.bodies.push({ n, bytes, body: full });
    if (hooks.before) await hooks.before(full, n);
    if (hooks.delay) await new Promise((r) => setTimeout(r, hooks.delay));
    const res = post(env, text);
    stats.maxResponse = Math.max(stats.maxResponse || 0, Buffer.byteLength(JSON.stringify(res), 'utf8'));
    stats.responses.push(res);
    if (hooks.after) await hooks.after(full, n, res);
    return res;
  };
  send.stats = stats;
  return send;
}

class Phone {
  constructor(send) {
    this.send = send;
    this.server = null;
    this.outbox = []; // [{seq, op}]
    this.seq = 0;
    this.blobs = new Map(); // photo_id -> base64 (IndexedDB 'photos')
    this.uploaded = new Set();
    this.problems = [];
    this.syncing = false;
    this.again = false;
    this.failures = [];
  }

  clone(send) {
    const p = new Phone(send);
    p.server = structuredClone(this.server);
    p.outbox = structuredClone(this.outbox);
    p.seq = this.seq;
    p.blobs = new Map(this.blobs);
    return p;
  }

  local() {
    return core.deriveLocal(this.server, this.outbox.map((r) => r.op), nowIso());
  }

  get snap() {
    return this.local().snapshot;
  }

  // state.js dispatch(): validate against the local snapshot, then queue.
  dispatch(opName, data, { photoB64 } = {}) {
    const at = nowIso();
    const op = { op_id: randomUUID(), at, by: USER, op: opName, data: structuredClone(data) };
    const v = D.validateOp(this.snap, op, at);
    if (!v.ok) return { ok: false, reason: v.reason, warning: '' };
    if (opName === 'photo.add') {
      if (!photoB64) return { ok: false, reason: 'Take a photo first.', warning: '' };
      this.blobs.set(op.data.photo.photo_id, photoB64);
    }
    if (opName === 'photo.remove') {
      const id = op.data.photo_id;
      const pendingAdd = this.outbox.find((r) => r.op.op === 'photo.add' && r.op.data.photo.photo_id === id);
      const pendingMove = this.outbox.some((r) => r.op.op === 'photo.move' && r.op.data.photo_id === id);
      if (!pendingAdd) {
        this.blobs.delete(id);
      } else if (pendingMove) {
        // keep the add and the move; the remove is queued after them
      } else if (!this.syncing) {
        this.outbox = this.outbox.filter((r) => r !== pendingAdd);
        this.blobs.delete(id);
        return { ok: true, reason: '', warning: '', op: null, shortcut: true };
      }
    }
    this.seq += 1;
    this.outbox.push({ seq: this.seq, op });
    return { ok: true, reason: '', warning: v.warning || '', op };
  }

  withPhoto(op) {
    if (op.op !== 'photo.add') return op;
    const b64 = this.blobs.get(op.data.photo.photo_id);
    if (!b64) return op;
    return Object.assign({}, op, { data: Object.assign({}, op.data, { jpeg_base64: b64 }) });
  }

  // state.js syncNow(): pull when the outbox is empty, else send planBatches in order.
  async syncNow() {
    if (this.syncing) { this.again = true; return { skipped: true }; }
    this.syncing = true;
    this.again = false;
    let failed = false;
    try {
      if (this.outbox.length === 0) {
        const res = await this.send({ action: 'pull' });
        if (!res || !res.ok) { failed = true; this.failures.push(res); return { failed }; }
        this.server = res.snapshot;
      } else {
        const batches = core.planBatches(this.outbox.map((r) => r.op));
        for (const batch of batches) {
          const ops = batch.map((o) => this.withPhoto(o));
          const res = await this.send({ action: 'sync', ops });
          if (!res || !res.ok) { failed = true; this.failures.push(res); return { failed }; }
          const { remove, problems, retry } = core.processResults(batch, res.results);
          const problemIds = new Set(problems.map((p) => p.op.op_id));
          problems.forEach((p) => this.problems.push(p));
          const removeSet = new Set(remove);
          for (const rec of this.outbox.filter((r) => removeSet.has(r.op.op_id))) {
            if (rec.op.op === 'photo.remove') this.blobs.delete(rec.op.data.photo_id);
            if (rec.op.op === 'photo.add' && !problemIds.has(rec.op.op_id)) this.uploaded.add(rec.op.data.photo.photo_id);
          }
          this.outbox = this.outbox.filter((r) => !removeSet.has(r.op.op_id));
          if (res.snapshot) this.server = res.snapshot;
          if (retry.length) { failed = true; this.failures.push({ retry: retry.map((x) => x.reason) }); return { failed }; }
        }
      }
    } catch (err) {
      failed = true;
      this.failures.push({ thrown: err.message });
    } finally {
      this.syncing = false;
      if (this.again && !failed) { this.again = false; await this.syncNow(); }
    }
    return { failed };
  }

  // Retries with backoff collapse to immediate retries here. -> number of attempts.
  async syncUntilEmpty(max = 30) {
    for (let i = 1; i <= max; i++) {
      await this.syncNow();
      if (this.outbox.length === 0) return i;
    }
    throw new Error('outbox not empty after ' + max + ' attempts');
  }
}

// One UI action: must be locally valid and must re-apply cleanly on the local snapshot.
function ui(phone, opName, data, extra) {
  const r = phone.dispatch(opName, data, extra);
  assert.equal(r.ok, true, `${opName} rejected locally: ${r.reason} ${JSON.stringify(data)}`);
  const { failed } = phone.local();
  assert.deepEqual(failed.map((f) => f.reason), [], 'outbox replays cleanly after ' + opName);
  return r;
}

// components.js savePhoto()
function savePhoto(phone, tag, kind, caption, b64) {
  const photo = { photo_id: randomUUID(), tag, kind, caption: caption || '', taken_at: nowIso(), by: USER, drive_file_id: '' };
  ui(phone, 'photo.add', { photo }, { photoB64: b64 });
  return photo.photo_id;
}

// ---------------------------------------------------------------------------
// The day
// ---------------------------------------------------------------------------

const SMALL = () => jpegBase64(600);
const BIG_B64 = jpegBase64(187500); // about 250 KB of base64, a realistic 1280 px phone photo

async function stockDay(phone, real) {
  const x = { photos: [], loose: [], bigPhotos: [], ticked: new Set() };
  const callsBefore = phone.send.stats.requests;
  phone.send.stats.offline = true; // offline from here on: nothing may reach the server

  // 2. stock.start (stock.js)
  const checkId = randomUUID();
  ui(phone, 'stock.start', { check: { check_id: checkId, started_at: nowIso(), by: USER } });
  x.checkId = checkId;
  const cur = () => (phone.snap.stockChecks || []).find((c) => !c.finished_at);
  assert.equal(cur().check_id, checkId);

  // 3. Identify by photo, all Broadswords (identify.js step3Check, photo taken first)
  const dao = phone.snap.types.find((t) => t.name === 'Broadsword (Dao)');
  assert.ok(dao, 'Broadsword (Dao) type');
  const daoTags = [];
  for (let i = 0; i < 8; i++) {
    const tag = D.nextUnticked(phone.snap, checkId, dao.type_id);
    daoTags.push(tag);
    ui(phone, 'stock.mark', { check_id: checkId, tag, kind: 'listed', note: '' });
    x.photos.push(savePhoto(phone, tag, 'evidence', ITEM_PHOTO_CAPTION(), SMALL()));
    x.ticked.add(tag);
  }
  assert.deepEqual(daoTags, ['001', '002', '003', '004', '005', '006', '007', '008'].map((n) => `${P}-18-${n}`));
  assert.equal(D.nextUnticked(phone.snap, checkId, dao.type_id), null);
  x.daoPhoto = x.photos[0];

  // 4. Tick the rest with photo-on-tick (stock.js tick(): mark first, camera resolves after)
  const others = phone.snap.items.filter((i) => i.location !== 'disposed' && !D.parseTag(i.tag).isTemp && i.type_id !== dao.type_id)
    .sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const leave = Math.min(10, Math.max(3, others.length - 70));
  const leaveSet = new Set();
  // Keep one Southern Broadsword slot unticked, as in the real count-only check (step 13 moves a Dao tick onto it).
  if (others.some((i) => i.tag === `${P}-18-047`)) leaveSet.add(`${P}-18-047`);
  for (let i = 3; leaveSet.size < leave; i += 7) leaveSet.add(others[i % others.length].tag);
  const toTick = others.filter((i) => !leaveSet.has(i.tag));
  if (real) assert.equal(toTick.length, 70, '70 more items ticked');
  toTick.forEach((item, n) => {
    if (n % 2 === 0) {
      // "Something not on the list" > "Yes" > type the number: it is on the list, so Save ticks it.
      const typed = D.shortTag(item.tag).replace('-', '');
      const norm = D.normalizeTag(typed, phone.snap.settings);
      assert.equal(norm.ok && norm.tag, item.tag);
    }
    ui(phone, 'stock.mark', { check_id: checkId, tag: item.tag, kind: 'listed', note: '' });
    const big = n === 10 || n === Math.min(40, toTick.length - 2);
    const id = savePhoto(phone, item.tag, 'evidence', ITEM_PHOTO_CAPTION(), big ? BIG_B64 : SMALL());
    x.photos.push(id);
    if (big) x.bigPhotos.push(id);
    x.ticked.add(item.tag);
  });
  x.unticked = [...leaveSet].sort();

  // 5. Untick one (stock.js untick) and tick it again (another photo, photo-on-tick is on)
  const again = toTick[5].tag;
  ui(phone, 'stock.mark', { check_id: checkId, tag: again, kind: 'listed', note: '', unmark: true });
  assert.equal(D.reconcileStockCheck(phone.snap, checkId).found.includes(again), false);
  ui(phone, 'stock.mark', { check_id: checkId, tag: again, kind: 'listed', note: '' });
  x.photos.push(savePhoto(phone, again, 'evidence', ITEM_PHOTO_CAPTION(), SMALL()));
  x.retick = again;

  // 6. Not on the list > "Add as new item" (extra.js)
  const newTag = D.nextTempId(phone.snap);
  assert.equal(newTag, 'NEW-01');
  ui(phone, 'item.create', { item: { tag: newTag, type_id: dao.type_id, location: 'store', condition: 'ok',
    received_date: today(), notes: 'found in blue bag', created_at: nowIso() } });
  x.photos.push(savePhoto(phone, newTag, 'evidence', 'Not on the list ' + fmtDate(nowIso()), SMALL()));
  ui(phone, 'stock.mark', { check_id: checkId, tag: newTag, kind: 'listed', note: '' });
  ui(phone, 'stock.mark', { check_id: checkId, tag: newTag, kind: 'unmarked', note: newTag });
  x.ticked.add(newTag);
  x.newTag = newTag;

  // 7. Old item from the 2026 disposal form > "Just note it" (extra.js, preset=old), twice
  const gui = phone.snap.types.find((t) => t.name === 'Gui Ding Broadsword (Gui Ding Dao)') || dao;
  x.notes = [];
  [['ok', ''], ['damaged', 'Damaged']].forEach(([cond, word]) => {
    const what = [gui.name, cond === 'damaged' ? word : '', 'On 2026 disposal form'].filter(Boolean).join(': ');
    ui(phone, 'stock.mark', { check_id: checkId, tag: '', kind: 'unmarked', note: what });
    const id = savePhoto(phone, '', 'evidence', 'Not on list: ' + what, SMALL());
    x.photos.push(id);
    x.loose.push(id);
    x.notes.push(what);
  });
  assert.equal(x.notes[0], 'Gui Ding Broadsword (Gui Ding Dao): On 2026 disposal form');

  // 8. "It already has a number" (stock.js numberStep, not on the list)
  const n = D.normalizeTag('18099', phone.snap.settings);
  assert.ok(n.ok);
  assert.equal(phone.snap.items.some((i) => up(i.tag) === n.tag), false);
  ui(phone, 'stock.mark', { check_id: checkId, tag: n.tag, kind: 'unlisted', note: 'spear, red tassel' });
  x.unlisted = n.tag;

  // 9. Report damage (item.js) and parts missing on a costume
  const types = Object.fromEntries(phone.snap.types.map((t) => [t.type_id, t]));
  const dmg = toTick.find((i) => types[i.type_id].section === 'weapons' && i.condition === 'ok' && i.tag !== again);
  const line = fmtDate(nowIso()) + ': ' + 'Damaged: tip bent';
  ui(phone, 'item.update', { tag: dmg.tag, changes: { condition: 'damaged', notes: dmg.notes ? dmg.notes + '\n' + line : line } });
  x.damaged = { tag: dmg.tag, notes: dmg.notes ? dmg.notes + '\n' + line : line };
  const costume = toTick.find((i) => types[i.type_id].section === 'costumes' && ['set', 'pair'].includes(types[i.type_id].unit));
  ui(phone, 'item.update', { tag: costume.tag, changes: { parts_missing: 'belt' } });
  x.parts = costume.tag;

  // 10. Add a photo, then remove it before syncing: the queued add is dropped, nothing is sent.
  const before = phone.outbox.length;
  const tmp = savePhoto(phone, dmg.tag, 'condition', '', SMALL());
  const rm = ui(phone, 'photo.remove', { photo_id: tmp, at: nowIso() });
  assert.equal(rm.shortcut, true);
  assert.equal(phone.outbox.length, before, 'add and remove both gone');
  assert.equal(phone.blobs.has(tmp), false, 'local photo dropped');
  assert.equal(phone.snap.photos.some((p) => p.photo_id === tmp), false);
  x.dropped = tmp;

  // 11. stock.finish
  ui(phone, 'stock.finish', { check_id: checkId, finished_at: nowIso() });
  assert.equal(cur(), undefined);

  assert.equal(phone.send.stats.requests, callsBefore, 'nothing was sent while offline');
  x.recon = plain(D.reconcileStockCheck(phone.snap, checkId));
  x.opIds = phone.outbox.map((r) => r.op.op_id);
  x.opCount = phone.outbox.length;
  x.photoOps = phone.outbox.filter((r) => r.op.op === 'photo.add').length;
  phone.send.stats.offline = false;
  return x;
}

// ---------------------------------------------------------------------------
// Sheet helpers
// ---------------------------------------------------------------------------

function snapOf(env) {
  return plain(env.g.readSnapshot());
}

function logRows(env) {
  const [header, ...rows] = env.ss.getSheetByName('Log').rows();
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

function photoFiles(env) {
  return env.drive.files.filter((f) => f.folder && f.folder.id === env.props.PHOTO_FOLDER_ID);
}

// Everything in the Sheet, with Drive file ids (random per run) blanked.
function sheetState(env) {
  const s = snapOf(env);
  delete s.exports;
  return JSON.stringify({ s, log: logRows(env) }).replace(/file-[0-9a-f-]{36}/g, 'FILE');
}

function allResults(stats) {
  return stats.responses.flatMap((r) => r.results || []);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('stock check day: offline all day, one sync, after-check, export', async (t) => {
  const base = baseEnv();
  const real = base.source === 'csv';
  t.diagnostic(`baseline: ${base.source} ${JSON.stringify(base.counts)}`);

  const env = cloneEnv();
  const send = makeTransport(env);
  const phone = new Phone(send);

  // 1. pull
  await phone.syncNow();
  const live = phone.snap.items.filter((i) => i.location !== 'disposed');
  assert.ok(live.every((i) => D.itemStatus(phone.snap, i, nowIso()).location === 'store'));
  if (real) {
    assert.equal(live.length, 88, '88 items in store');
    assert.equal(phone.snap.types.length, 33, '33 types');
    assert.equal(phone.snap.items.length - live.length, 17, '17 past disposals');
    assert.equal(phone.snap.settings.reserved_tags.length, 17, '3 + 14 reserved numbers');
  }

  // Offline day
  const x = await stockDay(phone, real);
  const firstPhone = phone.clone(null); // the outbox as it stood before syncing, for the replays

  // 12. Sync everything
  const reqBefore = send.stats.requests;
  const attempts = await phone.syncUntilEmpty();
  const requests = send.stats.requests - reqBefore;
  const results = allResults(send.stats);
  t.diagnostic(`ops ${x.opCount} (photos ${x.photoOps}, other ${x.opCount - x.photoOps}); requests ${requests}; ` +
    `largest body ${send.stats.maxBody} B; largest photo body ${send.stats.maxPhotoBody} B; total sent ${send.stats.totalBytes} B; ` +
    `largest response ${send.stats.maxResponse} B`);
  t.diagnostic(`estimated sync time at 1-3 s per request: ${requests}-${requests * 3} s`);

  // Results
  assert.equal(attempts, 1);
  assert.equal(results.length, x.opCount);
  assert.deepEqual(results.filter((r) => !r.ok), [], 'every op accepted');
  assert.ok(results.every((r) => r.duplicate === false));
  assert.deepEqual(phone.problems, []);
  assert.equal(phone.outbox.length, 0);
  assert.equal(requests, core.planBatches(firstPhone.outbox.map((r) => r.op)).length);
  assert.ok(send.stats.maxPhotoBody < 1024 * 1024, 'photo request under 1 MB');
  assert.ok(send.stats.maxPhotoBody > 250000, 'the big photo went through');
  if (real) {
    assert.equal(x.photoOps, 8 + 70 + 1 + 1 + 2);
    assert.ok(x.opCount - x.photoOps >= 90);
  }

  // Sheet tabs
  const s = snapOf(env);
  assert.equal(s.stockChecks.length, 1);
  assert.notEqual(s.stockChecks[0].finished_at, '');
  const scans = s.stockScans.filter((r) => r.check_id === x.checkId);
  const listed = scans.filter((r) => r.kind === 'listed').map((r) => r.tag);
  assert.equal(new Set(listed).size, listed.length, 'each tick once');
  assert.deepEqual(new Set(listed), x.ticked);
  assert.equal(listed.filter((t2) => t2 === x.retick).length, 1, 'untick then tick = one row');
  x.unticked.forEach((tag) => assert.ok(!listed.includes(tag)));
  const unmarked = scans.filter((r) => r.kind === 'unmarked');
  assert.deepEqual(unmarked.map((r) => [r.tag, r.note]), [[x.newTag, x.newTag], ['', x.notes[0]], ['', x.notes[1]]]);
  assert.deepEqual(scans.filter((r) => r.kind === 'unlisted').map((r) => [r.tag, r.note]), [[x.unlisted, 'spear, red tassel']]);
  assert.ok(scans.every((r) => r.by === USER));

  const files = photoFiles(env);
  assert.deepEqual(new Set(s.photos.map((p) => p.photo_id)), new Set(x.photos));
  assert.equal(s.photos.some((p) => p.photo_id === x.dropped), false);
  assert.equal(files.length, x.photos.length, 'one Drive file per photo, no extras');
  s.photos.forEach((p) => {
    assert.match(p.drive_file_id, /^file-/);
    const f = files.find((ff) => ff.id === p.drive_file_id);
    assert.ok(f && !f.trashed, 'file in the photos folder');
    assert.equal(Buffer.from(f.bytes.map((b) => (b < 0 ? b + 256 : b))).toString('base64'), firstPhone.blobs.get(p.photo_id));
  });
  assert.deepEqual(s.photos.filter((p) => p.tag === '').map((p) => p.photo_id).sort(), x.loose.slice().sort());
  s.photos.filter((p) => p.tag === '').forEach((p) => assert.match(p.caption, /^Not on list: /));
  const big = post(env, { key: env.key, action: 'photo', photo_id: x.bigPhotos[0] });
  assert.equal(big.ok, true);
  assert.equal(big.photo.base64, BIG_B64, '250 KB photo comes back intact');

  const item = (tag) => s.items.find((i) => up(i.tag) === up(tag));
  assert.equal(item(x.damaged.tag).condition, 'damaged');
  assert.equal(item(x.damaged.tag).notes, x.damaged.notes);
  assert.equal(item(x.parts).parts_missing, 'belt');
  assert.equal(item(x.newTag).location, 'store');
  assert.equal(item(x.newTag).updated_by, USER);

  // Same reconcile on the server as on the phone before syncing
  assert.deepEqual(plain(env.g.Domain.reconcileStockCheck(s, x.checkId)), x.recon);
  assert.deepEqual(x.recon.possiblyMissing, x.unticked);

  // Log: one row per op_id, no photo bytes
  const log = logRows(env);
  const ids = log.map((r) => r.op_id);
  assert.equal(new Set(ids).size, ids.length, 'one Log row per op_id');
  assert.deepEqual(new Set(ids.filter((id) => !id.startsWith('seed-load-'))), new Set(x.opIds));
  assert.equal(ids.filter((id) => id.startsWith('seed-load-')).length, 1);
  const logText = JSON.stringify(log);
  assert.ok(!logText.includes('jpeg_base64'));
  assert.ok(!logText.includes(BIG_B64.slice(0, 200)));
  for (const id of x.photos) assert.ok(!logText.includes(firstPhone.blobs.get(id).slice(8, 80)), 'no base64 in the Log');
  assert.ok(log.every((r) => r.data_json.length < 45000));

  const clean = sheetState(env);
  const cleanFiles = files.length;

  // (a) Lost response: the same batches again -> duplicates, nothing changes
  const sent = send.stats.bodies.filter((b) => b.body.action === 'sync');
  const pick = [
    sent.find((b) => b.body.ops.some((o) => o.op === 'item.create')),
    sent.find((b) => b.body.ops.some((o) => o.op === 'stock.mark' && o.data.kind === 'unmarked' && o.data.tag === '')),
    sent.find((b) => b.body.ops.some((o) => o.op === 'photo.add' && o.data.photo.photo_id === x.bigPhotos[1])),
    sent.find((b) => b.body.ops.length > 1)
  ];
  pick.forEach((b) => assert.ok(b));
  for (const b of pick) {
    const r = post(env, b.body);
    assert.equal(r.ok, true);
    assert.ok(r.results.length > 0 && r.results.every((y) => y.ok && y.duplicate === true), JSON.stringify(r.results));
  }
  assert.equal(sheetState(env), clean, 'resend changed nothing');
  assert.equal(photoFiles(env).length, cleanFiles, 'no extra Drive files');

  // (b) Network failure mid-sync, both ways, on a photo request and on multi-op batches
  {
    const env2 = cloneEnv();
    const batches = core.planBatches(firstPhone.outbox.map((r) => r.op));
    const photoB = batches.filter((b) => b[0].op === 'photo.add');
    const multi = batches.filter((b) => b.length > 1);
    assert.ok(photoB.length > 20 && multi.length >= 2);
    const plan = new Map([
      [photoB[5][0].op_id, 'response-lost'],
      [photoB[20][0].op_id, 'never-arrived'],
      [multi[0][0].op_id, 'never-arrived'],
      [multi[multi.length - 1][0].op_id, 'response-lost']
    ]);
    const hit = (body) => (body.ops || []).map((o) => plan.get(o.op_id) && o.op_id).find(Boolean);
    const send2 = makeTransport(env2, {
      before: (body) => {
        const id = hit(body);
        if (id && plan.get(id) === 'never-arrived') { plan.delete(id); const e = new Error('No connection.'); e.offline = true; throw e; }
      },
      after: (body) => {
        const id = hit(body);
        if (id && plan.get(id) === 'response-lost') { plan.delete(id); const e = new Error('Connection lost while reading the answer.'); e.offline = true; throw e; }
      }
    });
    const p2 = firstPhone.clone(send2);
    const tries = await p2.syncUntilEmpty();
    assert.equal(plan.size, 0, 'every planned failure happened');
    assert.equal(tries, 5, 'four failures, then done');
    assert.deepEqual(p2.problems, []);
    const dup = allResults(send2.stats).filter((r) => r.duplicate);
    assert.ok(dup.length >= 2, 'lost answers came back as duplicates');
    assert.ok(allResults(send2.stats).every((r) => r.ok));
    assert.equal(sheetState(env2), clean, 'same Sheet as the clean run');
    assert.equal(photoFiles(env2).length, cleanFiles, 'no duplicate Drive files');
    t.diagnostic(`network-failure run: ${tries} attempts, ${send2.stats.requests} requests, ${dup.length} duplicates`);
  }

  // (c) Busy lock on one photo request
  {
    const env3 = cloneEnv();
    const target = x.photos[30];
    let busyRes = null;
    let filesAtBusy = -1;
    const send3 = makeTransport(env3, {
      before: (body) => {
        if (!busyRes && body.ops && body.ops.some((o) => o.op === 'photo.add' && o.data.photo.photo_id === target)) {
          env3.lock.canLock = false;
          filesAtBusy = photoFiles(env3).length;
        }
      },
      after: (body, n, res) => {
        if (!env3.lock.canLock) { busyRes = res; env3.lock.canLock = true; }
      }
    });
    const p3 = firstPhone.clone(send3);
    const logBefore = logRows(env3).length;
    await p3.syncNow();
    assert.deepEqual(busyRes && { ok: busyRes.ok, code: busyRes.code }, { ok: false, code: 'busy' });
    assert.equal(photoFiles(env3).length, filesAtBusy, 'busy request saved no file');
    assert.equal(logRows(env3).some((r) => r.op_id === firstPhone.outbox.find((o) => o.op.op === 'photo.add' && o.op.data.photo.photo_id === target).op.op_id), false);
    assert.ok(logRows(env3).length > logBefore);
    assert.ok(p3.outbox.length > 0, 'outbox kept for the retry');
    assert.equal(p3.outbox[0].op.data.photo && p3.outbox[0].op.data.photo.photo_id, target, 'resumes at the busy op');
    await p3.syncUntilEmpty();
    assert.deepEqual(p3.problems, []);
    assert.equal(sheetState(env3), clean);
    assert.equal(photoFiles(env3).length, cleanFiles);
  }

  // After-check, online: reconcile, mark 2 missing, tag NEW-01, remove one synced photo
  const r = D.reconcileStockCheck(phone.snap, x.checkId);
  assert.deepEqual(plain(r), x.recon);
  const missing = r.possiblyMissing.filter((tag) => tag !== `${P}-18-036`).slice(0, 2);
  missing.forEach((tag) => ui(phone, 'item.update', { tag, changes: { location: 'missing' } }));
  const realTag = D.nextFreeTag(phone.snap, '26');
  assert.equal(realTag, `${P}-26-001`);
  ui(phone, 'item.assignTag', { temp_id: x.newTag, tag: realTag, tagged_date: today() });
  const gone = s.photos.find((p) => p.photo_id === x.daoPhoto);
  ui(phone, 'photo.remove', { photo_id: gone.photo_id, at: nowIso() });
  assert.equal(phone.outbox.length, 4);
  await phone.syncUntilEmpty();
  assert.deepEqual(phone.problems, []);
  const s2 = snapOf(env);
  missing.forEach((tag) => assert.equal(s2.items.find((i) => i.tag === tag).location, 'missing'));
  assert.equal(s2.items.some((i) => i.tag === x.newTag), false);
  assert.equal(s2.items.find((i) => i.tag === realTag).tagged_date, today());
  assert.ok(s2.stockScans.some((sc) => sc.tag === realTag && sc.kind === 'listed'), 'tick follows the new number');
  assert.equal(s2.photos.filter((p) => p.tag === realTag).length, 1, 'photo follows the new number');
  assert.equal(s2.photos.some((p) => p.photo_id === gone.photo_id), false);
  assert.equal(env.drive.files.find((f) => f.id === gone.drive_file_id).trashed, true, 'Drive file in the bin');

  // Export
  const ex = post(env, { key: env.key, action: 'export', by: USER });
  assert.equal(ex.ok, true, ex.reason);
  const file = env.created[env.created.length - 1];
  const assets = file.getSheetByName('Assets');
  const values = assets.getRange(1, 1, assets.getLastRow(), 11).getValues();
  const finished = s2.stockChecks[0].finished_at;
  assert.equal(values[0][0], 'Checked ' + D.formatDMY(D.sgDate(finished)));
  const rows = values.slice(1);
  const tagRows = rows.filter((row) => String(row[6]) !== '');
  const tags = tagRows.map((row) => row[6]);
  const liveTags = s2.items.filter((i) => i.location !== 'disposed').map((i) => i.tag);
  if (real) assert.equal(tags.length, 89, '88 + 26-001');
  assert.deepEqual(new Set(tags), new Set(liveTags));
  assert.equal(tags.length, liveTags.length);
  const tickedNow = new Set([...x.ticked].map((tg) => (tg === x.newTag ? realTag : tg)));
  tagRows.forEach((row) => assert.equal(row[0], tickedNow.has(row[6]), 'column A for ' + row[6]));
  assert.ok(tags.includes(realTag) && !tags.includes(x.newTag));
  s2.settings.reserved_tags.forEach((tg) => assert.ok(!tags.includes(tg), 'reserved ' + tg));
  s2.items.filter((i) => i.location === 'disposed').forEach((i) => assert.ok(!tags.includes(i.tag), 'disposed ' + i.tag));
  // Remark of the block a tag sits in (merged cell = first row of the block).
  const remarkOf = (tag) => {
    let i = rows.findIndex((row) => row[6] === tag);
    while (i > 0 && String(rows[i][2]) === '') i--;
    return String(rows[i][4]);
  };
  missing.forEach((tag) => assert.match(remarkOf(tag), /\d+ missing/, 'missing remark for ' + tag));
  assert.match(remarkOf(x.damaged.tag), /\d+ damaged/);
  assert.ok(remarkOf(x.parts).includes(D.shortTag(x.parts) + ': belt'));

  // Photos on the wrong item, moved after the check: item to item, loose to item, item to loose.
  // Nothing about the check, the items or the export may change; only those 3 Photos tags.
  const s3 = snapOf(env);
  const recon3 = plain(env.g.Domain.reconcileStockCheck(s3, x.checkId));
  const liveItem = (tag) => s3.items.some((i) => i.tag === tag && i.location !== 'disposed');
  const onItem = s3.photos.filter((p) => p.tag !== '' && liveItem(p.tag));
  const m1 = onItem[0];
  const m1To = s3.items.find((i) => i.location !== 'disposed' && i.tag !== m1.tag).tag;
  const m2 = s3.photos.find((p) => p.tag === '');
  const m2To = s3.items.find((i) => i.location !== 'disposed').tag;
  const m3 = onItem.find((p) => p !== m1 && String(p.caption).trim() !== '');
  assert.ok(m1 && m2 && m3, 'photos to move exist');
  ui(phone, 'photo.move', { photo_id: m1.photo_id, to_tag: m1To, at: nowIso() });
  ui(phone, 'photo.move', { photo_id: m2.photo_id, to_tag: m2To, at: nowIso() });
  ui(phone, 'photo.move', { photo_id: m3.photo_id, to_tag: '', at: nowIso() });
  assert.equal(phone.outbox.length, 3);
  await phone.syncUntilEmpty();
  assert.deepEqual(phone.problems, []);
  const s4 = snapOf(env);
  for (const t2 of ['types', 'items', 'loans', 'borrowers', 'stockChecks', 'stockScans', 'disposals']) {
    assert.deepEqual(s4[t2], s3[t2], t2 + ' unchanged by photo moves');
  }
  assert.deepEqual(plain(env.g.Domain.reconcileStockCheck(s4, x.checkId)), recon3, 'reconcile unchanged');
  const moved = new Map([[m1.photo_id, m1To], [m2.photo_id, m2To], [m3.photo_id, '']]);
  assert.deepEqual(s4.photos.map((p) => p.photo_id), s3.photos.map((p) => p.photo_id), 'same photos, same order');
  s4.photos.forEach((p, i) => {
    const was = s3.photos[i];
    if (moved.has(p.photo_id)) assert.deepEqual(p, Object.assign({}, was, { tag: moved.get(p.photo_id) }), 'only tag changed');
    else assert.deepEqual(p, was, 'other photos unchanged');
  });
  [m1, m2, m3].forEach((p) => assert.ok(!env.drive.files.find((f) => f.id === p.drive_file_id).trashed, 'Drive file stays'));

  const ex2 = post(env, { key: env.key, action: 'export', by: USER });
  assert.equal(ex2.ok, true, ex2.reason);
  const assets2 = env.created[env.created.length - 1].getSheetByName('Assets');
  assert.deepEqual(assets2.getRange(1, 1, assets2.getLastRow(), 11).getValues(), values, 'Assets rows unchanged');

  // Count-only check: a Southern Broadsword was counted as a Dao. Move the tick (and its photo) on the
  // finished check with stock.correct, as stock-result.js "Wrong type?" does.
  const s5 = snapOf(env);
  const check5 = s5.stockChecks.find((c) => c.check_id === x.checkId);
  const recon5 = env.g.Domain.reconcileStockCheck(s5, x.checkId);
  const typeOfTag = (snapX, tag) => (snapX.items.find((i) => i.tag === tag) || {}).type_id;
  const daoType = s5.types.find((ty) => ty.name === 'Broadsword (Dao)').type_id;
  const southType = (s5.types.find((ty) => /southern/i.test(ty.name)) || {}).type_id;
  assert.ok(southType, 'a Southern Broadsword type');
  const southSlot = s5.items.filter((i) => i.type_id === southType && i.location !== 'disposed' && !recon5.found.includes(i.tag))
    .map((i) => i.tag).sort()[0];
  assert.ok(southSlot, 'an unticked Southern Broadsword slot');
  const fromDao = recon5.found.filter((tag) => typeOfTag(s5, tag) === daoType && !D.parseTag(tag).isTemp &&
    s5.photos.some((p) => p.tag === tag)).pop();
  assert.ok(fromDao, 'a ticked Dao with a photo');
  const during = (p) => p.kind === 'evidence' && up(p.tag) === up(fromDao) &&
    String(p.taken_at) >= String(check5.started_at) && String(p.taken_at) <= String(check5.finished_at);
  const fromPhotos = s5.photos.filter(during).map((p) => p.photo_id);
  assert.ok(fromPhotos.length >= 1);
  ui(phone, 'stock.correct', { check_id: x.checkId, from_tag: fromDao, to_tag: southSlot, at: nowIso(), reason: 'wrong type' });
  fromPhotos.forEach((id) => ui(phone, 'photo.move', { photo_id: id, to_tag: southSlot, at: nowIso() }));
  await phone.syncUntilEmpty();
  assert.deepEqual(phone.problems, []);
  const s6 = snapOf(env);
  const recon6 = env.g.Domain.reconcileStockCheck(s6, x.checkId);
  const foundOf = (r, snapX, ty) => r.found.filter((tag) => typeOfTag(snapX, tag) === ty).length;
  assert.equal(foundOf(recon6, s6, daoType), foundOf(recon5, s5, daoType) - 1, 'one Dao fewer');
  assert.equal(foundOf(recon6, s6, southType), foundOf(recon5, s5, southType) + 1, 'one Southern Broadsword more');
  assert.equal(recon6.found.length, recon5.found.length, 'total found unchanged');
  assert.ok(recon6.found.includes(southSlot) && !recon6.found.includes(fromDao));
  assert.deepEqual(s6.stockChecks, s5.stockChecks, 'StockChecks row unchanged (still finished)');
  for (const t2 of ['items', 'loans', 'disposals']) assert.deepEqual(s6[t2], s5[t2], t2 + ' unchanged');
  const fixed = s6.stockScans.find((sc) => sc.check_id === x.checkId && sc.kind === 'listed' && sc.tag === southSlot);
  assert.match(fixed.note, new RegExp('was ' + D.shortTag(fromDao) + ' \\(wrong type\\)$'));
  fromPhotos.forEach((id) => assert.equal(s6.photos.find((p) => p.photo_id === id).tag, southSlot, 'photo follows the tick'));

  const ex3 = post(env, { key: env.key, action: 'export', by: USER });
  assert.equal(ex3.ok, true, ex3.reason);
  const assets3 = env.created[env.created.length - 1].getSheetByName('Assets');
  const tagRows3 = assets3.getRange(1, 1, assets3.getLastRow(), 11).getValues().slice(1).filter((row) => String(row[6]) !== '');
  const colA = (rowsX, tag) => rowsX.find((row) => row[6] === tag)[0];
  assert.equal(colA(tagRows, fromDao), true);
  assert.equal(colA(tagRows, southSlot), false);
  assert.equal(colA(tagRows3, fromDao), false, 'Dao slot no longer ticked in the export');
  assert.equal(colA(tagRows3, southSlot), true, 'Southern Broadsword slot ticked in the export');
  tagRows3.forEach((row) => {
    if (row[6] !== fromDao && row[6] !== southSlot) assert.equal(row[0], colA(tagRows, row[6]), 'column A for ' + row[6]);
  });

  // Offline: add a photo, move it, then remove it before syncing. The queued add and move are kept
  // (no shortcut), so all three reach the server in order with no Sync problems.
  send.stats.offline = true;
  const okTags = s6.items.filter((i) => i.location !== 'disposed' && !D.parseTag(i.tag).isTemp).map((i) => i.tag);
  const tmp2 = savePhoto(phone, okTags[0], 'condition', '', SMALL());
  ui(phone, 'photo.move', { photo_id: tmp2, to_tag: okTags[1], at: nowIso() });
  const rm2 = ui(phone, 'photo.remove', { photo_id: tmp2, at: nowIso() });
  assert.notEqual(rm2.shortcut, true, 'no shortcut while a move is queued');
  assert.deepEqual(phone.outbox.map((r) => r.op.op), ['photo.add', 'photo.move', 'photo.remove']);
  send.stats.offline = false;
  await phone.syncUntilEmpty();
  assert.deepEqual(phone.problems, []);
  const s7 = snapOf(env);
  assert.equal(s7.photos.some((p) => p.photo_id === tmp2), false);
  const tmpFile = photoFiles(env).find((f) => f.name === tmp2 + '.jpg');
  assert.ok(tmpFile && tmpFile.trashed, 'Drive file in the bin');

  // The real case: during an unfinished count-only check, two extras were added as NEW items in a
  // duplicate section "Nan Dao" (extra.js), then "Wrong type?" moved their photos and ticks onto the two
  // Southern Broadsword slots (components.js confirmMove: stock.correct, then photo.move). The NEW items
  // are left behind; leftovers() finds them and the user removes them, then the empty section.
  const s8 = snapOf(env);
  const recon8 = plain(env.g.Domain.reconcileStockCheck(s8, x.checkId));
  const c2 = randomUUID();
  ui(phone, 'stock.start', { check: { check_id: c2, started_at: nowIso(), by: USER } });
  const maxOrder = Math.max(0, ...phone.snap.types.map((ty) => Number(ty.order) || 0));
  const nanDao = { type_id: randomUUID(), name: 'Nan Dao', section: 'weapons', unit: 'piece', order: maxOrder + 1 };
  ui(phone, 'type.upsert', { type: nanDao }); // pickers.js newTypeSheet
  const slots = s8.items.filter((i) => i.type_id === southType && i.location !== 'disposed').map((i) => i.tag).sort().slice(0, 2);
  assert.equal(slots.length, 2, 'two Southern Broadsword slots');
  const extras = [];
  for (let k = 0; k < 2; k++) {
    const tag = D.nextTempId(phone.snap);
    ui(phone, 'item.create', { item: { tag, type_id: nanDao.type_id, location: 'store', condition: 'ok',
      received_date: today(), notes: '', created_at: nowIso() } });
    const pid = savePhoto(phone, tag, 'evidence', 'Not on the list ' + fmtDate(nowIso()), SMALL());
    ui(phone, 'stock.mark', { check_id: c2, tag, kind: 'listed', note: '' });
    ui(phone, 'stock.mark', { check_id: c2, tag, kind: 'unmarked', note: tag });
    extras.push({ tag, pid });
  }
  extras.forEach((e, k) => {
    ui(phone, 'stock.correct', { check_id: c2, from_tag: e.tag, to_tag: slots[k], at: nowIso(), reason: 'wrong type' });
    ui(phone, 'photo.move', { photo_id: e.pid, to_tag: slots[k], at: nowIso() });
  });
  await phone.syncUntilEmpty();
  assert.deepEqual(phone.problems, []);
  const newTags = extras.map((e) => e.tag);
  assert.deepEqual(plain(D.leftovers(phone.snap)).map((r) => r.tag), newTags, 'leftovers: exactly the two NEW items');

  const ex5 = post(env, { key: env.key, action: 'export', by: USER });
  assert.equal(ex5.ok, true, ex5.reason);
  const assets5 = env.created[env.created.length - 1].getSheetByName('Assets');
  const values5 = assets5.getRange(1, 1, assets5.getLastRow(), 11).getValues();
  const s9 = snapOf(env);
  assert.equal(s9.stockChecks.find((c) => c.check_id === c2).finished_at, '', 'the check is still unfinished');
  assert.deepEqual(plain(env.g.Domain.leftovers(s9, c2)), newTags.map((tag) => ({ tag, type_id: nanDao.type_id,
    reason: 'No tick and no photo. Probably left behind after a correction.' })));
  assert.deepEqual(plain(env.g.Domain.leftovers(s9)).map((r) => r.tag), newTags, 'latest check by default');
  const found9 = env.g.Domain.reconcileStockCheck(s9, c2).found;
  assert.deepEqual([...found9].sort(), slots, 'the ticks sit on the Southern Broadsword slots');
  extras.forEach((e, k) => assert.equal(s9.photos.find((p) => p.photo_id === e.pid).tag, slots[k]));

  newTags.forEach((tag) => ui(phone, 'item.remove', { tag, at: nowIso(), reason: '' }));
  assert.deepEqual(plain(D.emptyTypes(phone.snap)).map((ty) => ty.type_id), [nanDao.type_id]);
  ui(phone, 'type.remove', { type_id: nanDao.type_id, at: nowIso() });
  await phone.syncUntilEmpty();
  assert.deepEqual(phone.problems, []);
  const s10 = snapOf(env);
  const isNew = (r) => newTags.includes(r.tag);
  assert.deepEqual(s10.items, s9.items.filter((i) => !isNew(i)), 'only the two Items rows are gone');
  assert.deepEqual(s10.stockScans, s9.stockScans.filter((r) => !isNew(r)), 'only their StockScans rows are gone');
  assert.equal(s9.stockScans.filter(isNew).length, 2, 'their two unmarked rows');
  assert.deepEqual(s10.types, s9.types.filter((ty) => ty.type_id !== nanDao.type_id), 'only the Nan Dao Types row is gone');
  for (const t2 of Object.keys(s9)) {
    if (!['items', 'stockScans', 'types'].includes(t2)) assert.deepEqual(s10[t2], s9[t2], t2 + ' unchanged by the removals');
  }
  assert.deepEqual(s10.photos, s9.photos, 'Photos unchanged');
  assert.equal(env.g.Domain.reconcileStockCheck(s10, c2).found.length, found9.length, 'found count unchanged');
  assert.deepEqual(plain(env.g.Domain.reconcileStockCheck(s10, x.checkId)), recon8, 'first check unchanged');
  assert.deepEqual(plain(D.leftovers(s10)), []);
  assert.deepEqual(plain(D.emptyTypes(s10)), []);
  const ex6 = post(env, { key: env.key, action: 'export', by: USER });
  assert.equal(ex6.ok, true, ex6.reason);
  const assets6 = env.created[env.created.length - 1].getSheetByName('Assets');
  assert.deepEqual(assets6.getRange(1, 1, assets6.getLastRow(), 11).getValues(), values5, 'Assets rows unchanged');
});

test('two quick syncs overlapping (auto + "Sync now") and two senders: nothing applied twice', async () => {
  const env = cloneEnv();
  const send = makeTransport(env, { delay: 2 });
  const phone = new Phone(send);
  await phone.syncNow();
  const checkId = randomUUID();
  ui(phone, 'stock.start', { check: { check_id: checkId, started_at: nowIso(), by: USER } });
  const items = phone.snap.items.filter((i) => i.location !== 'disposed' && !D.parseTag(i.tag).isTemp).slice(0, 6);
  items.slice(0, 4).forEach((i) => {
    ui(phone, 'stock.mark', { check_id: checkId, tag: i.tag, kind: 'listed', note: '' });
    savePhoto(phone, i.tag, 'evidence', ITEM_PHOTO_CAPTION(), SMALL());
  });
  ui(phone, 'stock.mark', { check_id: checkId, tag: '', kind: 'unmarked', note: 'Spear (Qiang): no number' });
  const queuedPhoto = savePhoto(phone, items[0].tag, 'condition', '', SMALL());
  const twin = phone.clone(makeTransport(env)); // a second tab/phone holding the same outbox

  const auto = phone.syncNow();
  const manual = await phone.syncNow(); // lands while the first is in flight
  assert.deepEqual(manual, { skipped: true });
  // While syncing: another tick, and removing the photo whose add may be on its way (both get sent).
  ui(phone, 'stock.mark', { check_id: checkId, tag: items[5].tag, kind: 'listed', note: '' });
  const rm = ui(phone, 'photo.remove', { photo_id: queuedPhoto, at: nowIso() });
  assert.ok(rm.op, 'remove queued, not short-cut, during a sync');
  await auto;
  assert.equal(phone.outbox.length, 0, 'the follow-up run sent what came in during the sync');
  assert.deepEqual(phone.problems, []);

  const before = sheetState(env);
  const filesBefore = env.drive.files.length;
  await twin.syncUntilEmpty();
  const res = allResults(twin.send.stats);
  assert.ok(res.length > 0 && res.every((r) => r.ok && r.duplicate), 'second sender: all duplicates');
  assert.equal(sheetState(env), before, 'nothing applied twice');
  assert.equal(env.drive.files.length, filesBefore, 'no second copy of any photo');

  const s = snapOf(env);
  const marks = s.stockScans.filter((r) => r.check_id === checkId);
  assert.equal(marks.filter((r) => r.kind === 'listed').length, 5);
  assert.equal(marks.filter((r) => r.kind === 'unmarked').length, 1, 'unmarked note once (not idempotent by itself)');
  assert.equal(s.photos.some((p) => p.photo_id === queuedPhoto), false);
  const queuedFiles = env.drive.files.filter((f) => f.name === queuedPhoto + '.jpg');
  assert.equal(queuedFiles.length, 1, 'the add reached Drive once');
  assert.equal(queuedFiles[0].trashed, true, 'then the remove put it in the bin');
  const ids = logRows(env).map((r) => r.op_id);
  assert.equal(new Set(ids).size, ids.length);
});

// A Drive error on one upload is not logged: the photo stays queued and the next sync saves it.
test('Drive error on one photo upload: tick lands, photo stays queued and succeeds on the next sync', async (t) => {
  const env = cloneEnv();
  const phone = new Phone(makeTransport(env));
  await phone.syncNow();
  const checkId = randomUUID();
  ui(phone, 'stock.start', { check: { check_id: checkId, started_at: nowIso(), by: USER } });
  const item = phone.snap.items.find((i) => i.location !== 'disposed');
  ui(phone, 'stock.mark', { check_id: checkId, tag: item.tag, kind: 'listed', note: '' });
  const id = savePhoto(phone, item.tag, 'evidence', ITEM_PHOTO_CAPTION(), SMALL());
  const photoOpId = phone.outbox.find((r) => r.op.op === 'photo.add').op.op_id;
  const folder = env.drive.folders.find((f) => f.id === env.props.PHOTO_FOLDER_ID);
  const real = folder.createFile;
  folder.createFile = () => { folder.createFile = real; throw new Error('Service error: Drive'); };

  const first = await phone.syncNow();
  assert.equal(first.failed, true, 'sync stops for a retry');
  let s = snapOf(env);
  assert.ok(s.stockScans.some((r) => r.tag === item.tag && r.kind === 'listed'), 'tick landed');
  assert.equal(s.photos.length, 0);
  assert.deepEqual(phone.problems, [], 'not a Sync problem');
  assert.equal(phone.outbox.length, 1, 'photo stays queued');
  assert.equal(phone.outbox[0].op.op_id, photoOpId);
  assert.equal(logRows(env).some((r) => r.op_id === photoOpId), false, 'failed upload is not logged');
  assert.equal(photoFiles(env).length, 0);

  await phone.syncUntilEmpty();
  s = snapOf(env);
  assert.deepEqual(phone.problems, []);
  assert.equal(s.photos.length, 1, 'exactly one Photos row');
  assert.equal(s.photos[0].photo_id, id);
  assert.equal(logRows(env).filter((r) => r.op_id === photoOpId).length, 1, 'exactly one Log row');
  assert.equal(photoFiles(env).length, 1, 'one Drive file');
  assert.equal(s.photos[0].drive_file_id, photoFiles(env)[0].id);
  t.diagnostic('Drive error on upload: photo ' + id + ' stayed queued and was saved on the next sync');
});
