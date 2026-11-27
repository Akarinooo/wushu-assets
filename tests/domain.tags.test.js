import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D, plain, snap, item, disposal, T } from './fixtures.js';

const settings = { tag_prefix: 'SSU-WUSH' };

test('normalizeTag accepts the documented input forms', () => {
  const good = [
    ['18050', 'SSU-WUSH-18-050'],
    ['18-050', 'SSU-WUSH-18-050'],
    ['18 050', 'SSU-WUSH-18-050'],
    ['  18 - 050  ', 'SSU-WUSH-18-050'],
    ['18-50', 'SSU-WUSH-18-050'],
    ['18-5', 'SSU-WUSH-18-005'],
    ['18 5', 'SSU-WUSH-18-005'],
    ['ssu-wush-18-050', 'SSU-WUSH-18-050'],
    ['SSU-WUSH-18-050', 'SSU-WUSH-18-050'],
    ['SSU WUSH 18 050', 'SSU-WUSH-18-050'],
    ['18-001-SF', 'SSU-WUSH-18-001-SF'],
    ['18-001-sf', 'SSU-WUSH-18-001-SF'],
    ['18001SF', 'SSU-WUSH-18-001-SF'],
    ['SSU-WUSH-18-001-SF', 'SSU-WUSH-18-001-SF'],
    ['NEW-3', 'NEW-03'],
    ['new 3', 'NEW-03'],
    ['NEW03', 'NEW-03'],
    ['NEW-12', 'NEW-12']
  ];
  for (const [input, tag] of good) {
    assert.deepEqual(plain(D.normalizeTag(input, settings)), { ok: true, tag, reason: '' }, input);
  }
});

test('normalizeTag rejects bad input with a plain reason', () => {
  const badInputs = [
    ['', /like 18-050/],
    ['   ', /like 18-050/],
    ['1850', /2-digit year and 3-digit number/],
    ['180500', /2-digit year/],
    ['2018-050', /Year must be 2 digits/],
    ['8-050', /like 18-050/],
    ['18-0500', /1 to 3 digits/],
    ['18-000', /cannot be 000/],
    ['18-050-XX', /Only SF/],
    ['abc', /like 18-050/],
    ['ABC-18-050', /like 18-050/],
    ['NEW-0', /start at 1/],
    ['NEW-', /like 18-050/],
    ['18-05a', /Only SF/]
  ];
  for (const [input, re] of badInputs) {
    const r = D.normalizeTag(input, settings);
    assert.equal(r.ok, false, input);
    assert.equal(r.tag, '', input);
    assert.match(r.reason, re, input);
  }
});

test('normalizeTag uses the default prefix when settings are missing', () => {
  assert.equal(D.normalizeTag('18-050').tag, 'SSU-WUSH-18-050');
  assert.equal(D.normalizeTag('18-050', {}).tag, 'SSU-WUSH-18-050');
});

test('parseTag and shortTag', () => {
  assert.deepEqual(plain(D.parseTag('SSU-WUSH-18-050')), { year: '18', number: 50, suffix: '', isTemp: false });
  assert.deepEqual(plain(D.parseTag('SSU-WUSH-18-001-SF')), { year: '18', number: 1, suffix: 'SF', isTemp: false });
  assert.deepEqual(plain(D.parseTag('NEW-03')), { isTemp: true, number: 3 });
  assert.equal(D.parseTag('rubbish'), null);
  assert.equal(D.shortTag('SSU-WUSH-18-050'), '18-050');
  assert.equal(D.shortTag('SSU-WUSH-18-001-SF'), '18-001-SF');
  assert.equal(D.shortTag('NEW-03'), 'NEW-03');
  assert.equal(D.shortTag('NEW-3'), 'NEW-03');
});

test('isTagTaken looks at items in any location, disposals and reserved tags', () => {
  const s = snap({
    items: [item('18-001', 'x'), item('18-002', 'x', { location: 'disposed' }), item('NEW-01', 'x')],
    disposals: [disposal('18-003')],
    settings: { reserved_tags: ['SSU-WUSH-18-004', '18-005'] }
  });
  assert.equal(D.isTagTaken(s, T('18-001')), true);
  assert.equal(D.isTagTaken(s, T('18-002')), true);
  assert.equal(D.isTagTaken(s, T('18-003')), true);
  assert.equal(D.isTagTaken(s, T('18-004')), true);
  assert.equal(D.isTagTaken(s, T('18-005')), true, 'reserved short form is normalised');
  assert.equal(D.isTagTaken(s, '18-001'), true, 'short input accepted');
  assert.equal(D.isTagTaken(s, 'NEW-01'), true);
  assert.equal(D.isTagTaken(s, T('18-006')), false);
});

test('nextFreeTag is highest taken + 1, never fills gaps', () => {
  const s = snap({
    items: [item('18-001', 'x'), item('18-007', 'x'), item('18-010', 'x', { location: 'disposed' }), item('19-003', 'x')],
    disposals: [disposal('18-012')],
    settings: { reserved_tags: ['SSU-WUSH-18-015'] }
  });
  assert.equal(D.nextFreeTag(s, '18'), 'SSU-WUSH-18-016');
  assert.equal(D.nextFreeTag(s, 19), 'SSU-WUSH-19-004');
  assert.equal(D.nextFreeTag(s, '26'), 'SSU-WUSH-26-001');
  assert.equal(D.nextFreeTag(snap(), '05'), 'SSU-WUSH-05-001');
  assert.equal(D.nextFreeTag(snap({ settings: {} }), 5), 'SSU-WUSH-05-001');
  assert.equal(D.nextFreeTag(snap({ items: [item('18-001-SF', 'x')] }), '18'), 'SSU-WUSH-18-002');
  assert.equal(D.nextFreeTag(snap({ items: [item('18-999', 'x')] }), '18'), null);
});

test('reserved_tags may arrive as a comma separated string from the sheet', () => {
  const s = snap({ settings: { reserved_tags: 'SSU-WUSH-18-020, 18-021' } });
  assert.equal(D.nextFreeTag(s, '18'), 'SSU-WUSH-18-022');
});

test('nextTempId', () => {
  assert.equal(D.nextTempId(snap()), 'NEW-01');
  assert.equal(D.nextTempId(snap({ items: [item('NEW-01', 'x'), item('NEW-07', 'x'), item('18-050', 'x')] })), 'NEW-08');
});

test('tagRequirement boundaries (R3)', () => {
  let r = D.tagRequirement({ unitPrice: 49.99, quantity: 1, lifeYears: 0 });
  assert.equal(r.needsTag, false);
  assert.equal(r.shareOneTag, false);
  assert.equal(r.needsForm1000, false);
  assert.ok(r.reasons.length > 0);

  r = D.tagRequirement({ unitPrice: 50, quantity: 1, lifeYears: 0 });
  assert.equal(r.needsTag, true);
  assert.equal(r.shareOneTag, false);

  r = D.tagRequirement({ unitPrice: 49.99, quantity: 1, lifeYears: 1 });
  assert.equal(r.needsTag, true, 'life of 1 year');

  r = D.tagRequirement({ unitPrice: 49.99, quantity: 1, lifeYears: 0.5 });
  assert.equal(r.needsTag, false);

  r = D.tagRequirement({ unitPrice: 25, quantity: 10, lifeYears: 0 });
  assert.equal(r.shareOneTag, true, 'bulk $250 exactly');
  assert.equal(r.needsTag, true);

  r = D.tagRequirement({ unitPrice: 49.99, quantity: 5, lifeYears: 0 });
  assert.equal(r.shareOneTag, false, '$249.95 is under $250');

  r = D.tagRequirement({ unitPrice: 0.1, quantity: 2500, lifeYears: 0 });
  assert.equal(r.shareOneTag, true, 'no float drift at $250.00');

  r = D.tagRequirement({ unitPrice: 50, quantity: 10, lifeYears: 0 });
  assert.equal(r.shareOneTag, false, '$50 each needs one tag each');

  r = D.tagRequirement({ unitPrice: 999.99, quantity: 1, lifeYears: 3 });
  assert.equal(r.needsForm1000, false);
  r = D.tagRequirement({ unitPrice: 1000, quantity: 1, lifeYears: 3 });
  assert.equal(r.needsForm1000, true);
  r = D.tagRequirement({ unitPrice: 40, quantity: 25, lifeYears: 0 });
  assert.equal(r.needsForm1000, true, 'bulk $1000');
  assert.equal(r.shareOneTag, true);
  r = D.tagRequirement({ unitPrice: '60', quantity: '2', lifeYears: '' });
  assert.equal(r.needsTag, true, 'string inputs');
});

test('DISPOSAL_STEPS order and labels', () => {
  assert.deepEqual(plain(D.DISPOSAL_STEPS), ['reason', 'form_filled', 'manager_signed', 'sent', 'approved']);
  assert.equal(D.DISPOSAL_LABELS.manager_signed, 'Club Manager signed');
});

test('version bumped', () => {
  assert.equal(D.version, '0.2.0');
});
