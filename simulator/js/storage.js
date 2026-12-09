// storage.js — LocalStorage helpers, settings, saved paths, leaderboard and progress.
// Everything stays in this browser. Nothing is sent anywhere.

const NS = 'gforce-sim:';

function safeParse(text, fallback) {
  try { return text == null ? fallback : JSON.parse(text); } catch { return fallback; }
}

export const store = {
  available: (() => {
    try { localStorage.setItem(NS + '_t', '1'); localStorage.removeItem(NS + '_t'); return true; } catch { return false; }
  })(),
  get(key, fallback = null) {
    if (!this.available) return fallback;
    return safeParse(localStorage.getItem(NS + key), fallback);
  },
  set(key, value) {
    if (!this.available) return false;
    try { localStorage.setItem(NS + key, JSON.stringify(value)); return true; } catch { return false; }
  },
  remove(key) { if (this.available) localStorage.removeItem(NS + key); },
};

/* ---------------- Settings ---------------- */

export const DEFAULT_KEYS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  rotL: ['KeyQ'],
  rotR: ['KeyE'],
  stop: ['Space'],
  boost: ['ShiftLeft', 'ShiftRight'],
  reset: ['KeyR'],
  intake: ['KeyF'],
  score: ['KeyG'],
  scoreAlt: ['KeyH'],
  camera: ['KeyC'],
  pause: ['Escape', 'KeyP'],
  interact: ['KeyX'],
  mechanism: ['KeyM'],
  nextMech: ['KeyN'],
  prevMech: [],
  liftUp: ['KeyU'],
  liftDown: ['KeyJ'],
  armUp: ['KeyI'],
  armDown: ['KeyK'],
  claw: ['KeyV'],
  attachment: ['KeyT'],
  estop: ['KeyB'],
};

export const KEY_LABELS = {
  forward: 'Drive forward', back: 'Drive back', left: 'Strafe left', right: 'Strafe right',
  rotL: 'Rotate left', rotR: 'Rotate right', stop: 'Stop (brake)', boost: 'Boost',
  reset: 'Reset robot', intake: 'Intake / pick up', score: 'Score / release', scoreAlt: 'Score (alternate, e.g. low basket / low chamber)',
  camera: 'Next camera', pause: 'Pause menu',
  interact: 'Interact (smart: pick up / score / open gate)', mechanism: 'Activate selected mechanism', nextMech: 'Select next mechanism', prevMech: 'Select previous mechanism',
  liftUp: 'Lift up (hold)', liftDown: 'Lift down (hold)', armUp: 'Arm up (hold)', armDown: 'Arm down (hold)',
  claw: 'Claw grab / release', attachment: 'Deploy / retract attachment', estop: 'Emergency stop (toggle)',
};

// Standard Gamepad API layout indices (Xbox names; DualShock/DualSense map to the same positions:
// A=Cross, B=Circle, X=Square, Y=Triangle, LB/RB=L1/R1, LT/RT=L2/R2, View=Share/Create, Menu=Options).
// -1 = not assigned. Triggers (accel / reverse) are read as analog values.
export const PAD_VERSION = 2;
export const DEFAULT_PAD = {
  version: PAD_VERSION,
  deadzone: 0.12,
  sensitivity: 1,
  triggerDeadzone: 0.06,
  triggerSensitivity: 1,
  invertX: false,
  invertY: false,
  invertR: false,
  calib: [],                 // resting offset per axis, from "Calibrate"
  axes: { moveX: 0, moveY: 1, rot: 2 },
  buttons: {
    interact: 0, back: 1, mechanism: 2, camera: 3, prevMech: 4, boost: 5, reverse: 6, accel: 7,
    estop: 8, pause: 9, reset: 11, mechUp: 12, mechDown: 13, nextMech: 15,
    intake: -1, score: -1, scoreAlt: -1, claw: -1, attachment: -1, stop: -1,
  },
};

export const PAD_BUTTON_LABELS = {
  interact: 'Interact / confirm (pick up, score, open gate) (default A)', back: 'Back (closes menus; drops nothing) (default B)', mechanism: 'Activate selected mechanism (default X)',
  camera: 'Next camera (default Y)', prevMech: 'Previous mechanism (default LB)', nextMech: 'Next mechanism (default D-pad right)', boost: 'Boost (hold) (default RB)',
  reverse: 'Reverse / brake (analog) (default LT)', accel: 'Accelerate (analog) (default RT)', estop: 'Emergency stop (toggle) (default View / Share)', pause: 'Pause menu (default Start)',
  reset: 'Reset robot (default R-stick click)', mechUp: 'Selected mechanism up (hold) (default D-pad up)', mechDown: 'Selected mechanism down (hold) (default D-pad down)',
  intake: 'Intake (direct)', score: 'Score / release (direct)', scoreAlt: 'Score alternate (direct)', claw: 'Claw (direct)', attachment: 'Attachment (direct)', stop: 'Stop / brake (hold)',
};

export const DEFAULT_SETTINGS = {
  graphics: 'high',        // low | medium | high
  shadows: true,
  performance: false,      // lower resolution, no shadows, 30 fps cap
  sensitivity: 1,          // keyboard/touch turn + drive sensitivity
  speed: 1,                // robot top-speed multiplier
  sound: true,
  volume: 0.6,
  drivetrain: 'mecanum',   // mecanum | tank
  camera: 'third',
  touch: 'auto',           // auto | on | off
  playerName: '',
  keys: DEFAULT_KEYS,
  pad: DEFAULT_PAD,
};

function deepMerge(base, extra) {
  if (Array.isArray(base)) return Array.isArray(extra) ? extra.slice() : base.slice();
  if (typeof base !== 'object' || base === null) return extra === undefined ? base : extra;
  const out = {};
  for (const k of Object.keys(base)) out[k] = deepMerge(base[k], extra ? extra[k] : undefined);
  return out;
}

export function loadSettings() {
  const raw = store.get('settings', {}) || {};
  // gamepad mapping v1 used different button meanings: start from the new defaults
  if (raw.pad && raw.pad.version !== PAD_VERSION) delete raw.pad;
  return deepMerge(DEFAULT_SETTINGS, raw);
}

export function saveSettings(s) {
  store.set('settings', s);
  window.dispatchEvent(new CustomEvent('sim-settings', { detail: s }));
}

/* ---------------- Paths (per season) ---------------- */

export function loadPaths(season) { return store.get('paths:' + season, []); }
export function savePaths(season, paths) { return store.set('paths:' + season, paths); }

/* ---------------- Leaderboard + progress (local only) ---------------- */

export function loadBoard() { return store.get('leaderboard', []); }

export function addBoardEntry(entry) {
  const board = loadBoard();
  board.push({ ...entry, date: new Date().toISOString() });
  board.sort((a, b) => (b.score - a.score) || (a.time ?? 0) - (b.time ?? 0));
  store.set('leaderboard', board.slice(0, 200));
  return board;
}

export function clearBoard() { store.set('leaderboard', []); }

export function loadProgress() { return store.get('progress', {}); }

export function markProgress(key, data) {
  const p = loadProgress();
  const prev = p[key] || {};
  p[key] = { ...prev, ...data, best: Math.max(prev.best ?? -Infinity, data.best ?? -Infinity) };
  if (!isFinite(p[key].best)) delete p[key].best;
  store.set('progress', p);
  return p;
}
