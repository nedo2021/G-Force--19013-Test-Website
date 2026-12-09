// touch.js — on-screen virtual joysticks for phones and tablets.
// Left stick drives (forward/strafe), right stick rotates. Buttons for intake/score/stop.

export class TouchControls {
  constructor(parent, onButton) {
    this.state = { fwd: 0, strafe: 0, turn: 0, brake: false, boost: false, active: false };
    this.el = document.createElement('div');
    this.el.className = 'touch-ui';
    this.el.innerHTML = `
      <div class="stick left" data-stick="move"><div class="knob"></div><span>DRIVE</span></div>
      <div class="stick right" data-stick="turn"><div class="knob"></div><span>TURN</span></div>
      <div class="touch-btns">
        <button type="button" data-b="intake">Intake</button>
        <button type="button" data-b="score">Score</button>
        <button type="button" data-b="scoreAlt">Alt</button>
        <button type="button" data-b="stop">Stop</button>
      </div>`;
    parent.appendChild(this.el);
    for (const s of this.el.querySelectorAll('.stick')) this.bindStick(s);
    for (const b of this.el.querySelectorAll('[data-b]')) {
      const act = b.dataset.b;
      if (act === 'stop') {
        b.addEventListener('pointerdown', e => { e.preventDefault(); this.state.brake = true; });
        const up = () => { this.state.brake = false; };
        b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
      } else {
        b.addEventListener('pointerdown', e => { e.preventDefault(); onButton(act); });
      }
    }
  }

  bindStick(el) {
    const knob = el.querySelector('.knob');
    const kind = el.dataset.stick;
    let id = null;
    const R = 50;
    const set = (dx, dy) => {
      const m = Math.hypot(dx, dy), k = m > R ? R / m : 1;
      dx *= k; dy *= k;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / R, ny = dy / R;
      if (kind === 'move') { this.state.strafe = Math.abs(nx) < 0.08 ? 0 : nx; this.state.fwd = Math.abs(ny) < 0.08 ? 0 : -ny; }
      else { this.state.turn = Math.abs(nx) < 0.08 ? 0 : nx; }
      this.state.active = !!(this.state.fwd || this.state.strafe || this.state.turn);
    };
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); id = e.pointerId; el.setPointerCapture(id);
      const r = el.getBoundingClientRect();
      set(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    });
    el.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const r = el.getBoundingClientRect();
      set(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    });
    const end = e => { if (e.pointerId === id) { id = null; set(0, 0); } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  setVisible(v) { this.el.style.display = v ? '' : 'none'; if (!v) Object.assign(this.state, { fwd: 0, strafe: 0, turn: 0, brake: false, active: false }); }
}

export function isTouchDevice() {
  return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
}
