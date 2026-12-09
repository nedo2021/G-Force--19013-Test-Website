// camera.js — five camera modes: top-down, third-person, follow, free, cinematic.
import * as THREE from 'three';

export const CAMERA_MODES = [
  { id: 'top', label: 'Top-down' },
  { id: 'third', label: 'Third-person' },
  { id: 'follow', label: 'Follow' },
  { id: 'free', label: 'Free' },
  { id: 'cinematic', label: 'Cinematic' },
];

export class CameraRig {
  constructor(dom) {
    this.dom = dom;
    this.persp = new THREE.PerspectiveCamera(50, 1, 1, 3000);
    this.ortho = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 2000);
    this.mode = 'third';
    this.aspect = 1;
    this.t = 0;
    this.followPos = new THREE.Vector3(0, 80, 160);
    this.look = new THREE.Vector3();
    // free-camera orbit state
    this.free = { target: new THREE.Vector3(0, 0, 0), yaw: 0.6, pitch: 0.7, dist: 230 };
    this.topZoom = 1;
    this.lockFreeInput = false;
    this.bindFree();
    this.persp.position.set(0, 160, 220);
    this.persp.lookAt(0, 0, 0);
  }

  get camera() { return this.mode === 'top' ? this.ortho : this.persp; }

  setMode(mode) {
    if (mode === 'free' && this.mode !== 'free') {
      // start the free camera from where we are looking now
      const p = this.persp.position, tgt = this.look.clone();
      const off = p.clone().sub(tgt);
      this.free.target.copy(tgt);
      this.free.dist = Math.max(30, off.length());
      this.free.yaw = Math.atan2(off.x, off.z);
      this.free.pitch = Math.asin(Math.min(0.99, Math.max(0.05, off.y / this.free.dist)));
    }
    this.mode = mode;
  }

  resize(w, h) {
    this.aspect = w / h;
    this.persp.aspect = this.aspect;
    this.persp.updateProjectionMatrix();
    this.updateOrtho();
  }

  updateOrtho() {
    const half = 84 / this.topZoom; // fits the 144 in field plus a margin
    let hw, hh;
    if (this.aspect >= 1) { hh = half; hw = half * this.aspect; } else { hw = half; hh = half / this.aspect; }
    this.ortho.left = -hw; this.ortho.right = hw;
    this.ortho.top = hh; this.ortho.bottom = -hh;
    this.ortho.position.set(0, 400, 0);
    this.ortho.up.set(0, 0, -1);
    this.ortho.lookAt(0, 0, 0);
    this.ortho.updateProjectionMatrix();
  }

  bindFree() {
    const d = this.dom;
    let drag = null;
    d.addEventListener('contextmenu', e => { if (this.mode === 'free') e.preventDefault(); });
    d.addEventListener('pointerdown', e => {
      if (this.mode !== 'free' || this.lockFreeInput) return;
      drag = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey };
      d.setPointerCapture(e.pointerId);
    });
    d.addEventListener('pointermove', e => {
      if (!drag || this.mode !== 'free') return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.button === 2 || drag.shift) {
        const s = this.free.dist / 600;
        const right = new THREE.Vector3(Math.cos(this.free.yaw), 0, -Math.sin(this.free.yaw));
        const fwd = new THREE.Vector3(Math.sin(this.free.yaw), 0, Math.cos(this.free.yaw));
        this.free.target.addScaledVector(right, -dx * s).addScaledVector(fwd, -dy * s);
      } else {
        this.free.yaw -= dx * 0.006;
        this.free.pitch = Math.min(1.5, Math.max(0.05, this.free.pitch + dy * 0.005));
      }
    });
    const end = () => { drag = null; };
    d.addEventListener('pointerup', end);
    d.addEventListener('pointercancel', end);
    d.addEventListener('wheel', e => {
      if (this.mode === 'free') {
        e.preventDefault();
        this.free.dist = Math.min(900, Math.max(20, this.free.dist * Math.exp(e.deltaY * 0.001)));
      } else if (this.mode === 'top' && !this.lockTopZoom) {
        e.preventDefault();
        this.topZoom = Math.min(4, Math.max(0.6, this.topZoom * Math.exp(-e.deltaY * 0.001)));
        this.updateOrtho();
      }
    }, { passive: false });
  }

  update(dt, robot) {
    this.t += dt;
    const cam = this.persp;
    const rx = robot.x, rz = robot.z;
    const [fx, fz] = robot.forward();
    if (this.mode === 'top') { this.look.set(0, 0, 0); return; }
    if (this.mode === 'third') {
      // locked behind the robot, turns with it
      const pos = new THREE.Vector3(rx - fx * 42, 30 + robot.lift, rz - fz * 42);
      cam.position.lerp(pos, Math.min(1, dt * 10));
      this.look.set(rx + fx * 30, 6, rz + fz * 30);
      cam.lookAt(this.look);
    } else if (this.mode === 'follow') {
      // chase camera from the audience side; lags behind and does not spin with the robot
      const want = new THREE.Vector3(rx * 0.6, 95, rz + 120);
      this.followPos.lerp(want, Math.min(1, dt * 2.2));
      cam.position.copy(this.followPos);
      this.look.lerp(new THREE.Vector3(rx, 4, rz), Math.min(1, dt * 4));
      cam.lookAt(this.look);
    } else if (this.mode === 'free') {
      const f = this.free;
      cam.position.set(
        f.target.x + f.dist * Math.cos(f.pitch) * Math.sin(f.yaw),
        f.target.y + f.dist * Math.sin(f.pitch),
        f.target.z + f.dist * Math.cos(f.pitch) * Math.cos(f.yaw));
      this.look.copy(f.target);
      cam.lookAt(f.target);
    } else if (this.mode === 'cinematic') {
      // slow sweeping orbit that keeps the robot in frame
      const a = this.t * 0.12;
      const r = 150 + Math.sin(this.t * 0.21) * 40;
      const h = 55 + Math.sin(this.t * 0.17) * 30;
      cam.position.lerp(new THREE.Vector3(Math.sin(a) * r, h, Math.cos(a) * r), Math.min(1, dt * 1.5));
      this.look.lerp(new THREE.Vector3(rx * 0.7, 6, rz * 0.7), Math.min(1, dt * 2));
      cam.lookAt(this.look);
    }
  }
}
