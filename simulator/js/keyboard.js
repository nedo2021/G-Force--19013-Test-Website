// keyboard.js — remappable keyboard input. Uses KeyboardEvent.code so layouts don't matter.

const EDGE_ACTIONS = ['reset', 'intake', 'score', 'camera', 'pause', 'scoreAlt', 'interact', 'mechanism', 'nextMech', 'prevMech', 'claw', 'attachment', 'estop'];

export class Keyboard {
  constructor(getKeys) {
    this.getKeys = getKeys;   // () => settings.keys
    this.down = new Set();
    this.handlers = {};
    this.capture = null;      // remap callback
    this.enabled = true;
    window.addEventListener('keydown', e => this.onDown(e));
    window.addEventListener('keyup', e => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }

  on(action, fn) { this.handlers[action] = fn; }

  isTyping(e) {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  }

  onDown(e) {
    if (this.capture) {
      e.preventDefault();
      const cb = this.capture; this.capture = null;
      cb(e.code === 'Escape' ? null : e.code);
      return;
    }
    if (this.isTyping(e) || !this.enabled) return;
    const keys = this.getKeys();
    const action = Object.keys(keys).find(a => keys[a].includes(e.code));
    const act = action;
    if (act) {
      if (['forward', 'back', 'left', 'right', 'stop'].includes(act) || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (EDGE_ACTIONS.includes(act) && !e.repeat && this.handlers[act]) this.handlers[act]();
    }
    this.down.add(e.code);
  }

  pressed(action) {
    const codes = this.getKeys()[action] || [];
    return codes.some(c => this.down.has(c));
  }

  // Returns drive axes in -1..1 (robot-centric).
  axes(sensitivity = 1) {
    if (!this.enabled) return { fwd: 0, strafe: 0, turn: 0, boost: false, brake: false, active: false };
    const fwd = (this.pressed('forward') ? 1 : 0) - (this.pressed('back') ? 1 : 0);
    const strafe = (this.pressed('right') ? 1 : 0) - (this.pressed('left') ? 1 : 0);
    const turn = (this.pressed('rotR') ? 1 : 0) - (this.pressed('rotL') ? 1 : 0);
    const s = Math.min(1, 0.6 + 0.4 * sensitivity);
    return {
      fwd: fwd * s, strafe: strafe * s, turn: turn * Math.min(1, 0.5 + 0.5 * sensitivity),
      boost: this.pressed('boost'), brake: this.pressed('stop'),
      active: !!(fwd || strafe || turn),
    };
  }

  // Held mechanism keys (-1..1).
  mech() {
    if (!this.enabled) return { lift: 0, arm: 0 };
    const v = (a, b) => (this.pressed(a) ? 1 : 0) - (this.pressed(b) ? 1 : 0);
    return { lift: v('liftUp', 'liftDown'), arm: v('armUp', 'armDown') };
  }

  // Wait for the next key press, used by the remap UI.
  captureNext(cb) { this.capture = cb; }
}

export function keyName(code) {
  if (!code) return '—';
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace('Arrow', '↑ ').replace('↑ Up', '↑').replace('↑ Down', '↓')
    .replace('↑ Left', '←').replace('↑ Right', '→').replace('Left', ' L').replace('Right', ' R');
}
