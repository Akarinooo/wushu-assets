// Tiny DOM helpers shared by every screen. Text is always set with textContent, never innerHTML.

const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'open', 'multiple']);

// h('button', {class: 'btn', onclick: fn}, 'Save') -> <button class="btn">Save</button>
// Children: strings/numbers become text, arrays are flattened, null/false/undefined are skipped.
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (PROPS.has(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Replace all children of el.
export function fill(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "28 Nov" for a YYYY-MM-DD date or an ISO timestamp (Singapore calendar day). '' if empty.
export function fmtDate(value) {
  const d = globalThis.Domain.sgDate(value);
  if (!d) return '';
  return Number(d.slice(8, 10)) + ' ' + MONTHS[Number(d.slice(5, 7)) - 1];
}

// "14:02" local time of an ISO timestamp.
export function fmtTime(iso) {
  const ms = Date.parse(iso || '');
  if (isNaN(ms)) return '';
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function nowIso() {
  return new Date().toISOString();
}

// Today's date in Singapore, YYYY-MM-DD.
export function today() {
  return globalThis.Domain.sgDate(nowIso());
}

// YYYY-MM-DD plus n days.
export function plusDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function go(hash) {
  location.hash = hash;
}

// Navigate without leaving the current screen in history (after a finished form).
export function replace(hash) {
  location.replace(hash);
}

// Screens visited inside the app (main.js counts hash changes), so Back can use history.
export const nav = { depth: 0 };

// After a form opened from `hash` (e.g. the item page): go back to it without leaving a duplicate
// history entry; on a deep link there is nothing to go back to, so replace instead.
export function backTo(hash) {
  if (nav.depth > 0) history.back();
  else replace(hash);
}

export function itemHash(tag) {
  return '#/item/' + encodeURIComponent(tag);
}

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const x = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
  return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
}

// "$160" or "$12.50" from a number.
export function money(n) {
  const v = Number(n);
  if (!isFinite(v)) return '';
  return '$' + (Number.isInteger(v) ? String(v) : v.toFixed(2));
}
