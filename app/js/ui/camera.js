// In-app camera: full-screen live preview that uses the back lens, a shutter, Switch camera,
// and "Choose from gallery". Falls back to the phone's own camera (file input) when the
// browser cannot open the camera. Phone camera apps ignore capture="environment", so this
// is the only reliable way to get the back lens.
//
// takePhoto({ title }) resolves with a JPEG File (or Blob), or null when cancelled.
// Call it from a tap. A newer call closes an older one.

import { h } from './dom.js';

const FACING_KEY = 'camera.facing';
const NO_CAMERA = 'Camera not available. Use the phone camera instead.';

function savedFacing() {
  try { return localStorage.getItem(FACING_KEY) === 'user' ? 'user' : 'environment'; } catch (e) { return 'environment'; }
}

function saveFacing(facing) {
  try { localStorage.setItem(FACING_KEY, facing); } catch (e) { /* private mode */ }
}

function constraints(facing, exact) {
  return {
    video: { facingMode: exact ? { exact: facing } : { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
    audio: false
  };
}

function stopStream(stream) {
  if (stream) stream.getTracks().forEach((t) => t.stop());
}

function streamFacing(stream) {
  const track = stream && stream.getVideoTracks()[0];
  try { return (track && track.getSettings && track.getSettings().facingMode) || ''; } catch (e) { return ''; }
}

// Asks for the camera. When the back lens was asked for but the front one came, stops it
// (many phones cannot open two cameras at once) and asks once more for the back lens only.
async function openStream(facing) {
  const md = navigator.mediaDevices;
  const stream = await md.getUserMedia(constraints(facing, false));
  if (facing !== 'environment' || streamFacing(stream) !== 'user') return stream;
  stopStream(stream);
  try {
    return await md.getUserMedia(constraints('environment', true));
  } catch (e) {
    return md.getUserMedia(constraints(facing, false));
  }
}

function asFile(blob) {
  try { return new File([blob], 'photo-' + Date.now() + '.jpg', { type: 'image/jpeg' }); } catch (e) { return blob; }
}

let dropOpen = null;

export function takePhoto({ title } = {}) {
  if (dropOpen) dropOpen();
  return new Promise((resolve) => {
    let done = false;
    let stream = null;
    let gen = 0;
    let busy = false;
    let facing = savedFacing();

    const video = h('video', { class: 'camera-video', playsinline: true, muted: true, autoplay: true });
    video.muted = true;
    const flash = h('div', { class: 'camera-flash', 'aria-hidden': 'true' });
    const fileInput = h('input', { type: 'file', accept: 'image/*', class: 'file-input', 'aria-hidden': 'true', tabindex: '-1' });
    const cancelBtn = h('button', { type: 'button', class: 'camera-btn', onclick: () => finish(null) }, 'Cancel');
    const switchBtn = h('button', { type: 'button', class: 'camera-btn', 'aria-label': 'Switch camera', onclick: () => switchCamera() }, 'Switch camera');
    const shutter = h('button', { type: 'button', class: 'camera-shutter', 'aria-label': 'Take photo', 'aria-disabled': 'true', onclick: () => shoot() });
    const gallery = h('button', { type: 'button', class: 'camera-gallery', onclick: () => openPicker(false) }, 'Choose from gallery');
    const phoneBtn = h('button', { type: 'button', class: 'btn-primary', onclick: () => openPicker(true) }, 'Use phone camera');
    const msg = h('div', { class: 'camera-msg', role: 'alert', hidden: true }, h('p', null, NO_CAMERA), phoneBtn);

    const dlg = h('dialog', { class: 'camera', 'aria-modal': 'true', 'aria-label': title || 'Camera' },
      video, flash,
      h('div', { class: 'camera-top' }, cancelBtn, switchBtn),
      msg,
      h('div', { class: 'camera-bottom' }, gallery, shutter),
      fileInput);

    function finish(result) {
      if (done) return;
      done = true;
      gen += 1;
      stopStream(stream);
      stream = null;
      video.srcObject = null;
      window.removeEventListener('hashchange', onRoute);
      if (dropOpen === drop) dropOpen = null;
      try { if (dlg.open) dlg.close(); } catch (e) { /* already gone */ }
      dlg.remove();
      resolve(result || null);
    }
    const drop = () => finish(null);
    const onRoute = () => finish(null);

    function setReady(ready) {
      shutter.setAttribute('aria-disabled', ready ? 'false' : 'true');
    }

    function showFallback() {
      stopStream(stream);
      stream = null;
      video.srcObject = null;
      setReady(false);
      shutter.hidden = true;
      switchBtn.hidden = true;
      msg.hidden = false;
      phoneBtn.focus();
    }

    async function start(want) {
      const mine = ++gen;
      setReady(false);
      stopStream(stream);
      stream = null;
      let next;
      try {
        next = await openStream(want);
      } catch (e) {
        if (!done && mine === gen) showFallback();
        return false;
      }
      if (done || mine !== gen) { stopStream(next); return false; }
      stream = next;
      facing = want;
      video.srcObject = next;
      const p = video.play();
      if (p && p.catch) p.catch(() => {});
      return true;
    }

    async function switchCamera() {
      if (busy || done) return;
      busy = true;
      const want = facing === 'user' ? 'environment' : 'user';
      saveFacing(want);
      await start(want);
      busy = false;
    }

    async function shoot() {
      if (busy || done || !stream || !video.videoWidth) return;
      busy = true;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      flash.classList.remove('on');
      void flash.offsetWidth; // restart the flash animation
      flash.classList.add('on');
      try { if (navigator.vibrate) navigator.vibrate(20); } catch (e) { /* not supported */ }
      const [blob] = await Promise.all([
        new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9)),
        new Promise((res) => setTimeout(res, 120))
      ]);
      busy = false;
      if (done) return;
      if (!blob) return; // keep the camera open; the user can try again
      finish(asFile(blob));
    }

    function openPicker(useCamera) {
      if (useCamera) fileInput.setAttribute('capture', 'environment');
      else fileInput.removeAttribute('capture');
      fileInput.value = '';
      fileInput.click();
    }

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (file) finish(file);
    });
    video.addEventListener('loadedmetadata', () => { if (!done && stream) setReady(true); });
    video.addEventListener('resize', () => { if (!done && stream && video.videoWidth) setReady(true); });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    dlg.addEventListener('close', () => finish(null));

    dropOpen = drop;
    window.addEventListener('hashchange', onRoute);
    document.body.append(dlg);
    dlg.showModal();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showFallback();
    } else {
      shutter.focus();
      start(facing);
    }
  });
}
