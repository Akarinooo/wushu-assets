// New purchase: type, price, quantity, life; shows the SSU tag rule; creates NEW ids or tagged items.

import { h, fill, replace, today, nowIso, money, itemHash } from './dom.js';
import { errorLine, runOp, field, toggleGroup, toast, typeOf } from './components.js';
import { typePicker, typeThumbEl } from './pickers.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'New purchase';
export const live = false;

export function render(view, p) {
  const err = errorLine();
  const prefill = (() => {
    const t = p.query.get('tag');
    if (!t) return '';
    const n = D().normalizeTag(t, getState().snapshot.settings);
    return n.ok && !D().parseTag(n.tag).isTemp ? n.tag : '';
  })();

  // --- Type ---
  let typeId = p.query.get('type') || '';
  let picking = !typeId;
  const typeBox = h('div', { class: 'field' });
  function paintType() {
    const snap = getState().snapshot;
    const t = typeOf(snap, typeId);
    if (t && !picking) {
      fill(typeBox, h('span', { class: 'field-label' }, 'Type'),
        h('div', { class: 'chosen-type' }, typeThumbEl(snap, t), h('span', { class: 'sum-name' }, t.name),
          h('button', { type: 'button', class: 'btn small inline', onclick: () => { picking = true; paintType(); } }, 'Change')));
      return;
    }
    fill(typeBox, h('span', { class: 'field-label' }, 'Type'), typePicker({
      snapshot: () => getState().snapshot, includeOther: true, selected: typeId,
      onPick: (picked) => { typeId = String(picked.type_id); picking = false; paintType(); update(); }
    }));
  }
  paintType();

  const price = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: '0.01', placeholder: '0' });
  const qty = h('input', { type: 'number', inputmode: 'numeric', min: '1', step: '1', value: '1' });
  const life = toggleGroup([{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }], '', () => update(), 'toggles-2');
  const received = h('input', { type: 'date', value: today() });
  const aem = h('input', { type: 'text', placeholder: 'e.g. 2026 AEM1', autocomplete: 'off' });
  const vendor = h('input', { type: 'text', placeholder: 'Shop or brand', autocomplete: 'off' });

  const ruleBox = h('div', { class: 'card rule-box', 'aria-live': 'polite' });
  const mode = toggleGroup([{ value: 'later', label: 'Tag later (within 7 days)' }, { value: 'now', label: 'Tag now' }],
    prefill ? 'now' : 'later', () => update(), 'toggles-1');
  const tagsBox = h('div', { class: 'stack' });
  const save = h('button', { type: 'button', class: 'btn-primary' }, 'Add');
  const createBox = h('div', { class: 'stack' }, h('h2', { class: 'label' }, 'Tag number'), mode, tagsBox, err, save);
  let tagInputs = [];
  let tagKey = '';

  function current() {
    const unitPrice = price.value === '' ? NaN : Number(price.value);
    const quantity = Math.max(1, Math.floor(Number(qty.value) || 1));
    const req = isNaN(unitPrice) || life.value === '' ? null
      : D().tagRequirement({ unitPrice, quantity, lifeYears: life.value === 'yes' ? 1 : 0 });
    const count = req ? (req.shareOneTag ? 1 : quantity) : 0;
    return { unitPrice, quantity, req, count };
  }

  function update() {
    const c = current();
    if (!c.req) {
      fill(ruleBox, h('p', { class: 'hint' }, 'Fill in the price and whether it lasts a year to see if it needs a tag.'));
      createBox.hidden = true;
      return;
    }
    const lines = [];
    if (!c.req.needsTag) lines.push('Does not need a tag');
    else if (c.req.shareOneTag) lines.push('May share one tag number');
    else lines.push('Needs its own tag number' + (c.quantity > 1 ? ' (each of the ' + c.quantity + ')' : ''));
    if (c.req.needsForm1000) lines.push('Also needs the $1000 SSU Asset Tagging Form');
    fill(ruleBox,
      lines.map((l, i) => h('p', { class: i === 0 ? 'strong' : 'warn-text' }, l)),
      h('ul', { class: 'hint reasons' }, c.req.reasons.map((r) => h('li', null, r))));
    if (!c.req.needsTag) {
      createBox.hidden = true;
      ruleBox.append(h('p', { class: 'hint' }, 'Nothing to add to the list.'));
      return;
    }
    createBox.hidden = false;
    save.textContent = c.count === 1 ? 'Add 1 item' : 'Add ' + c.count + ' items';
    if (mode.value !== 'now') { fill(tagsBox, h('p', { class: 'hint' }, 'Gets a temporary number (NEW-..) until you write the tag.')); tagKey = ''; return; }
    const year = (received.value || today()).slice(2, 4);
    const key = c.count + '|' + year;
    if (key === tagKey) return; // keep what the user typed
    tagKey = key;
    // Successive suggestions: pretend the earlier ones are already used.
    const snap = getState().snapshot;
    const scratch = Object.assign({}, snap, { items: (snap.items || []).slice() });
    if (prefill) scratch.items.push({ tag: prefill });
    tagInputs = [];
    for (let i = 0; i < c.count; i++) {
      let t = i === 0 && prefill ? prefill : D().nextFreeTag(scratch, year);
      if (t && !(i === 0 && prefill)) scratch.items.push({ tag: t });
      tagInputs.push(h('input', { type: 'text', inputmode: 'numeric', class: 'mono', value: t ? D().shortTag(t) : '', autocomplete: 'off', 'aria-label': 'Tag number ' + (i + 1) }));
    }
    const hint = prefill && c.count === 1 ? 'The number written on the item.'
      : 'Suggested next free numbers for 20' + year + '. Change any of them.';
    fill(tagsBox, h('p', { class: 'hint' }, hint),
      h('div', { class: 'tag-inputs' }, tagInputs));
  }

  [price, qty, received].forEach((el) => el.addEventListener('input', update));

  save.addEventListener('click', async () => {
    err.set('');
    const c = current();
    if (!typeOf(getState().snapshot, typeId)) { err.set('Pick a type first.'); return; }
    if (!received.value) { err.set('Give the date received.'); return; }
    const shared = c.req.shareOneTag;
    const base = {
      type_id: typeId, location: 'store', condition: 'ok', received_date: received.value,
      price_text: shared ? money(c.unitPrice * c.quantity) : money(c.unitPrice),
      notes: shared ? c.quantity + ' pieces at ' + money(c.unitPrice) + ' each, one tag' : '',
      aem_ref: aem.value.trim(), vendor: vendor.value.trim()
    };
    const now = mode.value === 'now';
    let tags = [];
    if (now) {
      const snap = getState().snapshot;
      for (const inp of tagInputs) {
        const n = D().normalizeTag(inp.value, snap.settings);
        if (!n.ok) { err.set(n.reason); inp.focus(); return; }
        if (D().parseTag(n.tag).isTemp) { err.set('Give a real number, like 18-050, or pick Tag later.'); inp.focus(); return; }
        if (tags.includes(n.tag)) { err.set(D().shortTag(n.tag) + ' is typed twice.'); inp.focus(); return; }
        if (D().isTagTaken(snap, n.tag)) { err.set(D().shortTag(n.tag) + ' is already taken. Numbers are never reused.'); inp.focus(); return; }
        tags.push(n.tag);
      }
    }
    save.disabled = true;
    let made = [];
    for (let i = 0; i < c.count; i++) {
      const tag = now ? tags[i] : D().nextTempId(getState().snapshot);
      const item = Object.assign({}, base, { tag, tagged_date: now ? today() : '', created_at: nowIso() });
      const ok = await runOp('item.create', { item }, err);
      if (!ok) {
        if (made.length) err.set(err.textContent + ' (' + made.length + ' added before this.)');
        save.disabled = false;
        return;
      }
      made.push(tag);
    }
    toast(made.length === 1 ? 'Item added' : made.length + ' items added');
    if (made.length === 1) replace(itemHash(made[0]));
    else replace(now ? '#/list/all' : '#/list/issues');
  });

  update();
  fill(view, h('div', { class: 'stack' },
    prefill ? h('p', null, 'Adding ', h('span', { class: 'mono strong' }, D().shortTag(prefill))) : null,
    typeBox,
    field('Price for one ($)', price),
    field('Quantity', qty),
    field('Lasts a year or more?', life),
    field('Date received', received),
    field('AEM ref', aem),
    field('Vendor', vendor),
    ruleBox,
    createBox));
}
