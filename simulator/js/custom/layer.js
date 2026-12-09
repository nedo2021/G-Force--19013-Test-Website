// custom/layer.js — runs custom field objects inside the real simulation:
// static colliders, movable / pushable bodies, pick-up (intake + claw), goals that count
// objects, scoring / parking zones, trigger zones, gates, spinners, conveyors, ramps.
// Physics is the same 2D floor model the rest of the simulator uses (heights are only
// used for reach checks, ramps and driving under raised objects).
import * as THREE from 'three';
import { polyPoly, circlePoly, pointInPoly, fractionInside } from '../physics.js';
import { buildMesh, footprint, isSurface, surfaceHeight } from './objects.js';

const rad = d => d * Math.PI / 180;
const DYN = o => o.body !== 'static' && o.collide;

export class CustomLayer {
  constructor({ scene, world, robot, match, getAlliance, toast, sfx, pop, onEvent }) {
    Object.assign(this, { scene, world, robot, match, getAlliance, toast, sfx, pop, onEvent: onEvent || (() => {}) });
    this.group = new THREE.Group();
    this.group.name = 'custom-objects';
    scene.add(this.group);
    this.defs = [];
    this.rt = new Map();
    this.held = [];          // runtime objects in the intake
    this.clawHeld = null;    // runtime object in the claw
    this.editing = false;    // true in the field builder: no physics, objects stay at their saved place
    this.course = { list: [], next: 0, done: false };
  }

  /* ---------------- objects ---------------- */

  load(defs) {
    for (const r of this.rt.values()) r.mesh.removeFromParent();
    this.rt.clear();
    this.defs = defs;
    for (const o of defs) this.rt.set(o.id, this.makeRt(o));
    this.reset();
  }

  makeRt(o) {
    const mesh = buildMesh(o);
    this.group.add(mesh);
    return { o, mesh, x: o.x, z: o.z, y: 0, vx: 0, vz: 0, held: false, inGoal: null, visible: o.visible, open: o.mech.open, angle: 0, inside: false, fired: false, count: 0, bonus: false };
  }

  // Rebuild one object after it was edited (or add it if it is new).
  sync(o) {
    const old = this.rt.get(o.id);
    if (old) old.mesh.removeFromParent();
    const r = this.makeRt(o);
    if (old) { r.held = false; }
    this.rt.set(o.id, r);
    this.placeMesh(r);
    this.rebuildColliders();
    this.buildCourse();
    return r;
  }

  remove(id) {
    const r = this.rt.get(id); if (!r) return;
    r.mesh.removeFromParent();
    this.held = this.held.filter(h => h !== r);
    if (this.clawHeld === r) this.clawHeld = null;
    this.rt.delete(id);
    this.rebuildColliders();
    this.buildCourse();
  }

  get(id) { return this.rt.get(id); }
  byName(name) { const n = String(name || '').trim().toLowerCase(); return [...this.rt.values()].find(r => r.o.id === name || r.o.name.toLowerCase() === n); }

  // Put every object back where it was placed, empty the intake/claw, re-arm triggers and goals.
  reset() {
    for (const r of this.held) r.held = false;
    if (this.clawHeld) this.clawHeld.held = false;
    this.held = []; this.clawHeld = null;
    for (const r of this.rt.values()) {
      const o = r.o;
      Object.assign(r, { x: o.x, z: o.z, y: 0, vx: 0, vz: 0, held: false, inGoal: null, visible: o.visible, open: o.mech.open, angle: 0, inside: false, fired: false, count: 0, bonus: false });
      if (r.mesh.parent !== this.group) this.group.add(r.mesh);
      r.mesh.rotation.set(0, rad(o.rot), 0);
      this.placeMesh(r);
    }
    this.rebuildColliders();
    this.buildCourse();
    this.robot.groundY = 0;
  }

  placeMesh(r) {
    const m = r.mesh;
    if (r.held) return;
    m.position.set(r.x, r.y, r.z);
    m.visible = r.visible;
    if (m.userData.moving && r.o.shape === 'gate') m.userData.moving.position.y = r.open ? r.o.h * 1.5 + 1 : r.o.h / 2;
    if (m.userData.moving && r.o.shape === 'spinner') m.userData.moving.rotation.y = r.angle;
  }

  /* ---------------- colliders ---------------- */

  // Footprint of a runtime object at its current place.
  poly(r) { return footprint(r.o, r.x, r.z, r.o.rot); }

  // Polygon that blocks the robot for a static object, or null.
  staticCollider(r) {
    const o = r.o;
    if (!r.visible || !o.collide || DYN(o) || r.held || r.inGoal) return null;
    if (o.trigger || o.shape === 'zone' || o.shape === 'conveyor' || isSurface(o)) return null;
    if (o.shape === 'gate' && r.open) return null;
    const robotH = this.robot.height || 14.5;
    if (o.shape === 'basket' && o.y >= robotH) {
      // the robot can drive under a raised basket; only its support post blocks
      return { kind: 'circle', x: r.x, z: r.z, r: 1 };
    }
    if (o.y >= robotH) return null; // raised object: the robot drives under it
    if (o.shape === 'spinner') return { kind: 'poly', pts: footprint({ ...o, shape: 'box' }, r.x, r.z, o.rot + r.angle * 180 / Math.PI) };
    return { kind: 'poly', pts: this.poly(r) };
  }

  rebuildColliders() {
    this.world.obstacles = this.world.obstacles.filter(ob => !ob.cid);
    for (const r of this.rt.values()) {
      const c = this.staticCollider(r);
      if (c) this.world.obstacles.push({ ...c, name: r.o.name, cid: r.o.id, goal: r.o.shape === 'goal' });
    }
  }

  /* ---------------- simulation ---------------- */

  step(dt) {
    if (this.editing) return;
    const robot = this.robot;
    const list = [...this.rt.values()];
    // moving mechanisms
    for (const r of list) {
      const o = r.o;
      if (o.shape === 'spinner' && r.visible) {
        r.angle += rad(o.mech.speed) * dt;
        const ob = this.world.obstacles.find(b => b.cid === o.id);
        if (ob) ob.pts = footprint({ ...o, shape: 'box' }, r.x, r.z, o.rot + r.angle * 180 / Math.PI);
        if (r.mesh.userData.moving) r.mesh.userData.moving.rotation.y = r.angle;
      }
      if (o.shape === 'gate' && r.mesh.userData.moving) {
        const want = r.open ? o.h * 1.5 + 1 : o.h / 2, p = r.mesh.userData.moving.position;
        p.y += (want - p.y) * Math.min(1, dt * 6);
      }
      if (o.shape === 'conveyor' && r.visible && r.mesh.userData.arrows) {
        r.mesh.userData.arrows.children.forEach(a => { a.position.z -= o.mech.speed * dt * 0.25; if (a.position.z < -o.d / 2) a.position.z += o.d; if (a.position.z > o.d / 2) a.position.z -= o.d; });
      }
    }
    // conveyors carry the robot and loose objects (direction = local -z)
    for (const r of list) {
      const o = r.o;
      if (o.shape !== 'conveyor' || !r.visible) continue;
      const P = this.poly(r), a = rad(o.rot), vx = -Math.sin(a) * o.mech.speed, vz = -Math.cos(a) * o.mech.speed;
      if (pointInPoly(robot.x, robot.z, P)) { robot.x += vx * dt; robot.z += vz * dt; }
      for (const d of list) if (DYN(d.o) && !d.held && !d.inGoal && pointInPoly(d.x, d.z, P)) { d.x += vx * dt; d.z += vz * dt; }
    }
    // ramps / platforms lift the robot (visual height + reach)
    let gy = 0;
    for (const r of list) if (r.visible && isSurface(r.o)) { const h = surfaceHeight({ ...r.o, x: r.x, z: r.z }, robot.x, robot.z); if (h != null) gy = Math.max(gy, h); }
    robot.groundY += (gy - robot.groundY) * Math.min(1, dt * 10);
    this.stepBodies(dt, list);
    this.stepGoals(list);
    this.stepTriggers(list);
  }

  stepBodies(dt, list) {
    const robot = this.robot;
    const dyn = list.filter(r => DYN(r.o) && r.visible && !r.held && !r.inGoal);
    if (!dyn.length) return;
    let R = robot.poly();
    for (const r of dyn) {
      const o = r.o;
      r.x += r.vx * dt; r.z += r.vz * dt;
      const fr = Math.exp(-dt * (o.body === 'movable' ? 3.5 : 12));
      r.vx *= fr; r.vz *= fr;
      if (Math.hypot(r.vx, r.vz) < 0.3) r.vx = r.vz = 0;
      // robot pushes the object
      const m = polyPoly(this.poly(r), R);
      if (m) {
        const vn = robot.vx * m.nx + robot.vz * m.nz;             // robot speed toward the object
        if (o.body === 'movable') {
          r.x += m.nx * m.depth; r.z += m.nz * m.depth;
          if (vn > 0) { r.vx += m.nx * vn * 1.05; r.vz += m.nz * vn * 1.05; }
        } else {
          // pushable: heavier objects take a smaller share and slow the robot down
          const k = Math.min(0.95, Math.max(0.08, robot.mass / (robot.mass + o.mass)));
          r.x += m.nx * m.depth * k; r.z += m.nz * m.depth * k;
          // the robot only advances by its share, so it pushes at about k × its normal speed
          robot.x -= m.nx * m.depth * (1 - k); robot.z -= m.nz * m.depth * (1 - k);
          R = robot.poly();
        }
      }
      this.resolveAgainstWorld(r);
    }
    // objects against each other
    for (let i = 0; i < dyn.length; i++) for (let j = i + 1; j < dyn.length; j++) {
      const a = dyn[i], b = dyn[j];
      if (Math.abs(a.x - b.x) > (a.o.w + a.o.d + b.o.w + b.o.d) / 2 || Math.abs(a.z - b.z) > (a.o.w + a.o.d + b.o.w + b.o.d) / 2) continue;
      const m = polyPoly(this.poly(a), this.poly(b));
      if (!m) continue;
      const wa = b.o.mass / (a.o.mass + b.o.mass);
      a.x += m.nx * m.depth * wa; a.z += m.nz * m.depth * wa;
      b.x -= m.nx * m.depth * (1 - wa); b.z -= m.nz * m.depth * (1 - wa);
      this.resolveAgainstWorld(a); this.resolveAgainstWorld(b);
    }
    // an object pinned against a wall or structure blocks the robot
    let hit = null;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const r of dyn) {
        const m = polyPoly(robot.poly(), this.poly(r));
        if (m && m.depth > 0.05) {   // ignore float-level touching after a push
          robot.x += m.nx * m.depth; robot.z += m.nz * m.depth;
          const vn = robot.vx * m.nx + robot.vz * m.nz;
          if (vn < 0) { robot.vx -= vn * m.nx; robot.vz -= vn * m.nz; }
          moved = true; hit = r.o.name;
        }
      }
      if (!moved) break;
    }
    if (hit && !robot.contacts.includes(hit)) robot.contacts = [...robot.contacts, hit];
    for (const r of dyn) this.placeMesh(r);
  }

  resolveAgainstWorld(r) {
    for (let it = 0; it < 3; it++) {
      let moved = false;
      const P = this.poly(r);
      for (const w of this.world.walls) {
        const m = polyPoly(P, w);
        if (m) { r.x += m.nx * m.depth; r.z += m.nz * m.depth; const vn = r.vx * m.nx + r.vz * m.nz; if (vn < 0) { r.vx -= vn * m.nx * 1.3; r.vz -= vn * m.nz * 1.3; } moved = true; }
      }
      for (const ob of this.world.obstacles) {
        if (ob.cid === r.o.id || ob.goal) continue; // loose objects can be pushed into a floor goal (over its low lip)
        let m = null;
        const Q = this.poly(r);
        if (ob.kind === 'poly') m = polyPoly(Q, ob.pts);
        else { const c = circlePoly(ob.x, ob.z, ob.r, Q); if (c) m = { depth: c.depth, nx: -c.nx, nz: -c.nz }; }
        if (m) { r.x += m.nx * m.depth; r.z += m.nz * m.depth; const vn = r.vx * m.nx + r.vz * m.nz; if (vn < 0) { r.vx -= vn * m.nx; r.vz -= vn * m.nz; } moved = true; }
      }
      if (!moved) break;
    }
  }

  /* ---------------- goals ---------------- */

  goals() { return [...this.rt.values()].filter(r => (r.o.shape === 'goal' || r.o.shape === 'basket') && r.visible); }

  accepts(goalTag, r) { return goalTag === 'any' || goalTag.toLowerCase() === r.o.tag.toLowerCase(); }

  // Award points for one object placed in a goal. Returns the points.
  award(goal, r) {
    const g = goal.o.goal;
    let pts = r.o.scoring ? r.o.points : 0;
    goal.count++;
    if (g.mode === 'each') pts += g.points;
    let label = `${r.o.name} → ${goal.o.name}`;
    if (g.mode === 'complete' && !goal.bonus && goal.count >= g.required) { goal.bonus = true; pts += g.points; label += ` (goal complete: ${g.required})`; }
    this.match.add(label, pts);
    if (pts) this.pop(`+${pts} ${goal.o.name}`);
    this.sfx.score();
    this.onEvent('score', { goal: goal.o.id, obj: r.o.id, pts });
    return pts;
  }

  // Put an object inside a goal (stacked so you can see how many are in it).
  settle(goal, r) {
    r.inGoal = goal.o.id; r.held = false; r.vx = r.vz = 0;
    const o = goal.o, n = goal.count - 1;
    const a = rad(o.rot), lx = ((n % 3) - 1) * Math.min(o.w / 4, 3), lz = (Math.floor(n / 3) % 3 - 1) * Math.min(o.d / 4, 3);
    r.x = goal.x + lx * Math.cos(a) + lz * Math.sin(a); r.z = goal.z - lx * Math.sin(a) + lz * Math.cos(a);
    r.y = o.y + 0.3 + Math.floor(n / 9) * r.o.h - r.o.y;
    this.group.add(r.mesh); r.mesh.rotation.set(0, rad(r.o.rot), 0);
    this.placeMesh(r);
    this.rebuildColliders();
  }

  // Loose scoring objects pushed into a floor goal count automatically.
  stepGoals(list) {
    const floor = list.filter(r => r.o.shape === 'goal' && r.visible && r.o.goal.enabled && r.o.y < 1);
    if (!floor.length) return;
    for (const r of list) {
      if (!DYN(r.o) || r.held || r.inGoal || !r.visible || !(r.o.scoring || r.o.pickup)) continue;
      for (const g of floor) {
        if (!this.accepts(g.o.goal.accepts, r)) continue;
        if (pointInPoly(r.x, r.z, this.poly(g))) { this.award(g, r); this.settle(g, r); break; }
      }
    }
  }

  /* ---------------- zones + triggers ---------------- */

  buildCourse() {
    const list = [...this.rt.values()].filter(r => r.o.trigger && r.o.triggerAction === 'checkpoint' && r.visible).sort((a, b) => a.o.triggerOrder - b.o.triggerOrder);
    this.course = { list, next: 0, done: list.length === 0 };
    this.paintCourse();
  }

  paintCourse() {
    this.course.list.forEach((r, i) => r.mesh.traverse(m => {
      if (m.isMesh && m.material && m.material.isMeshBasicMaterial) m.material.color.set(i < this.course.next ? '#34d17a' : i === this.course.next ? '#d4ff1a' : r.o.color);
    }));
  }

  stepTriggers(list) {
    const robot = this.robot;
    const R = robot.poly();
    for (const r of list) {
      const o = r.o;
      if (!o.trigger || !r.visible) continue;
      const P = this.poly(r);
      const now = pointInPoly(robot.x, robot.z, P) || fractionInside(R, P, 5) > 0.3;
      const entered = now && !r.inside;
      r.inside = now;
      if (!entered) continue;
      if (o.triggerOnce && r.fired && o.triggerAction !== 'checkpoint') continue;
      this.fire(r);
    }
  }

  fire(r) {
    const o = r.o;
    switch (o.triggerAction) {
      case 'points':
        r.fired = true;
        this.match.add(o.name, o.triggerPoints);
        if (o.triggerPoints) this.pop(`+${o.triggerPoints} ${o.name}`);
        this.sfx.score();
        break;
      case 'toggle': {
        r.fired = true;
        const t = this.byName(o.triggerTarget);
        if (!t) { this.toast(`${o.name}: no object called "${o.triggerTarget}" to toggle.`, 'warn'); break; }
        if (t.o.shape === 'gate') t.open = !t.open; else { t.visible = !t.visible; this.placeMesh(t); }
        this.rebuildColliders();
        this.sfx.unlock();
        this.toast(`${o.name}: ${t.o.name} ${t.o.shape === 'gate' ? (t.open ? 'opened' : 'closed') : t.visible ? 'shown' : 'hidden'}.`, 'ok', 1600);
        break;
      }
      case 'checkpoint': {
        const c = this.course, i = c.list.indexOf(r);
        if (c.done || i < c.next) break;
        if (i > c.next) { this.toast(`Checkpoint ${c.list[c.next].o.triggerOrder} first (${c.list[c.next].o.name}).`, 'warn', 1500); break; }
        r.fired = true; c.next++;
        if (o.triggerPoints) { this.match.add(o.name, o.triggerPoints); this.pop(`+${o.triggerPoints} ${o.name}`); }
        this.sfx.score();
        if (c.next >= c.list.length) { c.done = true; this.onEvent('course', {}); }
        this.paintCourse();
        break;
      }
      case 'finish':
        if (!this.course.done) { this.toast(`Finish: pass all ${this.course.list.length} checkpoints first (${this.course.next} done).`, 'warn', 1800); break; }
        r.fired = true;
        if (o.triggerPoints) this.match.add(o.name, o.triggerPoints);
        this.onEvent('finish', {});
        break;
      case 'message':
        r.fired = true;
        if (o.message) this.toast(o.message, 'ok', 3000);
        break;
    }
  }

  // Points the scoring + parking zones are worth right now. Used at the end of a period
  // (match / scenario) and shown live in the HUD.
  zoneTotals() {
    const out = [];
    const all = this.getAlliance();
    for (const z of this.rt.values()) {
      const o = z.o;
      if (o.shape !== 'zone' || !z.visible || o.trigger) continue;
      if (o.zone.alliance !== 'any' && o.zone.alliance !== all) continue;
      const P = this.poly(z);
      if (o.zone.role === 'score') {
        const n = [...this.rt.values()].filter(r => DYN(r.o) && !r.held && !r.inGoal && r.visible && (r.o.scoring || r.o.pickup) && this.accepts(o.zone.accepts, r) && pointInPoly(r.x, r.z, P)).length;
        if (n) out.push({ label: `${n} in ${o.name}`, pts: n * o.zone.points });
      } else if (o.zone.role === 'park') {
        if (fractionInside(this.robot.poly(), P) >= 0.5) out.push({ label: `Parked in ${o.name}`, pts: o.zone.points });
      }
    }
    return out;
  }

  periodEnd(period) {
    for (const z of this.zoneTotals()) this.match.add(z.label, z.pts, period);
  }

  /* ---------------- robot actions ---------------- */

  // Custom objects in front of the robot that it could pick up.
  reachable(maxReach = 8) {
    const robot = this.robot;
    const [fx, fz] = robot.forward();
    const out = [];
    for (const r of this.rt.values()) {
      const o = r.o;
      if (!o.pickup || !DYN(o) || r.held || r.inGoal || !r.visible) continue;
      const dx = r.x - robot.x, dz = r.z - robot.z;
      const along = dx * fx + dz * fz, side = Math.abs(dx * -fz + dz * fx);
      const half = Math.max(o.w, o.d) / 2;
      if (along > 0 && along < robot.length / 2 + half + maxReach && side < robot.width / 2 + half * 0.5) out.push({ r, d: along });
    }
    return out.sort((a, b) => a.d - b.d).map(x => x.r);
  }

  hasCustomTarget() { return this.reachable().length > 0; }

  // Intake: returns undefined when there is nothing custom to pick up (the season rules then run),
  // null on success, or a message string.
  intake() {
    const robot = this.robot;
    const cand = this.reachable();
    if (!cand.length) return undefined;
    if (!robot.has('intake')) return robot.has('claw') ? 'This robot has no intake. Use the claw to grab it.' : 'This robot has no intake. Turn one on in Robot setup.';
    const cap = robot.config.intake.capacity;
    if (this.held.length >= cap) return `Intake full (${cap} object${cap === 1 ? '' : 's'}).`;
    this.hold(cand[0], 'intake');
    return null;
  }

  hold(r, where) {
    r.held = true; r.vx = r.vz = 0;
    if (where === 'claw') this.clawHeld = r; else this.held.push(r);
    this.layoutHeld();
    this.rebuildColliders();
    this.onEvent('pickup', { obj: r.o.id, where });
  }

  layoutHeld() {
    const robot = this.robot;
    this.held.forEach((r, i) => {
      robot.holdAnchor.add(r.mesh);
      r.mesh.position.set(((i % 2) - 0.5) * Math.min(5, r.o.w + 0.5) * (this.held.length > 1 ? 1 : 0), Math.floor(i / 2) * r.o.h - r.o.y, 0);
      r.mesh.rotation.set(0, 0, 0);
    });
    if (this.clawHeld) {
      const r = this.clawHeld, parent = robot.armTip || robot.holdAnchor;
      parent.add(r.mesh);
      r.mesh.position.set(0, -r.o.h / 2 - r.o.y, robot.armTip ? -1.5 : -robot.length / 2);
      r.mesh.rotation.set(robot.armTip ? -robot.armAngle : 0, 0, 0);
    }
  }

  // Claw: grab one object if empty, otherwise place / release it.
  claw() {
    const robot = this.robot;
    if (!robot.has('claw')) return 'This robot has no claw. Turn one on in Robot setup.';
    if (this.clawHeld) { robot.clawClosed = false; return this.release(this.clawHeld); }
    const cand = this.reachable(robot.armTip ? robot.config.arm.length * Math.cos(robot.armAngle) + 4 : 6);
    robot.clawClosed = true;
    if (!cand.length) { setTimeout(() => { if (!this.clawHeld) robot.clawClosed = false; }, 350); return undefined; }
    this.hold(cand[0], 'claw');
    return null;
  }

  // The goal the robot is facing and close to, if any.
  goalInFront() {
    const robot = this.robot;
    const [fx, fz] = robot.forward();
    let best = null;
    for (const g of this.goals()) {
      const dx = g.x - robot.x, dz = g.z - robot.z;
      const along = dx * fx + dz * fz, side = Math.abs(dx * -fz + dz * fx);
      const half = Math.max(g.o.w, g.o.d) / 2;
      // raised baskets can be reached over; floor goals must be right in front
      const reach = robot.length / 2 + half + (g.o.y > 0 ? 10 : 8) + (robot.armTip ? robot.config.arm.length * Math.cos(robot.armAngle) : 0);
      if (along > -half && along < reach && side < half + robot.width / 2) { if (!best || along < best.d) best = { g, d: along }; }
    }
    return best && best.g;
  }

  // Score / release. Returns undefined when the robot holds no custom object.
  score() {
    const robot = this.robot;
    const r = this.held[this.held.length - 1] || this.clawHeld;
    if (!r) return undefined;
    if (r !== this.clawHeld && !robot.has('outtake')) return 'This robot has no outtake, so it cannot release from the intake. Turn it on in Robot setup.';
    return this.release(r);
  }

  release(r) {
    const robot = this.robot;
    const g = this.goalInFront();
    if (g) {
      const go = g.o.goal;
      if (!go.enabled) return `${g.o.name} is disabled.`;
      if (!this.accepts(go.accepts, r)) return `${g.o.name} only accepts "${go.accepts}" objects (this is "${r.o.tag}").`;
      const rim = g.o.y + g.o.h;
      const reach = robot.reachHeight();
      if ((go.needReach || g.o.y > 0) && reach + 0.5 < rim) return `${g.o.name} is ${rim.toFixed(0)} in high — the robot reaches ${reach.toFixed(0)} in. Raise the lift or arm.`;
      this.detach(r);
      this.award(g, r);
      this.settle(g, r);
      return null;
    }
    // no goal: put it down in front of the robot
    this.detach(r);
    const [fx, fz] = robot.forward(), d = robot.length / 2 + Math.max(r.o.w, r.o.d) / 2 + 1;
    r.x = robot.x + fx * d; r.z = robot.z + fz * d; r.y = 0;
    this.group.add(r.mesh); r.mesh.rotation.set(0, rad(r.o.rot), 0);
    this.resolveAgainstWorld(r);
    this.placeMesh(r);
    this.rebuildColliders();
    return `Released ${r.o.name} (no goal in front).`;
  }

  detach(r) {
    r.held = false;
    this.held = this.held.filter(h => h !== r);
    if (this.clawHeld === r) { this.clawHeld = null; this.robot.clawClosed = false; }
    this.layoutHeld();
  }

  // Interact: open / close the nearest gate.
  interact() {
    const robot = this.robot;
    let best = null;
    for (const r of this.rt.values()) {
      if (r.o.shape !== 'gate' || !r.visible) continue;
      const d = Math.hypot(r.x - robot.x, r.z - robot.z) - r.o.w / 2;
      if (d < 16 && (!best || d < best.d)) best = { r, d };
    }
    if (!best) return undefined;
    best.r.open = !best.r.open;
    this.rebuildColliders();
    this.sfx.unlock();
    return `${best.r.o.name} ${best.r.open ? 'opened' : 'closed'}.`;
  }

  // Starting zones placed in this field, as start poses.
  startPoses() {
    return [...this.rt.values()].filter(r => r.o.shape === 'zone' && r.o.zone.role === 'start').map(r => ({
      alliance: r.o.zone.alliance, label: `Start zone · ${r.o.name}`, x: r.o.x, z: r.o.z, h: rad(r.o.rot), custom: true,
    }));
  }

  hud() {
    const lines = [];
    const n = this.held.length + (this.clawHeld ? 1 : 0);
    if (n) lines.push(`Holding ${[...this.held, this.clawHeld].filter(Boolean).map(r => r.o.name).join(', ')}`);
    if (this.course.list.length) lines.push(`Course ${this.course.next}/${this.course.list.length}${this.course.done ? ' ✓' : ''}`);
    const zt = this.zoneTotals();
    if (zt.length) lines.push(`Zones now: ${zt.reduce((a, z) => a + z.pts, 0)} pts (${zt.map(z => z.label).join(', ')})`);
    for (const g of this.goals()) if (g.count) lines.push(`${g.o.name}: ${g.count}${g.o.goal.mode === 'complete' ? `/${g.o.goal.required}` : ''}`);
    return lines;
  }
}
