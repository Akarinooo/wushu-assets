// First run: name, then demo data or a Google Sheet backend.

import { h, fill, replace } from './dom.js';
import { field, errorLine, toast, logo } from './components.js';
import { getState, saveSettings, testConnection } from '../state.js';
import { resetDemo } from '../backend-demo.js';

export const title = 'Set up';
export const live = false;

export function render(view) {
  const s = getState().settings;
  const err = errorLine();
  const name = h('input', { type: 'text', value: s.userName || '', autocomplete: 'name', placeholder: 'Your name' });

  function needName() {
    const v = name.value.trim();
    if (!v) { err.set('Type your name first.'); name.focus(); return ''; }
    err.set('');
    return v;
  }

  const demoBtn = h('button', {
    type: 'button', class: 'btn big-choice',
    onclick: async () => {
      const userName = needName();
      if (!userName) return;
      demoBtn.disabled = true;
      await resetDemo();
      await saveSettings({ mode: 'demo', backendUrl: '', apiKey: '', userName }, { reset: true });
      toast('Demo data loaded');
      replace('#/');
    }
  }, h('strong', null, 'Try with demo data'), h('span', { class: 'hint' }, 'Sample items only. Nothing is sent anywhere.'));

  // Live backend form, shown after tapping "Connect to Google Sheet".
  const url = h('input', { type: 'url', value: s.backendUrl || '', placeholder: 'https://script.google.com/macros/s/.../exec', autocomplete: 'off' });
  const key = h('input', { type: 'password', value: s.apiKey || '', autocomplete: 'off' });
  const result = h('p', { class: 'hint', 'aria-live': 'polite' });
  const save = h('button', { type: 'button', class: 'btn-primary', disabled: true }, 'Save');
  const resetTest = () => { save.disabled = true; result.textContent = ''; result.className = 'hint'; };
  url.addEventListener('input', resetTest);
  key.addEventListener('input', resetTest);
  const test = h('button', {
    type: 'button', class: 'btn',
    onclick: async () => {
      test.disabled = true;
      result.className = 'hint';
      result.textContent = 'Testing…';
      const r = await testConnection({ mode: 'live', backendUrl: url.value.trim(), apiKey: key.value.trim() });
      test.disabled = false;
      result.textContent = r.ok ? 'Connected' : r.reason;
      result.className = r.ok ? 'ok-text' : 'error';
      save.disabled = !r.ok;
    }
  }, 'Test connection');
  save.addEventListener('click', async () => {
    const userName = needName();
    if (!userName) return;
    save.disabled = true;
    await saveSettings({ mode: 'live', backendUrl: url.value.trim(), apiKey: key.value.trim(), userName }, { reset: true });
    replace('#/');
  });
  const liveForm = h('div', { class: 'card stack', hidden: true },
    field('Backend address', url, 'From the Apps Script "Deploy" step.'),
    field('Backend key', key),
    test, result, save);

  const liveBtn = h('button', {
    type: 'button', class: 'btn big-choice',
    onclick: () => { liveForm.hidden = false; url.focus(); }
  }, h('strong', null, 'Connect to Google Sheet'), h('span', { class: 'hint' }, 'For real use. You need the backend address and key.'));

  fill(view, h('div', { class: 'stack' },
    h('div', { class: 'hero' },
      logo(72),
      h('p', { class: 'hero-name' }, 'Wushu Assets'),
      h('p', { class: 'label' }, 'SMU Wushu · Store')),
    h('p', null, 'Data stays on this phone until it syncs with your Google Sheet.'),
    field('Your name', name, 'Shown on every change you make.'),
    err,
    demoBtn,
    liveBtn,
    liveForm));
}
