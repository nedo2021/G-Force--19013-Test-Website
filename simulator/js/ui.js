// ui.js — shared UI pieces: modal dialogs, toasts, the settings screen (with key and
// gamepad remapping) and the live gamepad test screen. Used by the menu and season pages.
import { loadSettings, saveSettings, DEFAULT_KEYS, DEFAULT_PAD, KEY_LABELS, PAD_BUTTON_LABELS } from './storage.js';
import { keyName } from './keyboard.js';
import { buttonName, padKind } from './gamepad.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

let toastBox = null;
export function toast(msg, kind = 'info', ms = 2600) {
  if (!toastBox) { toastBox = el('<div class="toasts" role="status" aria-live="polite"></div>'); document.body.appendChild(toastBox); }
  const t = el(`<div class="toast ${kind}">${esc(msg)}</div>`);
  toastBox.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, ms);
}

// Simple modal. Returns {root, close}. onClose called when dismissed.
export function modal(title, bodyEl, { onClose, wide = false } = {}) {
  const root = el(`<div class="modal-back"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header><h2>${esc(title)}</h2><button type="button" class="x" aria-label="Close">✕</button></header>
    <div class="modal-body"></div></div></div>`);
  root.querySelector('.modal-body').appendChild(bodyEl);
  document.body.appendChild(root);
  const close = () => { root.remove(); window.removeEventListener('keydown', onKey, true); onClose && onClose(); };
  const onKey = e => { if (e.key === 'Escape' && !root.dataset.capturing) { e.stopPropagation(); e.preventDefault(); close(); } };
  window.addEventListener('keydown', onKey, true);
  root.querySelector('.x').onclick = close;
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
  return { root, close };
}

/* ---------------- Settings ---------------- */

export function openSettings({ keyboard, gamepads, onChange } = {}) {
  let s = loadSettings();
  const body = el('<div class="settings"></div>');
  const save = () => { saveSettings(s); onChange && onChange(s); };

  const render = () => {
    body.innerHTML = `
      <div class="tabs" role="tablist">
        <button data-tab="general" class="on">General</button><button data-tab="keys">Keyboard</button><button data-tab="pad">Gamepad</button>
      </div>
      <section data-pane="general">
        <label>Graphics quality <select name="graphics"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
        <label class="chk"><input type="checkbox" name="shadows"> Shadows</label>
        <label class="chk"><input type="checkbox" name="performance"> Performance mode <small>(lower resolution, no shadows, 30 fps cap)</small></label>
        <label>Drive sensitivity <input type="range" name="sensitivity" min="0.4" max="1.6" step="0.05"><output></output></label>
        <label>Robot top speed <input type="range" name="speed" min="0.4" max="1.5" step="0.05"><output></output></label>
        <p class="small">Drivetrain, robot size, weight and mechanisms are in <b>Robot setup</b> (Robot button on a season page, or ROBOT SETUP in the main menu).</p>
        <label>Default camera <select name="camera"><option value="top">Top-down</option><option value="third">Third-person</option><option value="follow">Follow</option><option value="free">Free</option><option value="cinematic">Cinematic</option></select></label>
        <label>Touch joysticks <select name="touch"><option value="auto">Automatic</option><option value="on">Always show</option><option value="off">Hide</option></select></label>
        <label class="chk"><input type="checkbox" name="sound"> Sound</label>
        <label>Volume <input type="range" name="volume" min="0" max="1" step="0.05"><output></output></label>
        <div class="row"><button type="button" data-act="fullscreen">Toggle fullscreen</button><button type="button" data-act="reset-all" class="ghost">Reset all settings</button></div>
        <p class="hint">Settings are saved in this browser only (LocalStorage).</p>
      </section>
      <section data-pane="keys" hidden>
        <p class="hint">Click a key box, then press the new key. Esc cancels. Each action can have two keys.</p>
        <table class="map">${Object.keys(DEFAULT_KEYS).map(a => `<tr><th>${KEY_LABELS[a]}</th>${[0, 1].map(i => `<td><button type="button" class="keycap" data-key="${a}" data-i="${i}">${keyName(s.keys[a][i])}</button></td>`).join('')}</tr>`).join('')}</table>
        <button type="button" data-act="reset-keys" class="ghost">Reset keyboard to defaults</button>
      </section>
      <section data-pane="pad" hidden>
        <div class="pad-status"></div>
        <label>Stick dead zone <input type="range" name="pad.deadzone" min="0" max="0.4" step="0.01"><output></output></label>
        <label>Stick sensitivity <input type="range" name="pad.sensitivity" min="0.5" max="2" step="0.05"><output></output></label>
        <label>Trigger dead zone <input type="range" name="pad.triggerDeadzone" min="0" max="0.4" step="0.01"><output></output></label>
        <label>Trigger sensitivity <input type="range" name="pad.triggerSensitivity" min="0.5" max="2" step="0.05"><output></output></label>
        <label class="chk"><input type="checkbox" name="pad.invertX"> Invert strafe (left stick X)</label>
        <label class="chk"><input type="checkbox" name="pad.invertY"> Invert drive (left stick Y)</label>
        <label class="chk"><input type="checkbox" name="pad.invertR"> Invert rotation</label>
        <div class="row wrap"><button type="button" data-act="calib">Calibrate sticks</button><span class="small calib-info">${(s.pad.calib || []).some(v => v) ? 'Calibrated: ' + s.pad.calib.map(v => (+v).toFixed(2)).join(' / ') : 'Not calibrated (no stick drift correction).'}</span></div>
        <h3>Axes</h3>
        <table class="map">
          ${['moveX', 'moveY', 'rot'].map(a => `<tr><th>${{ moveX: 'Left stick X · strafe', moveY: 'Left stick Y · drive', rot: 'Right stick X · rotate' }[a]}</th><td><select data-axis="${a}">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<option value="${i}">Axis ${i}</option>`).join('')}</select></td></tr>`).join('')}
        </table>
        <h3>Buttons</h3>
        <p class="small">Click a box, then press the button on the controller. Mechanism controls only act if your robot (Robot setup) has that mechanism. Menus are always navigated with the D-pad / left stick, A to confirm and B to go back.</p>
        <table class="map">
          ${Object.keys(DEFAULT_PAD.buttons).map(b => `<tr><th>${PAD_BUTTON_LABELS[b]}</th><td><button type="button" class="keycap" data-pad="${b}">${buttonName(currentKind(gamepads), s.pad.buttons[b])}</button></td><td><button type="button" class="ghost sm" data-unpad="${b}" title="Unassign">✕</button></td></tr>`).join('')}
        </table>
        <div class="row"><button type="button" data-act="pad-test">Open controller test screen</button><button type="button" data-act="reset-pad" class="ghost">Reset gamepad to defaults</button></div>
      </section>`;
    // values
    body.querySelectorAll('[name]').forEach(inp => {
      const path = inp.name.split('.');
      const v = path.length === 2 ? s[path[0]][path[1]] : s[path[0]];
      if (inp.type === 'checkbox') inp.checked = !!v; else inp.value = v;
      const out = inp.parentElement.querySelector('output');
      const show = () => { if (out) out.textContent = inp.name === 'volume' ? Math.round(inp.value * 100) + '%' : (+inp.value).toFixed(2); };
      show();
      inp.addEventListener('input', () => {
        const val = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value;
        if (path.length === 2) s[path[0]][path[1]] = val; else s[path[0]] = val;
        show(); save();
      });
    });
    body.querySelectorAll('[data-axis]').forEach(sel => {
      sel.value = s.pad.axes[sel.dataset.axis];
      sel.onchange = () => { s.pad.axes[sel.dataset.axis] = +sel.value; save(); };
    });
    body.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
      body.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
      body.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.tab);
    });
    body.querySelectorAll('[data-key]').forEach(btn => btn.onclick = () => {
      if (!keyboard) { toast('Key remapping works on season pages and the main menu.', 'warn'); return; }
      btn.textContent = 'Press a key…'; btn.classList.add('wait');
      const back = btn.closest('.modal-back'); back.dataset.capturing = '1';
      keyboard.captureNext(code => {
        delete back.dataset.capturing;
        if (code) {
          // remove the key from any other action so one key never does two things
          for (const a of Object.keys(s.keys)) s.keys[a] = s.keys[a].map(c => (c === code ? undefined : c)).filter(Boolean);
          const arr = s.keys[btn.dataset.key];
          arr[+btn.dataset.i] = code;
          s.keys[btn.dataset.key] = arr.filter(Boolean);
          save();
        }
        render(); body.querySelector('[data-tab="keys"]').click();
      });
    });
    body.querySelectorAll('[data-pad]').forEach(btn => btn.onclick = () => {
      if (!gamepads || !gamepads.active()) { toast('Connect a gamepad and press any button on it first.', 'warn'); return; }
      btn.textContent = 'Press a pad button…'; btn.classList.add('wait');
      gamepads.captureNextButton(i => {
        // one button = one action: unassign it from any other action
        for (const a of Object.keys(s.pad.buttons)) if (s.pad.buttons[a] === i) s.pad.buttons[a] = -1;
        s.pad.buttons[btn.dataset.pad] = i; save(); render(); body.querySelector('[data-tab="pad"]').click();
      });
    });
    body.querySelectorAll('[data-unpad]').forEach(btn => btn.onclick = () => { s.pad.buttons[btn.dataset.unpad] = -1; save(); render(); body.querySelector('[data-tab="pad"]').click(); });
    body.querySelector('[data-act="calib"]').onclick = () => {
      if (!gamepads || !gamepads.active()) { toast('Connect a gamepad and press any button on it first.', 'warn'); return; }
      toast('Hands off the sticks…', 'info', 1200);
      setTimeout(() => { const c = gamepads.calibrate(); if (!c) return; s.pad.calib = c; save(); render(); body.querySelector('[data-tab="pad"]').click(); toast('Sticks calibrated.', 'ok'); }, 1200);
    };
    body.querySelector('[data-act="reset-keys"]').onclick = () => { s.keys = JSON.parse(JSON.stringify(DEFAULT_KEYS)); save(); render(); body.querySelector('[data-tab="keys"]').click(); };
    body.querySelector('[data-act="reset-pad"]').onclick = () => { s.pad = JSON.parse(JSON.stringify(DEFAULT_PAD)); save(); render(); body.querySelector('[data-tab="pad"]').click(); };
    body.querySelector('[data-act="reset-all"]').onclick = () => { if (confirm('Reset all simulator settings to defaults?')) { const name = s.playerName; s = loadSettingsDefaults(); s.playerName = name; save(); render(); } };
    body.querySelector('[data-act="fullscreen"]').onclick = toggleFullscreen;
    body.querySelector('[data-act="pad-test"]').onclick = () => openPadTest(gamepads);
    const ps = body.querySelector('.pad-status');
    const upd = () => {
      if (!document.body.contains(ps)) return;
      const pads = gamepads ? gamepads.pads() : [];
      ps.innerHTML = !('getGamepads' in navigator) ? '<b class="bad">This browser has no Gamepad API.</b>'
        : pads.length ? pads.map(p => `<div><b class="ok">● Connected:</b> ${esc(p.id)} <small>(${padKind(p.id)}, mapping: ${p.mapping || 'non-standard'})</small></div>`).join('')
        : '<b class="warn">No gamepad detected.</b> Plug one in (or pair it) and press any button — browsers only report a pad after a button press.';
      setTimeout(upd, 800);
    };
    upd();
  };
  render();
  return modal('Settings', body, { wide: true });
}

function loadSettingsDefaults() {
  localStorage.removeItem('gforce-sim:settings');
  return loadSettings();
}

function currentKind(gp) { const p = gp && gp.active(); return p ? padKind(p.id) : 'Xbox'; }

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => toast('Fullscreen was blocked by the browser.', 'warn'));
}

/* ---------------- Gamepad test screen ---------------- */

export function openPadTest(gamepads) {
  const body = el('<div class="padtest"><p class="hint">Move the sticks and press buttons. Bars show raw values (before dead zone and calibration). Pressed buttons show their mapped action below.</p><div class="pt-live"></div></div>');
  const live = body.querySelector('.pt-live');
  let raf = 0;
  const draw = () => {
    if (!gamepads || !('getGamepads' in navigator)) { live.innerHTML = '<b class="bad">This browser has no Gamepad API.</b>'; return; }
    if (!gamepads.loopOwned) gamepads.poll();
    const pads = gamepads.pads();
    if (!pads.length) live.innerHTML = '<b class="warn">No gamepad detected yet. Press any button on the controller.</b>';
    else {
      const s = loadSettings();
      live.innerHTML = pads.map(p => {
        const kind = padKind(p.id);
        return `<div class="pt-pad"><h3>${esc(p.id)}</h3><small>${kind} · mapping: ${p.mapping || 'non-standard'} · index ${p.index}${p.index === gamepads.index ? ' · <b class="ok">ACTIVE</b>' : ''}</small>
          <div class="pt-axes">${p.axes.map((v, i) => `<div><span>Axis ${i}</span><meter min="-1" max="1" value="${v.toFixed(2)}"></meter><code>${v.toFixed(2)}</code>${Math.abs(v) < s.pad.deadzone ? '<em>dead</em>' : ''}</div>`).join('')}</div>
          <div class="pt-btns">${p.buttons.map((b, i) => `<span class="${b.pressed || b.value > 0.5 ? 'on' : ''}" title="${esc(buttonName(kind, i))}">${esc(buttonName(kind, i))}${b.value > 0 && b.value < 1 ? ' ' + b.value.toFixed(2) : ''}</span>`).join('')}</div></div>`;
      }).join('');
      const st = gamepads.lastState;
      if (st) live.insertAdjacentHTML('beforeend', st.menu ? '<p class="small">Driving output is paused while a menu is open (this screen is a menu). Close it to drive; the pad re-arms once every control is released.</p>'
        : `<p><b>Processed output:</b> ${st.armed ? '<b class="ok">armed</b>' : '<b class="warn">not armed — release every control</b>'} · drive ${st.fwd.toFixed(2)} · strafe ${st.strafe.toFixed(2)} · turn ${st.turn.toFixed(2)} · RT ${(st.accel || 0).toFixed(2)} · LT ${(st.reverse || 0).toFixed(2)}${st.mech ? ' · mechanism ' + (st.mech > 0 ? 'up' : 'down') : ''}${st.boost ? ' · BOOST' : ''}</p>`);
      const s2 = loadSettings();
      live.insertAdjacentHTML('beforeend', `<p class="small"><b>Live actions:</b> ${Object.entries(s2.pad.buttons).filter(([, i]) => i >= 0 && pads[0].buttons[i] && (pads[0].buttons[i].pressed || pads[0].buttons[i].value > 0.5)).map(([a]) => esc(PAD_BUTTON_LABELS[a] || a)).join(', ') || 'none pressed'}</p>`);
    }
    raf = requestAnimationFrame(draw);
  };
  draw();
  const m = modal('Controller test', body, { wide: true, onClose: () => cancelAnimationFrame(raf) });
  m.root.classList.add('padtest-back'); // the pad is read live here instead of navigating the dialog
  return m;
}
