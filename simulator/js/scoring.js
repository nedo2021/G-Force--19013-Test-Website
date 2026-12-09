// scoring.js — game pieces, intake/score actions and the match clock + score log.
// Point VALUES come from each season's official manual (see the season file).
// HOW actions are simulated (e.g. "press Score near the goal") is a simulator simplification.
import * as THREE from 'three';
import { pieceMesh } from './scene.js';
import { pointInPoly, circlePoly } from './physics.js';

/* ---------------- Pieces ---------------- */

export class PieceSet {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.group = new THREE.Group(); scene.add(this.group);
    this.list = world.pieces;
    this.flying = [];
  }

  add({ kind, color, type, x, z, y, r, rotY = 0, locked = false, meta = {} }) {
    const mesh = pieceMesh(kind, color);
    const p = { kind, color, type, x, z, y: y ?? r, r, vx: 0, vz: 0, held: false, removed: false, locked, meta, mesh, rotY };
    if (kind === 'hex') p.y = y ?? 0.25;
    if (kind === 'sample') p.y = y ?? 0.75;
    mesh.rotation.y = rotY;
    this.group.add(mesh);
    this.list.push(p);
    this.sync(p);
    return p;
  }

  remove(p) { p.removed = true; this.group.remove(p.mesh); }

  clear() {
    for (const p of this.list) this.group.remove(p.mesh);
    this.list.length = 0; this.flying.length = 0;
  }

  sync(p) {
    if (p.held || p.removed) return;
    p.mesh.position.set(p.x, p.y, p.z);
    if (p.kind.startsWith('ball') && !p.locked) {
      // roll the ball visually
      p.mesh.rotation.x += p.vz * 0.016 / p.r; p.mesh.rotation.z -= p.vx * 0.016 / p.r;
    }
  }

  // Animate a piece along an arc to a 3D point, then call done().
  flyTo(p, to, { dur = 0.6, arc = 18, done } = {}) {
    p.held = false; p.locked = true;
    if (p.mesh.parent !== this.group) {
      const wp = new THREE.Vector3(); p.mesh.getWorldPosition(wp);
      this.group.attach(p.mesh); p.x = wp.x; p.y = wp.y; p.z = wp.z;
    }
    this.flying.push({ p, from: new THREE.Vector3(p.x, p.y, p.z), to: new THREE.Vector3(...to), t: 0, dur, arc, done });
  }

  update(dt) {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.t += dt / f.dur;
      const k = Math.min(1, f.t);
      const pos = f.from.clone().lerp(f.to, k);
      pos.y += Math.sin(Math.PI * k) * f.arc;
      f.p.mesh.position.copy(pos);
      f.p.x = pos.x; f.p.y = pos.y; f.p.z = pos.z;
      if (k >= 1) { this.flying.splice(i, 1); f.done && f.done(f.p); }
    }
    for (const p of this.list) if (!p.locked) this.sync(p);
  }

  free() { return this.list.filter(p => !p.held && !p.removed && !p.locked); }
}

/* ---------------- Robot <-> piece actions ---------------- */

// Pieces in front of the intake, within reach.
export function piecesInReach(robot, pieces, reach = 9, filter = () => true) {
  const [fx, fz] = robot.forward(), [rx, rz] = robot.right();
  const half = robot.size / 2;
  const out = [];
  for (const p of pieces.free()) {
    if (!filter(p)) continue;
    const dx = p.x - robot.x, dz = p.z - robot.z;
    const along = dx * fx + dz * fz, side = dx * rx + dz * rz;
    if (along > half - 3 && along < half + reach + p.r && Math.abs(side) < half - 1 + p.r * 0.6) out.push({ p, d: along });
  }
  return out.sort((a, b) => a.d - b.d).map(o => o.p);
}

export function holdPiece(robot, p) {
  p.held = true; p.locked = false;
  robot.held.push(p);
  robot.holdAnchor.add(p.mesh);
  layoutHeld(robot);
}

export function layoutHeld(robot) {
  robot.held.forEach((p, i) => {
    const n = robot.held.length;
    p.mesh.position.set((i - (n - 1) / 2) * Math.min(5.5, (robot.size - 4) / Math.max(1, n)), p.kind === 'hex' ? 0.3 + i * 0.6 : p.r, 0);
    if (p.kind === 'hex') p.mesh.position.x = 0;
  });
}

export function takeHeld(robot, pred = () => true) {
  const i = robot.held.findIndex(pred);
  if (i < 0) return null;
  const [p] = robot.held.splice(i, 1);
  layoutHeld(robot);
  return p;
}

// Drop a held piece on the floor in front of the robot.
export function dropPiece(robot, pieces, p) {
  const [fx, fz] = robot.forward();
  const d = robot.size / 2 + p.r + 1.5;
  const wp = new THREE.Vector3(); p.mesh.getWorldPosition(wp);
  pieces.group.attach(p.mesh);
  p.x = robot.x + fx * d; p.z = robot.z + fz * d;
  p.y = p.kind === 'hex' ? 0.25 : p.kind === 'sample' ? 0.75 : p.r;
  p.held = false; p.locked = false; p.vx = fx * 10; p.vz = fz * 10;
  p.mesh.rotation.set(0, robot.h, 0);
  return p;
}

/* ---------------- Zone helpers for scoring ---------------- */

export const inZone = (x, z, poly) => pointInPoly(x, z, poly);
export const pieceTouchesZone = (p, poly) => pointInPoly(p.x, p.z, poly) || !!circlePoly(p.x, p.z, p.r, poly);
export function angleTo(robot, x, z) {
  const want = Math.atan2(-(x - robot.x), -(z - robot.z));
  return Math.abs(Math.atan2(Math.sin(want - robot.h), Math.cos(want - robot.h)));
}
export const dist = (robot, x, z) => Math.hypot(x - robot.x, z - robot.z);

/* ---------------- Match clock + score log ---------------- */

export class Match {
  constructor(timing) {
    this.timing = timing; // {auto, transition, teleop}
    this.reset('free');
  }

  reset(kind = 'free') {
    this.kind = kind;          // 'free' (practice, no clock) | 'match' | 'challenge'
    this.period = kind === 'free' ? 'PRACTICE' : 'READY';
    this.t = 0;                // time inside the current period
    this.log = [];             // {period, label, pts}
    this.running = kind === 'free';
    this.flags = {};
    this.countdown = 0;
  }

  get total() { return this.log.reduce((a, e) => a + e.pts, 0); }
  byPeriod(p) { return this.log.filter(e => e.period === p).reduce((a, e) => a + e.pts, 0); }

  add(label, pts, period = this.scorePeriod) {
    if (!pts) return;
    this.log.push({ period, label, pts });
  }

  get scorePeriod() { return this.period === 'AUTO' ? 'AUTO' : this.period === 'PRACTICE' ? 'PRACTICE' : 'TELEOP'; }

  // Remaining seconds in the current period (for the HUD).
  get remaining() {
    const T = this.timing;
    if (this.period === 'AUTO') return T.auto - this.t;
    if (this.period === 'TRANSITION') return T.transition - this.t;
    if (this.period === 'TELEOP') return T.teleop - this.t;
    return 0;
  }

  // Seconds left in the whole match during TELEOP (used for end-game windows).
  get teleopLeft() { return this.period === 'TELEOP' ? this.timing.teleop - this.t : this.period === 'END' ? 0 : Infinity; }
  get canDrive() { return this.period !== 'TRANSITION' && this.period !== 'END' && this.period !== 'READY'; }
}

export function fmtTime(s) {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
