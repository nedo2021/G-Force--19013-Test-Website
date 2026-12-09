// gamepad.js — Gamepad API support (Xbox, DualShock, DualSense, generic USB / Bluetooth pads).
// Detection and hot-plugging, full remapping, dead zones, stick + trigger sensitivity,
// inversion, calibration, safety (stop on disconnect, "arming" so nothing moves until the
// controls are released after a (re)connect or a menu), and menu navigation with the pad.

export function padKind(id = '') {
  const s = id.toLowerCase();
  // Xbox first: "Xbox Wireless Controller" also contains the DualShock name "Wireless Controller"
  if (s.includes('xbox') || s.includes('xinput') || s.includes('045e')) return 'Xbox';
  if (s.includes('dualsense') || s.includes('0ce6') || s.includes('0df2')) return 'DualSense';
  if (s.includes('dualshock') || s.includes('054c') || s.includes('wireless controller')) return 'DualShock';
  return 'Generic';
}

export const BUTTON_NAMES = {
  Xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L-stick', 'R-stick', 'D-up', 'D-down', 'D-left', 'D-right', 'Xbox'],
  DualShock: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-up', 'D-down', 'D-left', 'D-right', 'PS'],
  DualSense: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D-up', 'D-down', 'D-left', 'D-right', 'PS'],
};

export function buttonName(kind, i) {
  if (i == null || i < 0) return '— not set —';
  const n = (BUTTON_NAMES[kind] || BUTTON_NAMES.Xbox)[i];
  return n ? `${n} (${i})` : `Button ${i}`;
}

// Actions that are held (read every frame) rather than fired once on press.
const HELD = ['boost', 'stop', 'accel', 'reverse', 'mechUp', 'mechDown'];
const NEUTRAL_STICK = 0.3, NEUTRAL_TRIGGER = 0.15;

export class GamepadManager {
  constructor(getCfg) {
    this.getCfg = getCfg;         // () => settings.pad
    this.index = null;            // active pad index
    this.prev = [];
    this.handlers = {};
    this.supported = 'getGamepads' in navigator;
    this.lastState = null;
    this.captureCb = null;
    this.armed = false;           // false until every control is released (safety)
    this.menuPrev = {};
    this.menuRepeat = 0;
    window.addEventListener('gamepadconnected', e => {
      if (this.index === null) this.index = e.gamepad.index;
      this.disarm();
      this.emit('connect', e.gamepad);
    });
    window.addEventListener('gamepaddisconnected', e => {
      if (e.gamepad.index === this.index) {
        this.index = null;
        this.prev = [];
        this.lastState = null;
        const other = this.pads()[0];
        if (other) this.index = other.index;
        this.disarm();
        this.emit('disconnect', e.gamepad);
      } else this.emit('disconnect-other', e.gamepad);
    });
  }

  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  emit(ev, arg) { (this.handlers[ev] || []).forEach(f => f(arg)); }

  // Ignore the pad until all sticks, triggers and buttons are released.
  disarm() { this.armed = false; }

  pads() { return this.supported ? Array.from(navigator.getGamepads()).filter(Boolean) : []; }

  active() {
    if (!this.supported) return null;
    const list = navigator.getGamepads();
    if (this.index !== null && list[this.index]) return list[this.index];
    const p = this.pads()[0];
    if (p) { this.index = p.index; this.disarm(); return p; }
    return null;
  }

  // Radial dead zone + sensitivity curve.
  static shape(x, y, dz, sens) {
    const m = Math.hypot(x, y);
    if (m < dz || m === 0) return [0, 0];
    const scaled = Math.min(1, (m - dz) / (1 - dz));
    const curved = Math.pow(scaled, 1 / Math.max(0.3, sens)); // sens > 1 = more responsive near centre
    return [x / m * curved, y / m * curved];
  }

  static shape1(v, dz, sens) {
    const a = Math.abs(v);
    if (a < dz) return 0;
    return Math.sign(v) * Math.pow(Math.min(1, (a - dz) / (1 - dz)), 1 / Math.max(0.3, sens));
  }

  captureNextButton(cb) { this.captureCb = cb; this.captureArm = true; }

  // Record the resting value of every axis (stick drift) — sticks must be untouched.
  calibrate() {
    const p = this.active(); if (!p) return null;
    return Array.from(p.axes).map(v => (Math.abs(v) < 0.25 ? +v.toFixed(3) : 0));
  }

  // Reads one pad with the current mapping. Returns processed values (not armed-gated).
  read(pad, cfg) {
    const ax = pad.axes, bt = pad.buttons, cal = cfg.calib || [];
    const raw = i => (i != null && i >= 0 && ax[i] !== undefined ? Math.max(-1, Math.min(1, ax[i] - (cal[i] || 0))) : 0);
    let [mx, my] = GamepadManager.shape(raw(cfg.axes.moveX), raw(cfg.axes.moveY), cfg.deadzone, cfg.sensitivity);
    let rot = GamepadManager.shape1(raw(cfg.axes.rot), cfg.deadzone, cfg.sensitivity);
    if (cfg.invertX) mx = -mx;
    if (cfg.invertY) my = -my;
    if (cfg.invertR) rot = -rot;
    const val = i => (i != null && i >= 0 && bt[i] ? bt[i].value || (bt[i].pressed ? 1 : 0) : 0);
    const pressed = i => (i != null && i >= 0 && bt[i] ? !!(bt[i].pressed || bt[i].value > 0.5) : false);
    const trig = i => GamepadManager.shape1(val(i), cfg.triggerDeadzone ?? 0.06, cfg.triggerSensitivity ?? 1);
    return { mx, my, rot, accel: trig(cfg.buttons.accel), reverse: trig(cfg.buttons.reverse), pressed, val, rawAxes: Array.from(ax), rawButtons: bt.map(b => b.value) };
  }

  // Is the pad completely at rest? (used for arming)
  neutral(pad, cfg) {
    const cal = cfg.calib || [];
    if (pad.axes.some((v, i) => Math.abs(v - (cal[i] || 0)) > NEUTRAL_STICK)) return false;
    return !pad.buttons.some(b => b.pressed || b.value > NEUTRAL_TRIGGER);
  }

  // Called each frame. `menu` = a menu/dialog is open: the pad navigates it and never drives.
  poll({ menu = false } = {}) {
    const pad = this.active();
    if (!pad) { this.lastState = null; return null; }
    const cfg = this.getCfg();
    const bt = pad.buttons;
    const anyPressed = i => !!(bt[i] && (bt[i].pressed || bt[i].value > 0.5));
    // remap capture: wait for all buttons released, then take the next press
    if (this.captureCb) {
      const any = bt.findIndex((b, i) => anyPressed(i));
      if (this.captureArm) { if (any === -1) this.captureArm = false; }
      else if (any !== -1) { const cb = this.captureCb; this.captureCb = null; cb(any); this.disarm(); }
      this.prev = bt.map((b, i) => anyPressed(i));
      return null;
    }
    const r = this.read(pad, cfg);
    if (!this.armed && this.neutral(pad, cfg)) { this.armed = true; this.emit('armed', pad); }
    const base = { id: pad.id, kind: padKind(pad.id), mapping: pad.mapping, rawAxes: r.rawAxes, rawButtons: r.rawButtons, armed: this.armed };
    if (menu) {
      const pi = cfg.buttons.pause;
      if (pi >= 0 && anyPressed(pi) && !this.prev[pi]) this.emit('button', 'pause'); // Start still toggles pause
      this.menuNav(pad, r);
      this.prev = bt.map((b, i) => anyPressed(i));
      // closing a menu disarms so a held button / stick does not leak into driving
      this.disarm();
      const st = { ...base, fwd: 0, strafe: 0, turn: 0, boost: false, brake: false, mech: 0, menu: true, armed: false };
      this.lastState = st;
      return st;
    }
    if (!this.armed) {
      const st = { ...base, fwd: 0, strafe: 0, turn: 0, boost: false, brake: false, mech: 0, active: false };
      this.prev = bt.map((b, i) => anyPressed(i));
      this.lastState = st;
      return st;
    }
    // edge-triggered buttons (the pause button always works)
    for (const [action, idx] of Object.entries(cfg.buttons)) {
      if (HELD.includes(action) || idx == null || idx < 0) continue;
      const now = anyPressed(idx), was = !!this.prev[idx];
      if (now && !was) this.emit('button', action);
    }
    this.prev = bt.map((b, i) => anyPressed(i));
    // RT accelerates forward, LT reverses (or brakes when you are pushing the stick forward)
    const fwd = Math.max(-1, Math.min(1, -r.my + r.accel - r.reverse));
    const st = {
      ...base,
      fwd, strafe: r.mx, turn: r.rot,
      accel: r.accel, reverse: r.reverse,
      boost: r.pressed(cfg.buttons.boost), brake: r.pressed(cfg.buttons.stop),
      mech: (r.pressed(cfg.buttons.mechUp) ? 1 : 0) - (r.pressed(cfg.buttons.mechDown) ? 1 : 0),
      active: !!(r.mx || r.my || r.rot || r.accel || r.reverse),
    };
    this.lastState = st;
    return st;
  }

  // D-pad / left stick move focus in the open dialog, A clicks, B closes.
  menuNav(pad, r) {
    const now = performance.now();
    const up = r.pressed(12) || r.my < -0.6, down = r.pressed(13) || r.my > 0.6;
    const left = r.pressed(14) || r.mx < -0.6, right = r.pressed(15) || r.mx > 0.6;
    const a = r.pressed(0), b = r.pressed(1);
    const p = this.menuPrev;
    const dir = up ? -1 : down ? 1 : left ? -1 : right ? 1 : 0;
    const fresh = (up && !p.up) || (down && !p.down) || (left && !p.left) || (right && !p.right);
    if (dir && (fresh || now > this.menuRepeat)) {
      this.menuRepeat = now + (fresh ? 420 : 140);
      const root = [...document.querySelectorAll('.modal-back')].pop() || document;
      const items = [...root.querySelectorAll('button:not([disabled]), a[href], select:not([disabled]), input:not([disabled]), [tabindex="0"]')].filter(e => e.offsetParent !== null);
      if (items.length) {
        const i = items.indexOf(document.activeElement);
        const sel = document.activeElement;
        if (sel && sel.tagName === 'SELECT' && (left || right)) {
          sel.selectedIndex = Math.max(0, Math.min(sel.options.length - 1, sel.selectedIndex + dir));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (sel && sel.type === 'range' && (left || right)) {
          sel.value = +sel.value + dir * (+sel.step || 0.05);
          sel.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          // first press in a dialog goes to its main button (e.g. Resume), not the close ✕
          const next = i === -1 ? (items.find(e => e.classList.contains('primary')) || items[0]) : items[(i + dir + items.length) % items.length];
          next.focus(); next.classList.add('pad-focus');
          items.forEach(e => e !== next && e.classList.remove('pad-focus'));
        }
      }
    }
    if (a && !p.a) { const f = document.activeElement; if (f && f !== document.body) { if (f.type === 'checkbox') { f.checked = !f.checked; f.dispatchEvent(new Event('change', { bubbles: true })); f.dispatchEvent(new Event('input', { bubbles: true })); } else f.click(); } }
    if (b && !p.b) { const x = [...document.querySelectorAll('.modal-back')].pop()?.querySelector('.x'); if (x) x.click(); }
    this.menuPrev = { up, down, left, right, a, b };
  }
}
